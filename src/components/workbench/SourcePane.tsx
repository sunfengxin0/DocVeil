import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, Sparkles, Eraser, X, Tag } from 'lucide-react';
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
import { useAppStore } from '@/store/useAppStore';
import { RULE_DEFINITIONS, UI_TEXT } from '@/i18n/messages';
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

interface PopoverPos {
  top: number;
  left: number;
}

interface SelectionDraft {
  text: string;
  start?: number;
  end?: number;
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

function getTextareaSelectionAnchor(
  textarea: HTMLTextAreaElement,
  start: number,
  end: number,
): { left: number; top: number; bottom: number } | null {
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

    const relLeft = spanRect.left - mirrorRect.left - textarea.scrollLeft;
    const relTop = spanRect.top - mirrorRect.top - textarea.scrollTop;
    const relBottom = spanRect.bottom - mirrorRect.top - textarea.scrollTop;

    const clampedTop = Math.min(Math.max(taRect.top, taRect.top + relTop), taRect.bottom);
    const clampedBottom = Math.min(Math.max(taRect.top, taRect.top + relBottom), taRect.bottom);
    const left = Math.min(Math.max(taRect.left, taRect.left + relLeft), taRect.right);

    return { left, top: clampedTop, bottom: clampedBottom };
  } finally {
    mirror.remove();
  }
}

export function SourcePane() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const {
    locale,
    inputMode,
    sourceText,
    loadedFile,
    spans,
    focusedSpanId,
    setSourceText,
    setLoadedFile,
    addManualMark,
    clearWorkbench,
  } = useAppStore();
  const t = UI_TEXT[locale];

  const [selection, setSelection] = useState<SelectionDraft | null>(null);
  const [markCategory, setMarkCategory] = useState<EntityCategory>('person');
  const [applyAll, setApplyAll] = useState(true);
  const [isDragOver, setIsDragOver] = useState(false);
  const [fileDialog, setFileDialog] = useState<
    null | { type: 'unsupported' } | { type: 'replace'; file: File; ext: SupportedFileExt }
  >(null);

  // Sync scroll/selection in textarea when user clicks an entity in ReviewPane
  useEffect(() => {
    if (!focusedSpanId || inputMode !== 'text' || !textareaRef.current) return;
    const span = spans.find((s) => s.id === focusedSpanId);
    if (!span) return;
    const el = textareaRef.current;
    el.focus();
    el.setSelectionRange(span.start, span.end);
  }, [focusedSpanId, inputMode, spans]);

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

      const anchor =
        getTextareaSelectionAnchor(el, trimmedStart, trimmedEnd) ??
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

  // Clear popover when text or mode changes
  useEffect(() => {
    setSelection(null);
  }, [sourceText, inputMode]);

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

  const handleConfirmMark = () => {
    if (!selection) return;
    addManualMark({
      text: selection.text,
      category: markCategory,
      applyAll,
      start: selection.start,
      end: selection.end,
    });
    setSelection(null);
  };

  const applyFile = async (file: File, ext: SupportedFileExt) => {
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

  const handleFile = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() as SupportedFileExt | undefined;
    if (!ext || !SUPPORTED_EXTS.has(ext)) {
      setFileDialog({ type: 'unsupported' });
      return;
    }
    if (sourceText) {
      setFileDialog({ type: 'replace', file, ext });
      return;
    }
    await applyFile(file, ext);
  };

  return (
    <section className="flex min-h-0 flex-col border-b border-border bg-card lg:border-r lg:border-b-0">
      <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1.5 sm:px-4">
        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.csv,.docx,.xlsx"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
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
            disabled={!sourceText && !loadedFile}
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

      {loadedFile && (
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

      <div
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
          const file = e.dataTransfer.files?.[0];
          if (file) void handleFile(file);
        }}
        className={cn(
          'min-h-0 flex-1 overflow-auto p-4 transition-colors duration-150',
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
            onScroll={() => setSelection(null)}
            placeholder={t.textareaPlaceholder}
            className="h-full w-full resize-none bg-transparent text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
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
              <span>{locale === 'zh' ? '全文同词' : 'All occurrences'}</span>
            </label>
            <Button type="button" size="xs" onClick={handleConfirmMark}>
              {locale === 'zh' ? '标记脱敏' : 'Redact'}
            </Button>
          </div>
        </div>
      )}

      {/* Subtle bottom hint strip */}
      <div className="border-t border-border bg-muted/40 px-4 py-2 text-[13px] text-muted-foreground">
        {locale === 'zh'
          ? '提示：划选上方任意漏检词句，在旁边浮窗中一键标记脱敏'
          : 'Tip: Select any missed text above to redact it from the inline popover'}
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
            ? locale === 'zh'
              ? '首版支持 .txt / .md / .csv / .docx / .xlsx，其他格式请转换或复制文字后粘贴。'
              : 'Supported formats: .txt / .md / .csv / .docx / .xlsx.'
            : fileDialog?.type === 'replace'
              ? locale === 'zh'
                ? `导入「${fileDialog.file.name}」将替换当前工作台中的内容。`
                : `Importing "${fileDialog.file.name}" will replace the current workbench content.`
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
          if (fileDialog?.type === 'replace') {
            const { file, ext } = fileDialog;
            setFileDialog(null);
            void applyFile(file, ext);
          } else {
            setFileDialog(null);
          }
        }}
      />
    </section>
  );
}
