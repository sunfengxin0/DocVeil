import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, FileText, Eraser, X } from 'lucide-react';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Button } from '../ui/button';
import { ManualMarkPopover } from './ManualMarkPopover';
import {
  emitScrollSync,
  isScrollSyncLockedFor,
  subscribeScrollSync,
} from '../../lib/scrollSync';
import type { SelectionAnchor } from '../../lib/reviewSelection';
import { useAppStore } from '../../store/useAppStore';
import { useSpreadsheetStore } from '../../store/useSpreadsheetStore';
import { formatMessage, useEdition, useMessages } from '../../edition/context';
import { cn } from '../../lib/utils';
import type { CategoryId, SupportedFileExt } from '../../../types';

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

  const { rulePack } = useEdition();
  const t = useMessages();
  const {
    inputMode,
    sourceText,
    isDemoContent,
    docxBatch,
    setSourceText,
    addDocxFiles,
    setActiveDocxId,
    addManualMark,
    clearWorkbench,
  } = useAppStore();

  const [selection, setSelection] = useState<SelectionDraft | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [fileDialog, setFileDialog] = useState<
    | null
    | { type: 'unsupported'; detail?: string }
    | { type: 'replace_with_docx'; files: File[] }
    | { type: 'replace_with_sheet'; files: File[] }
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
        if (document.activeElement === el) {
          el.setSelectionRange(event.start, event.end);
        }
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

  const handleConfirmMark = (category: CategoryId, applyAll: boolean) => {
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
        formatMessage(t.warnLegacyDoc, { files: legacyDocNames.join(t.listSeparator) }),
      );
    }
    if (legacySheetNames.length > 0) {
      warnings.push(
        formatMessage(t.warnLegacySheet, { files: legacySheetNames.join(t.listSeparator) }),
      );
    }
    if (oversizedNames.length > 0) {
      warnings.push(
        formatMessage(t.warnOversized, { files: oversizedNames.join(t.listSeparator) }),
      );
    }
    if (unsupportedNames.length > 0) {
      warnings.push(
        formatMessage(t.warnUnsupported, { files: unsupportedNames.join(t.listSeparator) }),
      );
    }

    if (validDocs.length === 0 && validSpreadsheets.length === 0) {
      setFileDialog({
        type: 'unsupported',
        detail: warnings.join('; '),
      });
      return;
    }

    if (warnings.length > 0) {
      showNotice(warnings.join('; '));
    }

    if (validSpreadsheets.length > 0) {
      if (sourceText.trim().length > 0 || docxBatch.length > 0) {
        setFileDialog({ type: 'replace_with_sheet', files: validSpreadsheets });
        return;
      }
      await applySpreadsheetFiles(validSpreadsheets);
      return;
    }

    if (validDocs.length > 0) {
      if (sourceText.trim().length > 0 || docxBatch.length > 0) {
        setFileDialog({ type: 'replace_with_docx', files: validDocs });
        return;
      }
      await applyDocxFiles(validDocs);
      return;
    }
  };

  const handleFillDemoClick = () => {
    if (sourceText.trim().length > 0 || docxBatch.length > 0) {
      setFileDialog({ type: 'replace_with_demo' });
      return;
    }
    setSourceText(rulePack.defaults.sampleText, true);
  };

  return (
    <section className="flex min-h-0 min-w-0 flex-col border-b border-border bg-card lg:border-r lg:border-b-0">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-4">
        <div className="flex shrink-0 items-center gap-1.5">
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
            onClick={handleFillDemoClick}
          >
            <FileText className="h-3.5 w-3.5 text-primary" />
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

        <div className="flex min-w-0 items-center gap-2">
          {isDemoContent && (
            <span
              className="hidden shrink-0 whitespace-nowrap rounded-full border border-warning-border bg-warning-subtle px-2 py-0.5 text-[13px] leading-none font-medium text-warning sm:inline-block"
              title={t.demoModeBadge}
            >
              {t.demoModeBadge}
            </span>
          )}
          <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
            {sourceText.length.toLocaleString()} {t.charsUnit}
          </span>
        </div>
      </div>

      {/* Non-blocking import warning strip */}
      {importNotice && (
        <div className="flex items-center justify-between gap-2 border-b border-warning-border bg-warning-subtle px-4 py-1.5 text-[13px] text-warning">
          <span className="truncate">{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="shrink-0 cursor-pointer opacity-75 hover:opacity-100"
            aria-label={t.dismissAria}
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
          'relative min-h-0 flex-1 overflow-auto p-4 transition-colors duration-150',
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
          placeholder={sourceText === '' ? '' : t.textareaPlaceholder}
          className="h-full w-full resize-none bg-transparent text-sm leading-7 text-foreground outline-none placeholder:text-muted-foreground"
        />

        {sourceText === '' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-sm rounded-xl border border-dashed border-border bg-card/85 px-6 py-5 text-center shadow-2xs">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-accent text-primary">
                <Upload className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-foreground">{t.emptyDropTitle}</p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {t.emptyDropSubtitle}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                {(['.docx', '.md', '.txt', '.xlsx', '.csv'] as const).map((ext) => (
                  <span
                    key={ext}
                    className="rounded bg-muted px-2 py-0.5 font-mono text-[13px] text-muted-foreground"
                  >
                    {ext}
                  </span>
                ))}
              </div>
              <div className="pointer-events-auto mt-4 flex items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5 text-muted-foreground" />
                  {t.emptyDropAction}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={handleFillDemoClick}
                >
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  {t.fillDemo}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating selection tooltip/popover anchored beside user's selected text */}
      {selection && (
        <ManualMarkPopover
          text={selection.text}
          anchor={selection.anchor}
          onConfirm={handleConfirmMark}
          onClose={() => setSelection(null)}
        />
      )}

      {/* Subtle bottom hint strip */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/35 px-3 sm:px-4">
        <span className="min-w-0 truncate text-[13px] text-muted-foreground" title={t.sourceTip}>
          {t.sourceTip}
        </span>
      </div>

      <ConfirmDialog
        open={fileDialog !== null}
        variant={fileDialog?.type === 'unsupported' ? 'warning' : 'default'}
        hideCancel={fileDialog?.type === 'unsupported'}
        title={
          fileDialog?.type === 'unsupported'
            ? t.unsupportedFileTitle
            : fileDialog?.type === 'replace_with_sheet'
              ? t.replaceBatchWithSheetTitle
              : fileDialog?.type === 'replace_with_demo'
                ? t.replaceDemoTitle
                : t.replaceContentTitle
        }
        description={
          fileDialog?.type === 'unsupported'
            ? fileDialog.detail || t.unsupportedFileFallbackDesc
            : fileDialog?.type === 'replace_with_docx'
              ? formatMessage(t.replaceContentWithDocsDesc, {
                  count: fileDialog.files.length,
                })
              : fileDialog?.type === 'replace_with_sheet'
                ? t.replaceBatchWithSheetDesc
                : fileDialog?.type === 'replace_with_demo'
                  ? t.replaceDemoDesc
                  : ''
        }
        cancelLabel={t.cancel}
        confirmLabel={fileDialog?.type === 'unsupported' ? t.gotIt : t.confirmReplace}
        onCancel={() => setFileDialog(null)}
        onConfirm={() => {
          if (fileDialog?.type === 'replace_with_docx') {
            const { files } = fileDialog;
            setFileDialog(null);
            void applyDocxFiles(files);
          } else if (fileDialog?.type === 'replace_with_sheet') {
            const { files } = fileDialog;
            setFileDialog(null);
            void applySpreadsheetFiles(files);
          } else if (fileDialog?.type === 'replace_with_demo') {
            setFileDialog(null);
            setSourceText(rulePack.defaults.sampleText, true);
          } else {
            setFileDialog(null);
          }
        }}
      />
    </section>
  );
}
