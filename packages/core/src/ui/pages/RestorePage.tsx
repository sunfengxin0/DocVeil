import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Download,
  Eraser,
  FileText,
  Info,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { useMappingStore } from '../store/useMappingStore';
import {
  importRestoreFilesIntoStore,
  selectActiveRestoreDocx,
  useRestoreStore,
  type RestoreImportWarning,
} from '../store/useRestoreStore';
import {
  analyzeDocxRestoreMatches,
  buildEffectiveRestoreEntries,
  groupRestoreMatches,
  scanRestoreTokens,
  type GroupedRestorePlaceholder,
} from '../../engine/restore';
import { exportRestoredDocx } from '../../engine/documents/docxProcessor';
import {
  getBatchItemSourceText,
  getDocumentFileKind,
  isDocumentBatchItemReady,
  resolveItemKind,
} from '../../engine/documents/textDocumentProcessor';
import {
  createRestoredDocxExportBundle,
  namingFromEditionMessages,
  triggerBrowserDownload,
} from '../../engine/documents/exportBundle';
import { DocxRestorePreview } from '../components/restore/DocxRestorePreview';
import { TextDocumentRestorePreview } from '../components/restore/TextDocumentRestorePreview';
import { SpreadsheetRestoreWorkspace } from '../components/restore/SpreadsheetRestoreWorkspace';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { Input } from '../components/ui/input';
import { Switch } from '../components/ui/switch';
import { getCategoryColor } from '../../engine/categoryColors';
import { formatMessage, useEdition, useMessages } from '../edition/context';
import { cn } from '../lib/utils';
import type { EditionMessages } from '../../types';

const PREVIEW_DEBOUNCE_MS = 150;

function formatImportWarnings(warnings: RestoreImportWarning[], t: EditionMessages): string {
  const legacy = warnings.filter((w) => w.code === 'legacy_doc').map((w) => w.fileName);
  const legacySheet = warnings
    .filter((w) => w.code === 'legacy_spreadsheet')
    .map((w) => w.fileName);
  const oversized = warnings.filter((w) => w.code === 'oversized').map((w) => w.fileName);
  const invalidGlossary = warnings
    .filter((w) => w.code === 'invalid_glossary')
    .map((w) => w.fileName);
  const unsupported = warnings.filter((w) => w.code === 'unsupported').map((w) => w.fileName);

  const sep = t.restoreListSeparator;
  const parts: string[] = [];
  if (legacy.length > 0) {
    parts.push(formatMessage(t.restoreWarningLegacyDoc, { files: legacy.join(sep) }));
  }
  if (legacySheet.length > 0) {
    parts.push(formatMessage(t.restoreWarningLegacySheet, { files: legacySheet.join(sep) }));
  }
  if (oversized.length > 0) {
    parts.push(formatMessage(t.restoreWarningOversized, { files: oversized.join(sep) }));
  }
  if (invalidGlossary.length > 0) {
    parts.push(
      formatMessage(t.restoreWarningInvalidGlossary, { files: invalidGlossary.join(sep) }),
    );
  }
  if (unsupported.length > 0) {
    parts.push(formatMessage(t.restoreWarningUnsupported, { files: unsupported.join(sep) }));
  }
  return parts.join(t.restoreClauseSeparator);
}

interface PlaceholderRowProps {
  item: GroupedRestorePlaceholder;
  disabled: boolean;
  isOverridden: boolean;
  onToggleDisabled: (placeholder: string) => void;
  onSetOverride: (placeholder: string, value: string) => void;
  onClearOverride: (placeholder: string) => void;
}

function PlaceholderRow({
  item,
  disabled,
  isOverridden,
  onToggleDisabled,
  onSetOverride,
  onClearOverride,
}: PlaceholderRowProps) {
  const { rulePack } = useEdition();
  const t = useMessages();
  const color = getCategoryColor(item.category, rulePack);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.original ?? '');

  useEffect(() => {
    if (!editing) {
      setDraft(item.original ?? '');
    }
  }, [item.original, editing]);

  const isChecked = item.matched && !disabled;

  const commitDraft = () => {
    const nextVal = draft;
    if (!item.matched && nextVal.length === 0) {
      setEditing(false);
      return;
    }
    if (!isOverridden && item.matched && nextVal === (item.original ?? '')) {
      setEditing(false);
      return;
    }
    onSetOverride(item.placeholder, nextVal);
    setEditing(false);
  };

  return (
    <li
      className={cn(
        'flex flex-col gap-1.5 px-3 py-2.5 text-[13px] transition-colors',
        !item.matched && 'bg-warning-subtle/60',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Checkbox
            disabled={!item.matched}
            checked={isChecked}
            onCheckedChange={() => onToggleDisabled(item.placeholder)}
            aria-label={item.placeholder}
          />
          <span
            className={cn(
              'inline-flex shrink-0 items-center rounded px-1.5 py-0.5 font-mono text-[13px] font-medium',
              color.tag,
              disabled && 'opacity-60',
            )}
          >
            {item.placeholder}
          </span>
          {!item.matched && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-warning/15 px-1.5 py-0.5 text-[13px] font-medium text-warning">
              <AlertTriangle className="h-3 w-3" />
              {t.restoreUnmatchedLabel}
            </span>
          )}
          {item.matched && item.source === 'override' && (
            <span className="shrink-0 rounded bg-accent px-1.5 py-0.5 text-[13px] font-medium text-accent-foreground">
              {t.restoreSourceOverride}
            </span>
          )}
          {item.matched && item.source === 'imported_glossary' && (
            <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[13px] font-medium text-primary">
              {t.restoreSourceGlossary}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {item.matched && !editing && (
            <button
              type="button"
              onClick={() => {
                setDraft(item.original ?? '');
                setEditing(true);
              }}
              title={t.restoreEditValue}
              aria-label={t.restoreEditValue}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}
          {isOverridden && (
            <button
              type="button"
              onClick={() => {
                onClearOverride(item.placeholder);
                setEditing(false);
              }}
              title={t.restoreResetOverride}
              aria-label={t.restoreResetOverride}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-muted-foreground tabular-nums">
            ×{item.count}
          </span>
        </div>
      </div>

      <div className="pl-6">
        {!item.matched || editing ? (
          <div className="flex items-center gap-1.5">
            <Input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  commitDraft();
                } else if (e.key === 'Escape') {
                  setDraft(item.original ?? '');
                  setEditing(false);
                }
              }}
              onBlur={() => {
                if (editing || (!item.matched && draft.length > 0)) {
                  commitDraft();
                }
              }}
              placeholder={t.restoreInlineInputPlaceholder}
              className="h-7 text-[13px]"
              autoFocus={editing}
            />
            {(editing || draft.length > 0) && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onMouseDown={(e) => e.preventDefault()}
                onClick={commitDraft}
                aria-label={t.restoreEditValue}
              >
                <Check className="h-3 w-3" />
              </Button>
            )}
          </div>
        ) : (
          <p
            onClick={() => {
              setDraft(item.original ?? '');
              setEditing(true);
            }}
            className={cn(
              'cursor-text break-all rounded px-1 py-0.5 text-[13px] transition-colors hover:bg-muted/70',
              disabled ? 'text-muted-foreground line-through' : 'text-foreground',
            )}
          >
            {item.original}
          </p>
        )}
      </div>
    </li>
  );
}

export function RestorePage() {
  const { rulePack } = useEdition();
  const t = useMessages();
  const vaultEntries = useMappingStore((s) => s.entries);

  const {
    mode,
    inputText,
    fullwidthCompat,
    highlightRestored,
    docxBatch,
    activeDocxId,
    importedGlossary,
    disabledPlaceholders,
    inlineOverrides,
    setInputText,
    setFullwidthCompat,
    setHighlightRestored,
    setActiveDocxId,
    removeDocxFile,
    returnToTextMode,
    clearImportedGlossary,
    togglePlaceholderDisabled,
    setInlineOverride,
    clearInlineOverride,
  } = useRestoreStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const appendDocxInputRef = useRef<HTMLInputElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [copied, setCopied] = useState(false);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [pendingReplaceFiles, setPendingReplaceFiles] = useState<File[] | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Debounced in-memory restored .docx buffer for right-hand Shadow DOM preview
  const [previewBuffer, setPreviewBuffer] = useState<ArrayBuffer | null>(null);
  const [isPreviewUpdating, setIsPreviewUpdating] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const activeDocx = useMemo(
    () => selectActiveRestoreDocx({ mode, docxBatch, activeDocxId }),
    [mode, docxBatch, activeDocxId],
  );
  const activeDocKind = activeDocx ? resolveItemKind(activeDocx) : 'docx';

  // Three-layer read-only dictionary: inline override > imported glossary > local mapping vault
  const effectiveEntries = useMemo(
    () =>
      buildEffectiveRestoreEntries(
        vaultEntries,
        importedGlossary?.entries,
        inlineOverrides,
        rulePack,
      ),
    [vaultEntries, importedGlossary, inlineOverrides, rulePack],
  );

  const disabledSet = useMemo(
    () => new Set(Object.keys(disabledPlaceholders).filter((k) => disabledPlaceholders[k])),
    [disabledPlaceholders],
  );

  // Text mode scan & restore
  const textMatches = useMemo(
    () =>
      mode === 'text'
        ? scanRestoreTokens(inputText, effectiveEntries, { fullwidthCompat, rulePack })
        : [],
    [mode, inputText, effectiveEntries, fullwidthCompat, rulePack],
  );

  const textGrouped = useMemo(() => groupRestoreMatches(textMatches), [textMatches]);

  const textSegments = useMemo(() => {
    if (mode !== 'text') return [];
    const segments: Array<
      | { kind: 'plain'; text: string }
      | { kind: 'restored'; text: string; category: (typeof textMatches)[number]['category']; key: string }
    > = [];
    let cursor = 0;
    for (const m of textMatches) {
      if (m.start < cursor) continue;
      if (m.start > cursor) {
        segments.push({ kind: 'plain', text: inputText.slice(cursor, m.start) });
      }
      const shouldRestore =
        m.matched && m.original !== null && !disabledSet.has(m.canonicalPlaceholder);
      if (shouldRestore) {
        segments.push({
          kind: 'restored',
          text: m.original!,
          category: m.category,
          key: m.id,
        });
      } else {
        segments.push({ kind: 'plain', text: m.rawToken });
      }
      cursor = m.end;
    }
    if (cursor < inputText.length) {
      segments.push({ kind: 'plain', text: inputText.slice(cursor) });
    }
    return segments;
  }, [mode, inputText, textMatches, disabledSet]);

  const restoredText = useMemo(
    () => textSegments.map((seg) => seg.text).join(''),
    [textSegments],
  );

  // Per-doc match summary for tab bar badges
  const docSummaryMap = useMemo(() => {
    const map = new Map<string, { total: number; matched: number; unmatchedPlaceholders: number }>();
    if (mode !== 'docx_batch') return map;
    for (const doc of docxBatch) {
      if (!isDocumentBatchItemReady(doc)) continue;
      const sourceText = getBatchItemSourceText(doc);
      const matches = scanRestoreTokens(sourceText, effectiveEntries, {
        fullwidthCompat,
        rulePack,
      });
      if (resolveItemKind(doc) === 'docx' && doc.parsed) {
        const analysis = analyzeDocxRestoreMatches(doc.parsed, matches);
        map.set(doc.id, {
          total: matches.length,
          matched: analysis.matchedOccurrenceCount,
          unmatchedPlaceholders: analysis.unmatchedPlaceholderCount,
        });
      } else {
        const grouped = groupRestoreMatches(matches);
        map.set(doc.id, {
          total: matches.length,
          matched: matches.filter((m) => m.matched).length,
          unmatchedPlaceholders: grouped.filter((g) => !g.matched).length,
        });
      }
    }
    return map;
  }, [mode, docxBatch, effectiveEntries, fullwidthCompat, rulePack]);

  // Active document analysis (supports .docx, .md, and .txt)
  const activeDocAnalysis = useMemo(() => {
    if (mode !== 'docx_batch' || !activeDocx || !isDocumentBatchItemReady(activeDocx)) return null;
    const sourceText = getBatchItemSourceText(activeDocx);
    const matches = scanRestoreTokens(sourceText, effectiveEntries, {
      fullwidthCompat,
      rulePack,
    });
    if (activeDocKind === 'docx' && activeDocx.parsed) {
      return analyzeDocxRestoreMatches(activeDocx.parsed, matches);
    }
    const grouped = groupRestoreMatches(matches);
    return {
      matches,
      grouped,
      matchedOccurrenceCount: matches.filter((m) => m.matched).length,
      unmatchedPlaceholderCount: grouped.filter((g) => !g.matched).length,
      commentMatchCount: 0,
    };
  }, [mode, activeDocx, activeDocKind, effectiveEntries, fullwidthCompat, rulePack]);

  // Debounced in-memory OOXML restore generation for right-side Shadow DOM preview (.docx only)
  useEffect(() => {
    if (
      mode !== 'docx_batch' ||
      !activeDocx ||
      activeDocKind !== 'docx' ||
      activeDocx.status !== 'ready' ||
      !activeDocx.parsed
    ) {
      setPreviewBuffer(null);
      setIsPreviewUpdating(false);
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    setIsPreviewUpdating(true);
    setPreviewError(null);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const blob = await exportRestoredDocx(activeDocx.buffer, activeDocx.parsed!, {
            entries: effectiveEntries,
            disabledPlaceholders: disabledSet,
            fullwidthCompat,
            highlightRestored,
            rulePack,
          });
          const nextBuf = await blob.arrayBuffer();
          if (cancelled) return;
          setPreviewBuffer(nextBuf);
        } catch (err) {
          if (cancelled) return;
          setPreviewError(
            err instanceof Error ? err.message : t.restorePreviewFailedFallback,
          );
        } finally {
          if (!cancelled) setIsPreviewUpdating(false);
        }
      })();
    }, PREVIEW_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    mode,
    activeDocx,
    activeDocKind,
    effectiveEntries,
    disabledSet,
    fullwidthCompat,
    highlightRestored,
    rulePack,
    t.restorePreviewFailedFallback,
  ]);

  const copyTextSafely = async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch {
      // Fall back to execCommand when Clipboard API is temporarily blocked
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    try {
      textarea.select();
      document.execCommand('copy');
    } catch {
      // Ignore fallback failure so copy feedback still resolves cleanly
    } finally {
      document.body.removeChild(textarea);
    }
  };

  const showNotice = (msg: string) => {
    setImportNotice(msg);
    setTimeout(() => {
      setImportNotice((cur) => (cur === msg ? null : cur));
    }, 6000);
  };

  const executeImportFiles = async (files: File[]) => {
    const result = await importRestoreFilesIntoStore(files);
    if (result.warnings.length > 0) {
      showNotice(formatImportWarnings(result.warnings, t));
    }
    if (result.addedDocxIds[0]) {
      setActiveDocxId(result.addedDocxIds[0]);
    }
  };

  const handleIncomingFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const hasDocFile = files.some((f) => {
      const lower = f.name.toLowerCase();
      return (
        getDocumentFileKind(f.name) !== null ||
        lower.endsWith('.xlsx') ||
        lower.endsWith('.csv')
      );
    });
    if (mode === 'text' && hasDocFile && inputText.trim().length > 0) {
      setPendingReplaceFiles(files);
      return;
    }
    await executeImportFiles(files);
  };

  const readyDocs = useMemo(
    () => docxBatch.filter((d) => isDocumentBatchItemReady(d)),
    [docxBatch],
  );

  const handleExportDocs = async (targetDocs: typeof readyDocs) => {
    if (targetDocs.length === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const bundle = await createRestoredDocxExportBundle(targetDocs, {
        entries: effectiveEntries,
        disabledPlaceholders: disabledSet,
        fullwidthCompat,
        rulePack,
        naming: namingFromEditionMessages(t),
      });
      triggerBrowserDownload(bundle.blob, bundle.filename);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : t.restoreExportFailedFallback);
    } finally {
      setIsExporting(false);
    }
  };

  const pendingDocxCount =
    pendingReplaceFiles?.filter((f) => getDocumentFileKind(f.name) !== null).length ?? 0;
  const pendingSpreadsheetCount =
    pendingReplaceFiles?.filter((f) => {
      const lower = f.name.toLowerCase();
      return lower.endsWith('.xlsx') || lower.endsWith('.csv');
    }).length ?? 0;
  const replaceIsSpreadsheet = pendingSpreadsheetCount > 0;
  const replaceModalTitle = replaceIsSpreadsheet
    ? t.restoreReplaceSpreadsheetTitle
    : t.restoreReplaceTitle;
  const replaceModalDesc = (
    replaceIsSpreadsheet ? t.restoreReplaceSpreadsheetDesc : t.restoreReplaceDesc
  ).replace('{count}', String(replaceIsSpreadsheet ? pendingSpreadsheetCount : pendingDocxCount));

  if (mode === 'spreadsheet_batch') {
    return (
      <div
        className="flex h-full min-h-0 flex-col"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setIsDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setIsDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files?.length) {
            void handleIncomingFiles(e.dataTransfer.files);
          }
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".docx,.md,.markdown,.txt,.xlsx,.csv,.json"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void handleIncomingFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 text-[13px] sm:px-4">
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="shrink-0 whitespace-nowrap"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5 text-muted-foreground" />
              {t.restoreImportButton}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="shrink-0 whitespace-nowrap"
              onClick={returnToTextMode}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t.backToTextRestore}
            </Button>
          </div>
          <div className="flex shrink-0 items-center gap-3 whitespace-nowrap">
            <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-[13px] text-foreground select-none">
              <Switch
                checked={highlightRestored}
                onCheckedChange={(checked) => setHighlightRestored(checked)}
              />
              <span>{t.highlightRestored}</span>
            </label>
            {rulePack.allowFullwidthBrackets && (
              <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap text-foreground select-none">
                <Switch
                  checked={fullwidthCompat}
                  onCheckedChange={(checked) => setFullwidthCompat(checked)}
                />
                <span>{t.fullwidthCompat}</span>
              </label>
            )}
          </div>
        </div>

        {importedGlossary && (
          <div className="flex items-center justify-between gap-2 border-b border-primary/20 bg-primary/5 px-4 py-1.5 text-[13px]">
            <div className="flex min-w-0 items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="shrink-0 font-medium text-primary">{t.importedGlossaryBadge}</span>
              <span className="truncate text-foreground" title={importedGlossary.fileName}>
                {importedGlossary.fileName}
              </span>
              <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0 font-mono text-[13px] text-primary tabular-nums">
                {importedGlossary.entries.length}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={clearImportedGlossary}
              className="h-6 shrink-0 text-muted-foreground hover:text-destructive"
            >
              <X className="h-3.5 w-3.5" />
              <span>{t.clearImportedGlossary}</span>
            </Button>
          </div>
        )}

        {importNotice && (
          <div className="flex items-center justify-between gap-2 border-b border-warning-border bg-warning-subtle px-4 py-1.5 text-[13px] text-warning">
            <span className="truncate" title={importNotice}>
              {importNotice}
            </span>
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

        <SpreadsheetRestoreWorkspace
          effectiveEntries={effectiveEntries}
          onAddMoreFiles={() => fileInputRef.current?.click()}
          onNotice={showNotice}
        />

        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/35 px-3 sm:px-4">
          <span className="truncate text-[13px] text-muted-foreground" title={t.restoreReadonlyHint}>
            {t.restoreReadonlyHint}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-2 lg:grid-rows-1"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files?.length) {
          void handleIncomingFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".docx,.md,.markdown,.txt,.xlsx,.csv,.json"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleIncomingFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={appendDocxInputRef}
        type="file"
        multiple
        accept=".docx,.md,.markdown,.txt,.xlsx,.csv,.json"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleIncomingFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* LEFT PANE */}
      <section
        className={cn(
          'flex min-h-0 min-w-0 flex-col border-b border-border bg-card lg:border-r lg:border-b-0',
          isDragOver && 'ring-2 ring-primary/40 ring-inset',
        )}
      >
        {/* Top toolbar */}
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 text-[13px] sm:px-4">
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="shrink-0 whitespace-nowrap"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5 text-muted-foreground" />
              {t.restoreImportButton}
            </Button>

            {mode === 'docx_batch' ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="shrink-0 whitespace-nowrap"
                onClick={returnToTextMode}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t.backToTextRestore}
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="shrink-0 whitespace-nowrap"
                disabled={!inputText}
                onClick={() => setInputText('')}
              >
                <Eraser className="h-3.5 w-3.5" />
                {t.clear}
              </Button>
            )}
          </div>

          {rulePack.allowFullwidthBrackets && (
            <label className="flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap text-foreground select-none">
              <Switch
                checked={fullwidthCompat}
                onCheckedChange={(checked) => setFullwidthCompat(checked)}
              />
              <span>{t.fullwidthCompat}</span>
            </label>
          )}
        </div>

        {/* Imported Glossary session banner */}
        {importedGlossary && (
          <div className="flex items-center justify-between gap-2 border-b border-primary/20 bg-primary/5 px-4 py-1.5 text-[13px]">
            <div className="flex min-w-0 items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="shrink-0 font-medium text-primary">
                {t.importedGlossaryBadge}
              </span>
              <span className="truncate text-foreground" title={importedGlossary.fileName}>
                {importedGlossary.fileName}
              </span>
              <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0 font-mono text-[13px] text-primary tabular-nums">
                {importedGlossary.entries.length}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={clearImportedGlossary}
              title={t.clearImportedGlossary}
              className="h-6 shrink-0 text-muted-foreground hover:text-destructive"
            >
              <X className="h-3.5 w-3.5" />
              <span>{t.clearImportedGlossary}</span>
            </Button>
          </div>
        )}

        {/* Multi-document .docx batch tab bar */}
        {mode === 'docx_batch' && docxBatch.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border bg-muted/40 px-3 py-1.5">
            {docxBatch.map((doc) => {
              const isActive = doc.id === activeDocx?.id;
              const docKind = resolveItemKind(doc);
              const summary = docSummaryMap.get(doc.id);
              const hasUnmatched = (summary?.unmatchedPlaceholders ?? 0) > 0;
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
                    'group flex max-w-[250px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px] transition-colors',
                    isActive
                      ? 'border-primary/40 bg-card font-medium text-foreground shadow-2xs'
                      : 'border-transparent bg-transparent text-muted-foreground hover:bg-card/70 hover:text-foreground',
                  )}
                >
                  {doc.status === 'parsing' ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                  ) : doc.status === 'error' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 shrink-0 text-primary/80" />
                  )}
                  <span className="shrink-0 rounded bg-muted px-1 py-0 font-mono text-[13px] font-medium uppercase text-muted-foreground">
                    {docKind}
                  </span>
                  <span className="truncate" title={doc.name}>
                    {doc.name}
                  </span>
                  {doc.status === 'ready' && summary && (
                    <span
                      className={cn(
                        'shrink-0 rounded px-1.5 py-0 font-mono text-[13px] tabular-nums',
                        hasUnmatched
                          ? 'bg-warning-subtle text-warning'
                          : isActive
                            ? 'bg-accent text-accent-foreground'
                            : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {summary.matched}/{summary.total}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeDocxFile(doc.id);
                    }}
                    title={t.restoreRemoveDocTooltip}
                    aria-label={t.restoreRemoveDocTooltip}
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
              onClick={() => appendDocxInputRef.current?.click()}
              className="shrink-0 text-primary hover:bg-accent hover:text-accent-foreground"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.addMoreDocx}
            </Button>
          </div>
        )}

        {/* Non-blocking import warning strip */}
        {importNotice && (
          <div className="flex items-center justify-between gap-2 border-b border-warning-border bg-warning-subtle px-4 py-1.5 text-[13px] text-warning">
            <span className="truncate" title={importNotice}>
              {importNotice}
            </span>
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

        {/* Left main content */}
        {mode === 'text' ? (
          <>
            <div className="min-h-0 flex-1 border-b border-border p-4">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={t.restorePlaceholder}
                className="h-full w-full resize-none bg-transparent text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
              />
            </div>

            <div className="flex max-h-72 min-h-0 flex-col bg-card">
              {textGrouped.length > 0 && (
                <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/30 px-4 py-1.5 text-[13px] text-muted-foreground">
                  <span>
                    {formatMessage(t.restorePlaceholderCountHeader, {
                      matched: textGrouped.filter((g) => g.matched).length,
                      total: textGrouped.length,
                    })}
                  </span>
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto">
                {textGrouped.length === 0 ? (
                  <p className="px-4 py-3 text-[13px] text-muted-foreground">
                    {t.restoreTextNoPlaceholders}
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {textGrouped.map((item) => (
                      <PlaceholderRow
                        key={item.placeholder}
                        item={item}
                        disabled={Boolean(disabledPlaceholders[item.placeholder])}
                        isOverridden={item.placeholder in inlineOverrides}
                        onToggleDisabled={togglePlaceholderDisabled}
                        onSetOverride={setInlineOverride}
                        onClearOverride={clearInlineOverride}
                      />
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Comment hit non-blocking light notice (ADR-0002) */}
            {activeDocAnalysis && activeDocAnalysis.commentMatchCount > 0 && (
              <div className="flex items-start gap-2 border-b border-primary/20 bg-primary/5 px-4 py-2 text-[13px] text-foreground">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  {t.restoreCommentNotice.replace(
                    '{count}',
                    String(activeDocAnalysis.commentMatchCount),
                  )}
                </span>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto">
              {activeDocx?.status === 'parsing' ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>{t.restoreParsingDocx}</span>
                </div>
              ) : activeDocx?.status === 'error' ? (
                <div className="m-4 flex flex-col items-center justify-center gap-2 rounded-lg border border-destructive-border bg-destructive-subtle p-6 text-center text-sm text-destructive">
                  <AlertCircle className="h-5 w-5" />
                  <p className="font-medium">{activeDocx.name}</p>
                  <p className="text-[13px] opacity-90">{activeDocx.errorMessage}</p>
                </div>
              ) : !activeDocAnalysis || activeDocAnalysis.grouped.length === 0 ? (
                <p className="px-4 py-10 text-center text-[13px] text-muted-foreground">
                  {t.restoreNoPlaceholders}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {activeDocAnalysis.grouped.map((item) => (
                    <PlaceholderRow
                      key={item.placeholder}
                      item={item}
                      disabled={Boolean(disabledPlaceholders[item.placeholder])}
                      isOverridden={item.placeholder in inlineOverrides}
                      onToggleDisabled={togglePlaceholderDisabled}
                      onSetOverride={setInlineOverride}
                      onClearOverride={clearInlineOverride}
                    />
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Read-only session footer hint */}
        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/35 px-3 sm:px-4">
          <span className="truncate text-[13px] text-muted-foreground" title={t.restoreReadonlyHint}>
            {t.restoreReadonlyHint}
          </span>
        </div>
      </section>

      {/* RIGHT PANE */}
      <section className="relative flex min-h-0 min-w-0 flex-col bg-background">
        <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-1.5 text-[13px] text-muted-foreground sm:px-4 lg:h-11 lg:flex-nowrap lg:py-0">
          <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">
            <span className="truncate font-medium text-foreground">{t.restorePreviewTitle}</span>
            {mode === 'docx_batch' && isPreviewUpdating && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[13px] text-primary">
                <Loader2 className="h-3 w-3 animate-spin" />
                {t.restoreUpdatingPreview}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-[13px] text-foreground select-none">
              <Switch
                checked={highlightRestored}
                onCheckedChange={(checked) => setHighlightRestored(checked)}
              />
              <span>{t.highlightRestored}</span>
            </label>

            {mode === 'text' ? (
              <Button
                type="button"
                size="xs"
                disabled={!restoredText}
                onClick={async () => {
                  await copyTextSafely(restoredText);
                  setCopied(true);
                  if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                  copyTimerRef.current = setTimeout(() => setCopied(false), 1800);

                  setCopyToast(t.restoreCopiedToast);
                  if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
                  toastTimerRef.current = setTimeout(() => setCopyToast(null), 4000);
                }}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t.copied : t.copyRestored}
              </Button>
            ) : readyDocs.length <= 1 ? (
              <Button
                type="button"
                size="xs"
                disabled={readyDocs.length === 0 || isExporting}
                onClick={() => void handleExportDocs(readyDocs)}
              >
                {isExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {t.exportRestored}
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={!activeDocx || activeDocx.status !== 'ready' || isExporting}
                  onClick={() => {
                    if (activeDocx && activeDocx.status === 'ready') {
                      void handleExportDocs([activeDocx]);
                    }
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.exportCurrentDocx}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  className="tabular-nums"
                  disabled={readyDocs.length === 0 || isExporting}
                  onClick={() => void handleExportDocs(readyDocs)}
                >
                  {isExporting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  {formatMessage(t.exportAllDocxZip, { count: readyDocs.length })}
                </Button>
              </>
            )}
          </div>
        </div>

        <div
          ref={previewScrollRef}
          className={cn(
            'min-h-0 flex-1 overflow-auto',
            mode === 'docx_batch' ? 'bg-muted/25 p-3' : 'p-4',
          )}
        >
          {mode === 'text' ? (
            restoredText ? (
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-foreground">
                {highlightRestored
                  ? textSegments.map((seg, idx) =>
                      seg.kind === 'restored' ? (
                        <span
                          key={seg.key}
                          className={cn(
                            'rounded-xs px-0.5 transition-colors',
                            getCategoryColor(seg.category, rulePack).restoreHighlight,
                          )}
                        >
                          {seg.text}
                        </span>
                      ) : (
                        <span key={idx}>{seg.text}</span>
                      ),
                    )
                  : restoredText}
              </pre>
            ) : (
              <p className="text-sm text-muted-foreground">{t.restoreEmptyPreview}</p>
            )
          ) : activeDocx?.status === 'error' ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-destructive-border bg-destructive-subtle p-6 text-center text-sm text-destructive">
              <AlertCircle className="h-5 w-5" />
              <p className="font-medium">{activeDocx.name}</p>
              <p className="text-[13px] opacity-90">{activeDocx.errorMessage}</p>
            </div>
          ) : activeDocx ? (
            activeDocKind === 'docx' ? (
              <DocxRestorePreview
                docId={activeDocx.id}
                buffer={previewBuffer}
                isUpdating={isPreviewUpdating || activeDocx.status === 'parsing'}
                error={previewError}
                scrollContainerRef={previewScrollRef}
              />
            ) : activeDocx.textParsed ? (
              <TextDocumentRestorePreview
                textParsed={activeDocx.textParsed}
                entries={effectiveEntries}
                disabledPlaceholders={disabledSet}
                fullwidthCompat={fullwidthCompat}
                highlightRestored={highlightRestored}
              />
            ) : (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>{t.restoreParsingDocx}</span>
              </div>
            )
          ) : null}
        </div>

        {copyToast && (
          <div className="absolute right-4 bottom-11 z-20 flex items-center gap-2 rounded-lg bg-foreground px-3.5 py-2 text-[13px] text-background shadow-lg">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>{copyToast}</span>
          </div>
        )}

        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/35 px-3 text-[13px] text-muted-foreground sm:px-4">
          {mode === 'docx_batch' && activeDocx && (
            <span className="min-w-0 truncate text-foreground/80" title={activeDocx.name}>
              {activeDocx.name}
            </span>
          )}
          <span className="ml-auto shrink-0 whitespace-nowrap tabular-nums">
            {mode === 'text'
              ? `${textMatches.filter((m) => m.matched).length} / ${textMatches.length}`
              : activeDocAnalysis
                ? `${activeDocAnalysis.matchedOccurrenceCount} / ${activeDocAnalysis.matches.length}`
                : '0 / 0'}
          </span>
        </div>
      </section>

      {/* Confirm dialog when dropping .docx / .xlsx / .csv onto non-empty text mode */}
      <ConfirmDialog
        open={pendingReplaceFiles !== null}
        title={replaceModalTitle}
        description={replaceModalDesc}
        confirmLabel={t.restoreReplaceConfirm}
        cancelLabel={t.restoreCancel}
        onCancel={() => setPendingReplaceFiles(null)}
        onConfirm={() => {
          const files = pendingReplaceFiles;
          setPendingReplaceFiles(null);
          setInputText('');
          if (files) void executeImportFiles(files);
        }}
      />
    </div>
  );
}
