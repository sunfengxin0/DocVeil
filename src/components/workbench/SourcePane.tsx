import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Upload,
  Sparkles,
  Eraser,
  X,
  Tag,
  Plus,
  FileText,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DocxSourceViewer, type DocxSelectionPayload } from '@/components/workbench/DocxSourceViewer';
import {
  emitScrollSync,
  isScrollSyncLockedFor,
  subscribeScrollSync,
} from '@/lib/scrollSync';
import { selectActiveDocx, useAppStore } from '@/store/useAppStore';
import { RULE_DEFINITIONS, UI_TEXT } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { DocxSectionType, EntityCategory, SupportedFileExt } from '@/types';

const DEMO_TEXT_ZH = `甲方：北京星辰科技有限公司（统一社会信用代码：91350100M000100Y43）
联系人：张三，手机 138-0013-8000，微信：zhangsan_dev，QQ：520085583
邮箱：zhangsan@xingchen.cn，身份证号：11010519491231002X
银行卡：4532 0151 1283 0366，车牌：京A·88888，金额：¥128,000元
测试密钥：sk-proj-1234567890abcdefghijklmnop`;

const DEMO_TEXT_EN = `Client: Acme Global LLC (Contact: Alice Johnson, alice.johnson@acmeglobal.com)
Phone: +1 (415) 555-0199, SSN: 123-45-6789
IBAN: DE89 3704 0044 0532 0130 00, Payment Card: 4532 0151 1283 0366
API Key: sk-proj-1234567890abcdefghijklmnop, Server: 192.168.10.24`;

const SUPPORTED_EXTS = new Set<SupportedFileExt>(['txt', 'md', 'csv', 'docx', 'xlsx']);
const MAX_FILE_BYTES = 30 * 1024 * 1024;

interface PopoverPos {
  top: number;
  left: number;
}

interface SelectionDraft {
  text: string;
  start?: number;
  end?: number;
  blockIndex?: number;
  occurrenceInBlock?: number;
  contextBefore?: string;
  contextAfter?: string;
  sectionHint?: DocxSectionType;
  pos: PopoverPos;
}

const POPOVER_WIDTH = 296;
const POPOVER_EST_HEIGHT = 148;

function computePopoverPos(anchor: { left: number; top: number; bottom: number }): PopoverPos {
  const margin = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = anchor.left;
  if (left + POPOVER_WIDTH + margin > vw) {
    left = vw - POPOVER_WIDTH - margin;
  }
  left = Math.max(margin, left);

  let top = anchor.bottom + margin;
  if (top + POPOVER_EST_HEIGHT + margin > vh && anchor.top - POPOVER_EST_HEIGHT - margin > margin) {
    top = anchor.top - POPOVER_EST_HEIGHT - margin;
  }
  top = Math.min(Math.max(margin, top), Math.max(margin, vh - POPOVER_EST_HEIGHT - margin));

  return { top, left };
}

const TEXTAREA_MIRROR_PROPS = [
  'boxSizing',
  'width',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'textTransform',
  'wordSpacing',
  'textIndent',
  'lineHeight',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'tabSize',
] as const;

function measureTextareaSelection(
  textarea: HTMLTextAreaElement,
  start: number,
  end: number,
): {
  viewportAnchor: { left: number; top: number; bottom: number };
  contentTop: number;
  contentHeight: number;
} | null {
  const value = textarea.value;
  if (end <= start || start < 0 || end > value.length) return null;

  const style = window.getComputedStyle(textarea);
  const mirror = document.createElement('div');
  mirror.style.position = 'fixed';
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.top = '0';
  mirror.style.left = '-9999px';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordBreak = 'break-word';
  mirror.style.overflowWrap = 'break-word';

  for (const prop of TEXTAREA_MIRROR_PROPS) {
    mirror.style[prop] = style[prop];
  }

  const beforeText = document.createTextNode(value.slice(0, start));
  const targetSpan = document.createElement('span');
  targetSpan.textContent = value.slice(start, end);
  const afterText = document.createTextNode(value.slice(end) || '\u200b');

  mirror.append(beforeText, targetSpan, afterText);
  document.body.appendChild(mirror);

  try {
    const mirrorRect = mirror.getBoundingClientRect();
    const spanRect = targetSpan.getBoundingClientRect();
    const taRect = textarea.getBoundingClientRect();

    const contentTop = spanRect.top - mirrorRect.top;
    const contentHeight = spanRect.height;

    const relLeft = spanRect.left - mirrorRect.left - textarea.scrollLeft;
    const relTop = contentTop - textarea.scrollTop;
    const relBottom = spanRect.bottom - mirrorRect.top - textarea.scrollTop;

    const clampedTop = Math.min(Math.max(taRect.top, taRect.top + relTop), taRect.bottom);
    const clampedBottom = Math.min(Math.max(taRect.top, taRect.top + relBottom), taRect.bottom);
    const left = Math.min(Math.max(taRect.left, taRect.left + relLeft), taRect.right);

    return {
      viewportAnchor: { left, top: clampedTop, bottom: clampedBottom },
      contentTop,
      contentHeight,
    };
  } finally {
    mirror.remove();
  }
}

export function SourcePane() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const docxAppendInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  const {
    locale,
    inputMode,
    sourceText,
    loadedFile,
    docxBatch,
    activeDocxId,
    setSourceText,
    setLoadedFile,
    addDocxFiles,
    setActiveDocxId,
    removeDocxFile,
    addManualMark,
    clearWorkbench,
  } = useAppStore();
  const t = UI_TEXT[locale];

  const activeDocx = selectActiveDocx({ inputMode, docxBatch, activeDocxId });

  const [selection, setSelection] = useState<SelectionDraft | null>(null);
  const [markCategory, setMarkCategory] = useState<EntityCategory>('person');
  const [applyAll, setApplyAll] = useState(true);
  const [isDragOver, setIsDragOver] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [fileDialog, setFileDialog] = useState<
    | null
    | { type: 'unsupported'; detail?: string }
    | { type: 'replace_single'; file: File; ext: SupportedFileExt }
    | { type: 'replace_with_docx'; files: File[] }
    | { type: 'replace_with_demo' }
  >(null);

  const showNotice = (msg: string) => {
    setImportNotice(msg);
    setTimeout(() => {
      setImportNotice((cur) => (cur === msg ? null : cur));
    }, 5000);
  };

  // Plain-text mode: listen to scroll sync & centered span focus from ReviewPane
  useEffect(() => {
    if (inputMode !== 'text') return;
    return subscribeScrollSync((event) => {
      const el = textareaRef.current;
      if (!el || event.from !== 'right') return;

      if (event.type === 'ratio') {
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        if (maxScroll > 0) {
          el.scrollTop = Math.round(event.ratio * maxScroll);
        }
      } else if (event.type === 'text_range') {
        el.focus({ preventScroll: true });
        el.setSelectionRange(event.start, event.end);
        const measured = measureTextareaSelection(el, event.start, event.end);
        if (measured) {
          const desiredTop = Math.max(
            0,
            measured.contentTop + measured.contentHeight / 2 - el.clientHeight / 2,
          );
          const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
          el.scrollTo({ top: Math.min(desiredTop, maxScroll), behavior: 'smooth' });
        }
      }
    });
  }, [inputMode]);

  const captureTextareaSelection = useCallback(
    (fallbackClientX?: number, fallbackClientY?: number) => {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (end <= start) {
        setSelection(null);
        return;
      }

      const rawSlice = sourceText.slice(start, end);
      const trimmed = rawSlice.trim();
      if (!trimmed) {
        setSelection(null);
        return;
      }

      const leadWs = rawSlice.length - rawSlice.trimStart().length;
      const trimmedStart = start + leadWs;
      const trimmedEnd = trimmedStart + trimmed.length;

      const measured = measureTextareaSelection(el, trimmedStart, trimmedEnd);
      const anchor =
        measured?.viewportAnchor ??
        (fallbackClientX !== undefined && fallbackClientY !== undefined
          ? {
              left: fallbackClientX,
              top: fallbackClientY - 16,
              bottom: fallbackClientY + 6,
            }
          : null);

      if (!anchor) {
        setSelection(null);
        return;
      }

      setSelection({
        text: trimmed,
        start: trimmedStart,
        end: trimmedEnd,
        pos: computePopoverPos(anchor),
      });
    },
    [sourceText],
  );

  // Complete drag-selection even if pointer is released outside textarea
  useEffect(() => {
    const handleWindowMouseUp = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      const { clientX, clientY } = e;
      requestAnimationFrame(() => captureTextareaSelection(clientX, clientY));
    };
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => window.removeEventListener('mouseup', handleWindowMouseUp);
  }, [captureTextareaSelection]);

  // Clear popover when active document, text, or mode changes
  useEffect(() => {
    setSelection(null);
  }, [sourceText, inputMode, activeDocxId]);

  // Close popover on Escape or outside click (ignoring portaled Radix Select menus)
  useEffect(() => {
    if (!selection) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelection(null);
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (
        target.closest('[data-radix-popper-content-wrapper]') ||
        target.closest('[role="listbox"]')
      ) {
        return;
      }
      setSelection(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [selection]);

  const handleReadonlyMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const sel = window.getSelection();
    const trimmed = sel?.toString().trim();
    if (!sel || !trimmed) {
      setSelection(null);
      return;
    }

    let anchor: { left: number; top: number; bottom: number } | null = null;
    if (sel.rangeCount > 0) {
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        anchor = { left: rect.left, top: rect.top, bottom: rect.bottom };
      }
    }
    if (!anchor) {
      anchor = {
        left: e.clientX,
        top: e.clientY - 16,
        bottom: e.clientY + 6,
      };
    }

    setSelection({
      text: trimmed,
      pos: computePopoverPos(anchor),
    });
  };

  const handleDocxTextSelected = useCallback((payload: DocxSelectionPayload | null) => {
    if (!payload) {
      setSelection(null);
      return;
    }
    setSelection({
      text: payload.text,
      blockIndex: payload.blockIndex,
      occurrenceInBlock: payload.occurrenceInBlock,
      contextBefore: payload.contextBefore,
      contextAfter: payload.contextAfter,
      sectionHint: payload.sectionHint,
      pos: computePopoverPos(payload.anchor),
    });
  }, []);

  const handleConfirmMark = () => {
    if (!selection) return;
    addManualMark({
      text: selection.text,
      category: markCategory,
      applyAll,
      start: selection.start,
      end: selection.end,
      blockIndex: selection.blockIndex,
      occurrenceInBlock: selection.occurrenceInBlock,
      contextBefore: selection.contextBefore,
      contextAfter: selection.contextAfter,
      sectionHint: selection.sectionHint,
    });
    setSelection(null);
  };

  const applySingleFile = async (file: File, ext: SupportedFileExt) => {
    const buffer = await file.arrayBuffer();
    const text = ext === 'txt' || ext === 'md' || ext === 'csv' ? await file.text() : '';
    setLoadedFile(
      {
        name: file.name,
        ext,
        size: file.size,
        buffer,
        charCount: text.length,
      },
      text,
    );
  };

  const applyDocxFiles = async (files: File[]) => {
    const loaded: Array<{ name: string; size: number; buffer: ArrayBuffer }> = [];
    for (const file of files) {
      const buffer = await file.arrayBuffer();
      loaded.push({ name: file.name, size: file.size, buffer });
    }
    if (loaded.length > 0) {
      const addedIds = addDocxFiles(loaded);
      if (addedIds[0]) {
        setActiveDocxId(addedIds[0]);
      }
    }
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const validDocx: File[] = [];
    const validOther: Array<{ file: File; ext: SupportedFileExt }> = [];
    const legacyDocNames: string[] = [];
    const oversizedNames: string[] = [];
    const unsupportedNames: string[] = [];

    for (const file of files) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (file.size > MAX_FILE_BYTES) {
        oversizedNames.push(file.name);
        continue;
      }
      if (ext === 'doc') {
        legacyDocNames.push(file.name);
        continue;
      }
      if (!SUPPORTED_EXTS.has(ext as SupportedFileExt)) {
        unsupportedNames.push(file.name);
        continue;
      }
      if (ext === 'docx') {
        validDocx.push(file);
      } else {
        validOther.push({ file, ext: ext as SupportedFileExt });
      }
    }

    const warnings: string[] = [];
    if (legacyDocNames.length > 0) {
      warnings.push(
        locale === 'zh'
          ? `旧版 .doc 暂不支持，请先另存为 .docx：${legacyDocNames.join('、')}`
          : `Legacy .doc not supported (please save as .docx): ${legacyDocNames.join(', ')}`,
      );
    }
    if (oversizedNames.length > 0) {
      warnings.push(
        locale === 'zh'
          ? `单文件超过 30 MB 上限已跳过：${oversizedNames.join('、')}`
          : `Skipped files over 30 MB: ${oversizedNames.join(', ')}`,
      );
    }
    if (unsupportedNames.length > 0) {
      warnings.push(
        locale === 'zh'
          ? `不支持的格式已跳过：${unsupportedNames.join('、')}`
          : `Skipped unsupported files: ${unsupportedNames.join(', ')}`,
      );
    }

    if (validDocx.length === 0 && validOther.length === 0) {
      setFileDialog({
        type: 'unsupported',
        detail: warnings.join('；'),
      });
      return;
    }

    if (warnings.length > 0) {
      showNotice(warnings.join('；'));
    }

    // Prefer .docx batch when any .docx is imported
    if (validDocx.length > 0) {
      if (inputMode === 'docx_batch') {
        // Append seamlessly to existing batch
        await applyDocxFiles(validDocx);
        return;
      }
      if (sourceText || loadedFile) {
        setFileDialog({ type: 'replace_with_docx', files: validDocx });
        return;
      }
      await applyDocxFiles(validDocx);
      return;
    }

    // Non-.docx single file
    const first = validOther[0];
    if (sourceText || loadedFile || docxBatch.length > 0) {
      setFileDialog({ type: 'replace_single', file: first.file, ext: first.ext });
      return;
    }
    await applySingleFile(first.file, first.ext);
  };

  const activeCharCount =
    inputMode === 'docx_batch'
      ? activeDocx?.parsed?.extractedText.length ?? 0
      : sourceText.length;

  return (
    <section className="flex min-h-0 flex-col border-b border-border bg-card lg:border-r lg:border-b-0">
      <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1.5 sm:px-4">
        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".txt,.md,.csv,.docx,.xlsx"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={docxAppendInputRef}
            type="file"
            multiple
            accept=".docx"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5 text-muted-foreground" />
            {t.importFile}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => {
              if (inputMode === 'docx_batch' && docxBatch.length > 0) {
                setFileDialog({ type: 'replace_with_demo' });
              } else {
                setSourceText(locale === 'zh' ? DEMO_TEXT_ZH : DEMO_TEXT_EN, true);
              }
            }}
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            {t.fillDemo}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!sourceText && !loadedFile && docxBatch.length === 0}
            onClick={clearWorkbench}
          >
            <Eraser className="h-3.5 w-3.5" />
            {t.clear}
          </Button>
        </div>

        <span className="text-[13px] text-muted-foreground tabular-nums">
          {activeCharCount.toLocaleString()} {locale === 'zh' ? '字' : 'chars'}
        </span>
      </div>

      {/* Multi-document .docx batch tab bar */}
      {inputMode === 'docx_batch' && docxBatch.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border bg-muted/40 px-3 py-1.5">
          {docxBatch.map((doc) => {
            const isActive = doc.id === activeDocx?.id;
            const enabledCount = doc.spans.filter((s) => s.enabled).length;
            return (
              <div
                key={doc.id}
                onClick={() => setActiveDocxId(doc.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveDocxId(doc.id);
                  }
                }}
                className={cn(
                  'group flex max-w-[220px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px] transition-colors',
                  isActive
                    ? 'border-primary/40 bg-card font-medium text-foreground shadow-2xs'
                    : 'border-transparent bg-transparent text-muted-foreground hover:bg-card/70 hover:text-foreground',
                )}
              >
                {doc.status === 'parsing' || doc.status === 'detecting' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                ) : doc.status === 'error' ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0 text-primary/80" />
                )}
                <span className="truncate" title={doc.name}>
                  {doc.name}
                </span>
                {doc.status === 'ready' && (
                  <span
                    className={cn(
                      'shrink-0 rounded px-1.5 py-0 font-mono text-[13px] tabular-nums',
                      isActive
                        ? 'bg-accent text-accent-foreground'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {enabledCount}
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeDocxFile(doc.id);
                  }}
                  title={locale === 'zh' ? '移除此文档' : 'Remove document'}
                  aria-label={locale === 'zh' ? '移除此文档' : 'Remove document'}
                  className="ml-0.5 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-65 hover:bg-destructive-subtle hover:text-destructive hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => docxAppendInputRef.current?.click()}
            className="shrink-0 text-primary hover:bg-accent hover:text-accent-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
            {locale === 'zh' ? '追加 Word' : 'Add .docx'}
          </Button>
        </div>
      )}

      {/* Non-docx single file header */}
      {inputMode === 'file' && loadedFile && (
        <div className="flex items-center justify-between border-b border-border bg-accent/60 px-4 py-1.5 text-[13px] text-accent-foreground">
          <span className="truncate font-medium">
            {loadedFile.name} ·{' '}
            <span className="tabular-nums">{(loadedFile.size / 1024).toFixed(1)} KB</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={clearWorkbench}
            className="h-6 w-6 text-accent-foreground hover:bg-primary/15"
            aria-label={t.clear}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Non-blocking import warning strip */}
      {importNotice && (
        <div className="flex items-center justify-between gap-2 border-b border-warning-border bg-warning-subtle px-4 py-1.5 text-[13px] text-warning">
          <span className="truncate">{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="shrink-0 cursor-pointer opacity-75 hover:opacity-100"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={() => setSelection(null)}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setIsDragOver(true);
          }
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        className={cn(
          'min-h-0 flex-1 overflow-auto transition-colors duration-150',
          inputMode === 'docx_batch' ? 'bg-muted/25 p-3' : 'p-4',
          isDragOver && 'bg-accent/30 ring-2 ring-primary/40 ring-inset',
        )}
      >
        {inputMode === 'text' ? (
          <textarea
            ref={textareaRef}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value, false)}
            onMouseDown={() => {
              isDraggingRef.current = true;
              setSelection(null);
            }}
            onMouseUp={(e) => {
              isDraggingRef.current = false;
              const { clientX, clientY } = e;
              requestAnimationFrame(() => captureTextareaSelection(clientX, clientY));
            }}
            onKeyUp={(e) => {
              if (
                e.shiftKey ||
                e.key === 'Shift' ||
                (e.key.toLowerCase() === 'a' && (e.metaKey || e.ctrlKey))
              ) {
                captureTextareaSelection();
              }
            }}
            onScroll={(e) => {
              setSelection(null);
              if (isScrollSyncLockedFor('left')) return;
              const el = e.currentTarget;
              const maxScroll = el.scrollHeight - el.clientHeight;
              if (maxScroll > 0) {
                emitScrollSync({ type: 'ratio', from: 'left', ratio: el.scrollTop / maxScroll });
              }
            }}
            placeholder={t.textareaPlaceholder}
            className="h-full w-full resize-none bg-transparent text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
          />
        ) : inputMode === 'docx_batch' && activeDocx ? (
          <DocxSourceViewer
            item={activeDocx}
            locale={locale}
            scrollContainerRef={scrollContainerRef}
            onTextSelected={handleDocxTextSelected}
          />
        ) : (
          <div
            onMouseUp={handleReadonlyMouseUp}
            className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-foreground"
          >
            <p className="mb-2 text-[13px] font-medium text-muted-foreground">
              {locale === 'zh'
                ? '只读带格式预览区（划选任意文字可手动标记脱敏）'
                : 'Read-only formatted preview (select any text to manually redact)'}
            </p>
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
              {sourceText || loadedFile?.name}
            </pre>
          </div>
        )}
      </div>

      {/* Floating selection tooltip/popover anchored beside user's selected text */}
      {selection && (
        <div
          ref={popoverRef}
          style={{ top: selection.pos.top, left: selection.pos.left, width: POPOVER_WIDTH }}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-40 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-lg"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2 text-[13px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <Tag className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate font-medium text-foreground" title={selection.text}>
                “{selection.text}”
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setSelection(null)}
              className="h-6 w-6 shrink-0"
              aria-label="Close"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          <Select
            value={markCategory}
            onValueChange={(value) => setMarkCategory(value as EntityCategory)}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RULE_DEFINITIONS.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {locale === 'zh' ? r.zhLabel : r.enLabel}
                </SelectItem>
              ))}
              <SelectItem value="custom">
                {locale === 'zh' ? '自定义敏感词' : 'Custom Term'}
              </SelectItem>
            </SelectContent>
          </Select>

          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-[13px]">
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none">
              <Checkbox
                checked={applyAll}
                onCheckedChange={(checked) => setApplyAll(checked === true)}
              />
              <span>{locale === 'zh' ? '当前文档全文同词' : 'All in document'}</span>
            </label>
            <Button type="button" size="xs" onClick={handleConfirmMark}>
              {locale === 'zh' ? '标记脱敏' : 'Redact'}
            </Button>
          </div>
        </div>
      )}

      {/* Subtle bottom hint strip */}
      <div className="border-t border-border bg-muted/40 px-4 py-2 text-[13px] text-muted-foreground">
        {inputMode === 'docx_batch'
          ? locale === 'zh'
            ? '提示：支持继续拖入多个 .docx 追加到批次；划选左侧任意文字可一键补充脱敏标记'
            : 'Tip: Drop more .docx files to append to this batch; select any text above to redact'
          : locale === 'zh'
            ? '提示：支持拖入单个或多个 .docx；划选上方任意漏检词句可一键标记脱敏'
            : 'Tip: Drop one or more .docx files; select any missed text above to redact'}
      </div>

      <ConfirmDialog
        open={fileDialog !== null}
        variant={fileDialog?.type === 'unsupported' ? 'warning' : 'default'}
        hideCancel={fileDialog?.type === 'unsupported'}
        title={
          fileDialog?.type === 'unsupported'
            ? locale === 'zh'
              ? '不支持的文件格式'
              : 'Unsupported file format'
            : locale === 'zh'
              ? '替换当前内容？'
              : 'Replace current content?'
        }
        description={
          fileDialog?.type === 'unsupported'
            ? fileDialog.detail ||
              (locale === 'zh'
                ? '首版支持 .txt / .md / .csv / .docx / .xlsx，旧版 .doc 请先另存为 .docx。'
                : 'Supported formats: .txt / .md / .csv / .docx / .xlsx. Save legacy .doc as .docx first.')
            : fileDialog?.type === 'replace_single'
              ? locale === 'zh'
                ? `导入「${fileDialog.file.name}」将替换当前工作台中的内容。`
                : `Importing "${fileDialog.file.name}" will replace the current workbench content.`
              : fileDialog?.type === 'replace_with_docx'
                ? locale === 'zh'
                  ? `导入 ${fileDialog.files.length} 份 Word 文档将替换当前工作台中的内容。`
                  : `Importing ${fileDialog.files.length} Word document(s) will replace the current workbench content.`
                : fileDialog?.type === 'replace_with_demo'
                  ? locale === 'zh'
                    ? '填入示例文本将清空当前已导入的 Word 文档批次。'
                    : 'Loading sample text will clear the current Word document batch.'
                  : ''
        }
        cancelLabel={locale === 'zh' ? '取消' : 'Cancel'}
        confirmLabel={
          fileDialog?.type === 'unsupported'
            ? locale === 'zh'
              ? '知道了'
              : 'Got it'
            : locale === 'zh'
              ? '确认替换'
              : 'Replace'
        }
        onCancel={() => setFileDialog(null)}
        onConfirm={() => {
          if (fileDialog?.type === 'replace_single') {
            const { file, ext } = fileDialog;
            setFileDialog(null);
            void applySingleFile(file, ext);
          } else if (fileDialog?.type === 'replace_with_docx') {
            const { files } = fileDialog;
            setFileDialog(null);
            void applyDocxFiles(files);
          } else if (fileDialog?.type === 'replace_with_demo') {
            setFileDialog(null);
            setSourceText(locale === 'zh' ? DEMO_TEXT_ZH : DEMO_TEXT_EN, true);
          } else {
            setFileDialog(null);
          }
        }}
      />
    </section>
  );
}
