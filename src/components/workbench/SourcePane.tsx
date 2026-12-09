import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, Sparkles, Eraser, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { ManualMarkPopover } from '@/components/workbench/ManualMarkPopover';
import {
  emitScrollSync,
  isScrollSyncLockedFor,
  subscribeScrollSync,
} from '@/lib/scrollSync';
import type { SelectionAnchor } from '@/lib/reviewSelection';
import { useAppStore } from '@/store/useAppStore';
import { useSpreadsheetStore } from '@/store/useSpreadsheetStore';
import { UI_TEXT } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { EntityCategory, SupportedFileExt } from '@/types';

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
const MAX_SPREADSHEET_BYTES = 100 * 1024 * 1024;

interface SelectionDraft {
  text: string;
  start?: number;
  end?: number;
  anchor: SelectionAnchor;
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
  viewportAnchor: SelectionAnchor;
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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  const {
    locale,
    inputMode,
    sourceText,
    docxBatch,
    setSourceText,
    addDocxFiles,
    setActiveDocxId,
    addManualMark,
    clearWorkbench,
  } = useAppStore();
  const t = UI_TEXT[locale];

  const [selection, setSelection] = useState<SelectionDraft | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [fileDialog, setFileDialog] = useState<
    | null
    | { type: 'unsupported'; detail?: string }
    | { type: 'replace_with_docx'; files: File[] }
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
        anchor,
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

  // Clear popover when text or mode changes
  useEffect(() => {
    setSelection(null);
  }, [sourceText, inputMode]);

  const handleConfirmMark = (category: EntityCategory, applyAll: boolean) => {
    if (!selection) return;
    addManualMark({
      text: selection.text,
      category,
      applyAll,
      start: selection.start,
      end: selection.end,
    });
    setSelection(null);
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

  const applySpreadsheetFiles = async (files: File[]) => {
    const loaded: Array<{ name: string; size: number; buffer: ArrayBuffer }> = [];
    for (const file of files) {
      const buffer = await file.arrayBuffer();
      loaded.push({ name: file.name, size: file.size, buffer });
    }
    if (loaded.length > 0) {
      const ids = useSpreadsheetStore.getState().addSpreadsheetFiles(loaded);
      if (ids[0]) {
        useSpreadsheetStore.getState().setActiveFileId(ids[0]);
      }
      useAppStore.getState().setInputMode('spreadsheet_batch');
    }
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const validDocs: File[] = [];
    const validSpreadsheets: File[] = [];
    const legacyDocNames: string[] = [];
    const legacySheetNames: string[] = [];
    const oversizedNames: string[] = [];
    const unsupportedNames: string[] = [];

    for (const file of files) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const isSheet = ext === 'xlsx' || ext === 'csv';
      const isDoc = ext === 'docx' || ext === 'md' || ext === 'markdown' || ext === 'txt';
      const maxBytes = isSheet ? MAX_SPREADSHEET_BYTES : MAX_FILE_BYTES;
      if (file.size > maxBytes) {
        oversizedNames.push(file.name);
        continue;
      }
      if (ext === 'doc') {
        legacyDocNames.push(file.name);
        continue;
      }
      if (ext === 'xls' || ext === 'ods' || ext === 'numbers') {
        legacySheetNames.push(file.name);
        continue;
      }
      if (!isDoc && !isSheet && !SUPPORTED_EXTS.has(ext as SupportedFileExt)) {
        unsupportedNames.push(file.name);
        continue;
      }
      if (isDoc) {
        validDocs.push(file);
      } else if (isSheet) {
        validSpreadsheets.push(file);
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
    if (legacySheetNames.length > 0) {
      warnings.push(
        locale === 'zh'
          ? `旧版表格格式暂不支持，请先另存为 .xlsx 或 .csv：${legacySheetNames.join('、')}`
          : `Legacy spreadsheet format not supported (save as .xlsx or .csv): ${legacySheetNames.join(', ')}`,
      );
    }
    if (oversizedNames.length > 0) {
      warnings.push(
        locale === 'zh'
          ? `文件超出大小上限已跳过：${oversizedNames.join('、')}`
          : `Skipped oversized files: ${oversizedNames.join(', ')}`,
      );
    }
    if (unsupportedNames.length > 0) {
      warnings.push(
        locale === 'zh'
          ? `不支持的格式已跳过：${unsupportedNames.join('、')}`
          : `Skipped unsupported files: ${unsupportedNames.join(', ')}`,
      );
    }

    if (validDocs.length === 0 && validSpreadsheets.length === 0) {
      setFileDialog({
        type: 'unsupported',
        detail: warnings.join('；'),
      });
      return;
    }

    if (warnings.length > 0) {
      showNotice(warnings.join('；'));
    }

    if (validSpreadsheets.length > 0) {
      await applySpreadsheetFiles(validSpreadsheets);
      return;
    }

    if (validDocs.length > 0) {
      if (sourceText) {
        setFileDialog({ type: 'replace_with_docx', files: validDocs });
        return;
      }
      await applyDocxFiles(validDocs);
      return;
    }
  };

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
            onClick={() => setSourceText(locale === 'zh' ? DEMO_TEXT_ZH : DEMO_TEXT_EN, true)}
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            {t.fillDemo}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!sourceText && docxBatch.length === 0}
            onClick={clearWorkbench}
          >
            <Eraser className="h-3.5 w-3.5" />
            {t.clear}
          </Button>
        </div>

        <span className="text-[13px] text-muted-foreground tabular-nums">
          {sourceText.length.toLocaleString()} {locale === 'zh' ? '字' : 'chars'}
        </span>
      </div>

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
          'min-h-0 flex-1 overflow-auto p-4 transition-colors duration-150',
          isDragOver && 'bg-accent/30 ring-2 ring-primary/40 ring-inset',
        )}
      >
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
      </div>

      {/* Floating selection tooltip/popover anchored beside user's selected text */}
      {selection && (
        <ManualMarkPopover
          text={selection.text}
          anchor={selection.anchor}
          locale={locale}
          onConfirm={handleConfirmMark}
          onClose={() => setSelection(null)}
        />
      )}

      {/* Subtle bottom hint strip */}
      <div className="border-t border-border bg-muted/40 px-4 py-2 text-[13px] text-muted-foreground">
        {locale === 'zh'
          ? '提示：支持拖入单个或多个 .docx / .md / .txt；在左栏或右栏划选任意漏检词句均可一键标记脱敏'
          : 'Tip: Drop one or more .docx / .md / .txt files; select text in either pane to manually redact'}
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
            : fileDialog?.type === 'replace_with_docx'
              ? locale === 'zh'
                ? `导入 ${fileDialog.files.length} 份文档将进入文档批次模式并替换当前工作台中的文本内容。`
                : `Importing ${fileDialog.files.length} document(s) will enter Document Batch mode and replace the current text.`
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
          if (fileDialog?.type === 'replace_with_docx') {
            const { files } = fileDialog;
            setFileDialog(null);
            void applyDocxFiles(files);
          } else {
            setFileDialog(null);
          }
        }}
      />
    </section>
  );
}
