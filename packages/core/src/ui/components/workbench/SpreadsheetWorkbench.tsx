import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Comlink from 'comlink';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Shuffle,
  Table2,
  X,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Input } from '../ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Switch } from '../ui/switch';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { VirtualizedSheetTable } from '../spreadsheet/VirtualizedSheetTable';
import { useAppStore } from '../../store/useAppStore';
import { useMappingStore } from '../../store/useMappingStore';
import { useRulesStore } from '../../store/useRulesStore';
import {
  useSpreadsheetStore,
  type SpreadsheetProgress,
} from '../../store/useSpreadsheetStore';
import {
  parseSpreadsheetBuffer,
  redactSpreadsheetBatch,
} from '../../../engine/documents/spreadsheetEngine';
import { getEngineWorker } from '../../worker/workerClient';
import {
  createSpreadsheetExportBundle,
  namingFromEditionMessages,
  shouldPromptVaultCommit,
  triggerBrowserDownload,
} from '../../../engine/documents/exportBundle';
import { formatMessage, useEdition, useMessages } from '../../edition/context';
import { cn } from '../../lib/utils';
import type {
  CategoryId,
  ColumnPolicyType,
  FormatPreservingKind,
  ParsedSpreadsheetFile,
} from '../../../types';

export function SpreadsheetWorkbench() {
  const { rulePack } = useEdition();
  const t = useMessages();
  const setInputMode = useAppStore((s) => s.setInputMode);
  const modelStatus = useAppStore((s) => s.modelStatus);
  const nerRevision = useAppStore((s) => s.nerRevision);
  const { enabledRules, whitelistRaw, customTermsRaw } = useRulesStore();
  const vaultEntries = useMappingStore((s) => s.entries);
  const vaultCounters = useMappingStore((s) => s.counters);
  const commitEntries = useMappingStore((s) => s.commitEntries);

  const {
    items,
    activeFileId,
    shufflePlaceholderOrder,
    globalExportAsStaticValues,
    includeExportGlossary,
    previewMode,
    redactionResult,
    isProcessing,
    processingProgress,
    configRevision,
    addSpreadsheetFiles,
    updateSpreadsheetItem,
    removeSpreadsheetFile,
    setActiveFileId,
    setActiveSheetIndex,
    updateSheetHeaderRegion,
    overrideColumnHeaderCell,
    updateColumnConfig,
    setSheetExportAsStaticValues,
    setShufflePlaceholderOrder,
    setGlobalExportAsStaticValues,
    setIncludeExportGlossary,
    setPreviewMode,
    setRedactionResult,
    setIsProcessing,
    setProcessingProgress,
    clearSpreadsheetBatch,
  } = useSpreadsheetStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const parsingIdsRef = useRef<Set<string>>(new Set());
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [vaultCommitModalOpen, setVaultCommitModalOpen] = useState(false);
  const [backConfirmOpen, setBackConfirmOpen] = useState(false);
  const [policiesExpanded, setPoliciesExpanded] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((msg: string | null) => {
    if (noticeTimerRef.current !== null) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(msg);
    if (msg) {
      noticeTimerRef.current = setTimeout(() => {
        setNotice(null);
        noticeTimerRef.current = null;
      }, 6000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const activeItem = useMemo(
    () => items.find((i) => i.id === activeFileId) ?? items[0] ?? null,
    [items, activeFileId],
  );

  const activeSheet = useMemo(() => {
    if (!activeItem?.parsed) return null;
    return (
      activeItem.parsed.sheets[activeItem.activeSheetIndex] ??
      activeItem.parsed.sheets[0] ??
      null
    );
  }, [activeItem]);

  // 1. Parse newly added .xlsx / .csv files
  useEffect(() => {
    const pending = items.filter(
      (i) => i.status === 'parsing' && !parsingIdsRef.current.has(i.id),
    );
    if (pending.length === 0) return;

    for (const item of pending) {
      parsingIdsRef.current.add(item.id);
      void (async () => {
        try {
          const bufCopy = item.buffer.slice(0);
          let parsed;
          try {
            parsed = await getEngineWorker().parseSpreadsheet(
              bufCopy,
              item.name,
              Comlink.proxy((p: SpreadsheetProgress) => setProcessingProgress(p)),
            );
          } catch {
            parsed = await parseSpreadsheetBuffer(item.buffer.slice(0), item.name, rulePack);
          }
          setProcessingProgress(null);
          updateSpreadsheetItem(item.id, { parsed, status: 'ready', errorMessage: undefined });
        } catch (err) {
          setProcessingProgress(null);
          updateSpreadsheetItem(item.id, {
            status: 'error',
            parsed: null,
            errorMessage: err instanceof Error ? err.message : t.sheetParseFailedFallback,
          });
        } finally {
          parsingIdsRef.current.delete(item.id);
        }
      })();
    }
  }, [items, rulePack, t.sheetParseFailedFallback, setProcessingProgress, updateSpreadsheetItem]);

  // 2. Recompute batch redaction preview whenever parsed files or column policies change
  useEffect(() => {
    const readyItems = items.filter(
      (i): i is typeof i & { parsed: ParsedSpreadsheetFile } =>
        i.status === 'ready' && i.parsed !== null,
    );
    if (readyItems.length === 0) {
      setRedactionResult(null);
      return;
    }

    let cancelled = false;
    setIsProcessing(true);

    const timer = setTimeout(() => {
      void (async () => {
        if (cancelled) return;
        try {
          const whitelist = whitelistRaw
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('#'));
          const customTerms = customTermsRaw
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('#'));
          const parsedFiles = readyItems.map((i) => i.parsed);
          const redactOpts = {
            shufflePlaceholderOrder,
            globalExportAsStaticValues,
            existingVaultEntries: vaultEntries,
            existingCounters: vaultCounters,
            ruleOptions: { enabledRules, whitelist, customTerms },
          };
          let res;
          try {
            res = await getEngineWorker().redactSpreadsheets(
              parsedFiles,
              redactOpts,
              Comlink.proxy((p: SpreadsheetProgress) => {
                if (!cancelled) setProcessingProgress(p);
              }),
            );
          } catch {
            res = redactSpreadsheetBatch(parsedFiles, {
              ...redactOpts,
              rulePack,
              onProgress: (p) => {
                if (!cancelled) setProcessingProgress(p);
              },
            });
          }
          if (!cancelled) {
            setRedactionResult(res);
          }
        } catch (err) {
          console.error('[Redactor] Spreadsheet redaction failed:', err);
        } finally {
          if (!cancelled) {
            setIsProcessing(false);
            setProcessingProgress(null);
          }
        }
      })();
    }, 80);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    items,
    configRevision,
    nerRevision,
    rulePack,
    shufflePlaceholderOrder,
    globalExportAsStaticValues,
    enabledRules,
    whitelistRaw,
    customTermsRaw,
    vaultEntries,
    vaultCounters,
    setRedactionResult,
    setIsProcessing,
    setProcessingProgress,
  ]);

  const activeRedactedSheet = useMemo(() => {
    if (!activeItem || !activeSheet || !redactionResult) return null;
    const readyItems = items.filter((i) => i.status === 'ready' && i.parsed !== null);
    const readyIdx = readyItems.findIndex((i) => i.id === activeItem.id);
    if (readyIdx < 0) return null;
    return redactionResult.redactedFiles[readyIdx]?.sheets[activeItem.activeSheetIndex] ?? null;
  }, [activeItem, activeSheet, redactionResult, items]);

  const handleAddFiles = async (fileList: FileList | File[]) => {
    const valid: Array<{ name: string; size: number; buffer: ArrayBuffer }> = [];
    const legacy: string[] = [];
    for (const f of Array.from(fileList)) {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      if (ext === 'xlsx' || ext === 'csv') {
        valid.push({ name: f.name, size: f.size, buffer: await f.arrayBuffer() });
      } else if (ext === 'xls' || ext === 'ods' || ext === 'numbers') {
        legacy.push(f.name);
      }
    }
    if (legacy.length > 0) {
      showNotice(
        formatMessage(t.sheetLegacyFormatWarning, {
          files: legacy.join(t.restoreListSeparator),
        }),
      );
    }
    if (valid.length > 0) {
      const ids = addSpreadsheetFiles(valid);
      if (ids[0]) setActiveFileId(ids[0]);
    }
  };

  const executeExport = async (commitToVault: boolean) => {
    if (!redactionResult || isExporting) return;
    const readyItems = items.filter((i) => i.status === 'ready' && i.parsed !== null);
    if (readyItems.length === 0) return;

    setIsExporting(true);
    try {
      if (commitToVault && redactionResult.glossaryRows.length > 0) {
        commitEntries(
          redactionResult.glossaryRows.map((row) => ({
            original: row.original,
            normalizedKey: row.normalizedKey,
            placeholder: row.placeholder,
            category: row.category,
          })),
          redactionResult.nextCounters,
        );
      }

      const bundle = await createSpreadsheetExportBundle(
        readyItems.map((item, idx) => ({
          buffer: item.buffer,
          redactedFile: redactionResult.redactedFiles[idx],
        })),
        redactionResult.glossaryRows,
        redactionResult.columnTransforms,
        { includeGlossary: includeExportGlossary, rulePack, naming: namingFromEditionMessages(t) },
      );
      triggerBrowserDownload(bundle.blob, bundle.filename);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : t.sheetExportFailedFallback);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportClick = () => {
    if (!redactionResult) return;
    if (shouldPromptVaultCommit(redactionResult.newEntriesCount)) {
      setVaultCommitModalOpen(true);
      return;
    }
    void executeExport(true);
  };

  const hasFormatPreserving = Boolean(
    activeSheet?.columns.some((c) => c.policy === 'format_preserving'),
  );
  const activePolicyCount = useMemo(
    () => (activeSheet ? activeSheet.columns.filter((c) => c.policy !== 'keep').length : 0),
    [activeSheet],
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".xlsx,.csv"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top file switcher & global batch actions */}
      <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-1.5 text-[13px]">
        <div className="flex min-w-[280px] flex-1 items-center gap-1.5 sm:min-w-[340px]">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="shrink-0"
            onClick={() => {
              if (items.length > 0) {
                setBackConfirmOpen(true);
              } else {
                clearSpreadsheetBatch();
                setInputMode('text');
              }
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.sheetBack}
          </Button>

          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
            {items.map((item) => {
              const isActive = item.id === activeItem?.id;
              return (
                <div
                  key={item.id}
                  onClick={() => setActiveFileId(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveFileId(item.id);
                    }
                  }}
                  className={cn(
                    'flex max-w-[220px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 transition-colors',
                    isActive
                      ? 'border-primary/40 bg-primary/8 font-medium text-foreground'
                      : 'border-transparent text-muted-foreground hover:bg-muted',
                  )}
                >
                  {item.status === 'parsing' ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                  ) : item.status === 'error' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  )}
                  <span className="truncate" title={item.name}>
                    {item.name}
                  </span>
                  {item.parsed && (
                    <span className="shrink-0 rounded bg-muted px-1.5 font-mono text-[13px] text-muted-foreground tabular-nums">
                      {formatMessage(t.sheetRowCountBadge, {
                        count: item.parsed.totalRows.toLocaleString(),
                      })}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeSpreadsheetFile(item.id);
                      if (items.length <= 1) setInputMode('text');
                    }}
                    className="ml-0.5 cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label={t.removeAria}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0 text-primary"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.sheetAdd}
          </Button>
        </div>

        {/* Global switches & Export */}
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground select-none">
            <Switch
              checked={shufflePlaceholderOrder}
              onCheckedChange={setShufflePlaceholderOrder}
            />
            <Shuffle className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{t.sheetShuffleIds}</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground select-none">
            <Switch
              checked={globalExportAsStaticValues}
              onCheckedChange={setGlobalExportAsStaticValues}
            />
            <span>{t.sheetStaticValues}</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground select-none">
            <Switch
              checked={includeExportGlossary}
              onCheckedChange={setIncludeExportGlossary}
            />
            <span>{t.sheetIncludeGlossary}</span>
          </label>

          <Tabs
            value={previewMode}
            onValueChange={(value) => setPreviewMode(value as 'redacted' | 'original')}
          >
            <TabsList aria-label={t.sheetPreviewModeAria}>
              <TabsTrigger value="redacted">{t.sheetPreviewRedacted}</TabsTrigger>
              <TabsTrigger value="original">{t.sheetPreviewOriginal}</TabsTrigger>
            </TabsList>
          </Tabs>

          <Button
            type="button"
            size="sm"
            disabled={!redactionResult || isProcessing || isExporting}
            onClick={handleExportClick}
          >
            {isExporting || isProcessing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {t.sheetExportRedacted}
          </Button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 border-b border-warning-border bg-warning-subtle px-4 py-1.5 text-[13px] text-warning">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => showNotice(null)}
            className="cursor-pointer rounded p-0.5 text-warning hover:bg-warning/15"
            aria-label={t.dismissAria}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sheet tabs + Header Region controls */}
      {activeItem?.parsed && activeSheet && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-1 text-[13px]">
          <div className="flex items-center gap-1 overflow-x-auto">
            {activeItem.parsed.sheets.map((s, idx) => (
              <button
                key={`${s.name}-${idx}`}
                type="button"
                onClick={() => setActiveSheetIndex(activeItem.id, idx)}
                className={cn(
                  'flex items-center gap-1 rounded px-2.5 py-1 text-[13px] transition-colors',
                  idx === activeItem.activeSheetIndex
                    ? 'bg-card font-medium text-foreground shadow-2xs ring-1 ring-border'
                    : 'text-muted-foreground hover:bg-card/60',
                )}
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>{s.name}</span>
                {s.hidden && (
                  <span className="rounded bg-warning-subtle px-1 text-[13px] text-warning">
                    {t.sheetHiddenBadge}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Header Region start/end row */}
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground">{t.sheetHeaderRowsLabel}</span>
              <Input
                type="number"
                min={0}
                max={activeSheet.rowCount}
                value={activeSheet.headerRegion.startRow >= 0 ? activeSheet.headerRegion.startRow + 1 : 0}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (Number.isNaN(v) || v <= 0) {
                    updateSheetHeaderRegion(activeItem.id, activeItem.activeSheetIndex, {
                      startRow: -1,
                      endRow: -1,
                    });
                  } else {
                    const start = v - 1;
                    const end = Math.max(start, activeSheet.headerRegion.endRow);
                    updateSheetHeaderRegion(activeItem.id, activeItem.activeSheetIndex, {
                      startRow: start,
                      endRow: end,
                    });
                  }
                }}
                className="h-7 w-14 px-1.5 text-center font-mono text-[13px]"
              />
              <span className="text-muted-foreground">-</span>
              <Input
                type="number"
                min={0}
                max={activeSheet.rowCount}
                value={activeSheet.headerRegion.endRow >= 0 ? activeSheet.headerRegion.endRow + 1 : 0}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (Number.isNaN(v) || v <= 0) {
                    updateSheetHeaderRegion(activeItem.id, activeItem.activeSheetIndex, {
                      startRow: -1,
                      endRow: -1,
                    });
                  } else {
                    const end = v - 1;
                    const start =
                      activeSheet.headerRegion.startRow < 0
                        ? 0
                        : Math.min(activeSheet.headerRegion.startRow, end);
                    updateSheetHeaderRegion(activeItem.id, activeItem.activeSheetIndex, {
                      startRow: start,
                      endRow: end,
                    });
                  }
                }}
                className="h-7 w-14 px-1.5 text-center font-mono text-[13px]"
              />
              <span className="text-[13px] text-muted-foreground">
                {t.sheetHeaderOverrideHint}
              </span>
            </div>

            {activeSheet.formulas.length > 0 && (
              <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground">
                <Switch
                  checked={activeSheet.exportAsStaticValues}
                  onCheckedChange={(checked) =>
                    setSheetExportAsStaticValues(activeItem.id, activeItem.activeSheetIndex, checked)
                  }
                />
                <span>
                  {formatMessage(t.sheetStaticValuesFormulaHint, {
                    total: activeSheet.formulas.length,
                    affectedPart:
                      activeRedactedSheet && activeRedactedSheet.affectedFormulaCount > 0
                        ? formatMessage(t.sheetStaticValuesAffectedPart, {
                            affected: activeRedactedSheet.affectedFormulaCount,
                          })
                        : '',
                  })}
                </span>
              </label>
            )}

            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setPoliciesExpanded((prev) => !prev)}
              aria-expanded={policiesExpanded}
              className="gap-1.5"
            >
              {policiesExpanded ? (
                <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              )}
              <span>{policiesExpanded ? t.sheetTogglePoliciesHide : t.sheetTogglePoliciesShow}</span>
              <span className="text-muted-foreground tabular-nums">
                {formatMessage(t.sheetPoliciesCount, {
                  active: activePolicyCount,
                  total: activeSheet.columns.length,
                })}
              </span>
            </Button>
          </div>
        </div>
      )}

      {/* Column Policy configuration bar */}
      {activeItem?.parsed && activeSheet && policiesExpanded && (
        <div className="shrink-0 border-b border-border bg-card">
          {hasFormatPreserving && (
            <p className="border-b border-border/60 bg-primary/5 px-3 py-1 text-[13px] text-muted-foreground">
              {t.sheetFormatPreservingHint}
            </p>
          )}
          <div className="overflow-x-auto px-3 py-1.5">
            <div className="flex gap-1.5">
              {activeSheet.columns.map((col) => (
                <div
                  key={col.colIndex}
                  className={cn(
                    'flex w-56 shrink-0 flex-col gap-1 rounded-md border p-1.5 text-[13px]',
                    col.warning
                      ? 'border-warning-border bg-warning-subtle/40'
                      : col.policy !== 'keep'
                        ? 'border-primary/30 bg-primary/4'
                        : 'border-border bg-muted/20',
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-medium text-foreground" title={col.semanticHeader}>
                      {col.semanticHeader}
                    </span>
                    {col.warning && (
                      <span
                        className="inline-flex shrink-0 items-center gap-0.5 rounded bg-warning/15 px-1.5 py-0.5 text-[13px] font-medium text-warning"
                        title={formatMessage(t.sheetRiskTooltip, {
                          count: col.warning.sampleCount,
                          sample: col.warning.sampleValue,
                        })}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {t.sheetRiskLabel}
                      </span>
                    )}
                  </div>

                  <Select
                    value={col.policy}
                    onValueChange={(value) => {
                      const nextPolicy = value as ColumnPolicyType;
                      updateColumnConfig(activeItem.id, activeItem.activeSheetIndex, col.colIndex, {
                        policy: nextPolicy,
                        ...(nextPolicy === 'format_preserving' && !col.transformKind
                          ? {
                              transformKind:
                                col.detectedType === 'date' ? 'date_shift' : 'affine_number',
                            }
                          : {}),
                      });
                    }}
                  >
                    <SelectTrigger className="h-7 bg-card text-[13px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="redact_column">{t.sheetPolicyRedactColumn}</SelectItem>
                      <SelectItem value="format_preserving">{t.sheetPolicyFormatPreserving}</SelectItem>
                      <SelectItem value="content_scan">{t.sheetPolicyContentScan}</SelectItem>
                      <SelectItem value="keep">{t.sheetPolicyKeep}</SelectItem>
                    </SelectContent>
                  </Select>

                  {col.policy === 'redact_column' && (
                    <div className="flex items-center gap-1">
                      <Select
                        value={col.category}
                        onValueChange={(value) => {
                          const cat = value as CategoryId;
                          updateColumnConfig(
                            activeItem.id,
                            activeItem.activeSheetIndex,
                            col.colIndex,
                            {
                              category: cat,
                              ...(cat === 'custom'
                                ? { customPrefix: col.customPrefix || col.semanticHeader }
                                : { customPrefix: undefined }),
                            },
                          );
                        }}
                      >
                        <SelectTrigger className="h-7 min-w-0 flex-1 bg-card text-[13px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="custom">{t.sheetCustomPrefixOption}</SelectItem>
                          {rulePack.categories
                            .filter((c) => c.id !== 'custom')
                            .map((def) => (
                              <SelectItem key={def.id} value={def.id}>
                                {def.label}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      {col.category === 'custom' && (
                        <Input
                          value={col.customPrefix ?? col.semanticHeader}
                          onChange={(e) =>
                            updateColumnConfig(
                              activeItem.id,
                              activeItem.activeSheetIndex,
                              col.colIndex,
                              { customPrefix: e.target.value },
                            )
                          }
                          className="h-7 w-20 px-1.5 text-[13px]"
                          placeholder={t.sheetPrefixPlaceholder}
                        />
                      )}
                    </div>
                  )}

                  {col.policy === 'format_preserving' && (
                    <Select
                      value={col.transformKind ?? 'affine_number'}
                      onValueChange={(value) =>
                        updateColumnConfig(activeItem.id, activeItem.activeSheetIndex, col.colIndex, {
                          transformKind: value as FormatPreservingKind,
                        })
                      }
                    >
                      <SelectTrigger className="h-7 bg-card text-[13px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="affine_number">{t.sheetTransformAffine}</SelectItem>
                        <SelectItem value="date_shift">{t.sheetTransformDateShift}</SelectItem>
                      </SelectContent>
                    </Select>
                  )}

                  {col.policy === 'content_scan' && (
                    <label
                      className="flex cursor-pointer items-center gap-1.5 text-[13px] text-muted-foreground select-none"
                      title={modelStatus.state !== 'ready' ? t.sheetNerModelNotReadyTip : undefined}
                    >
                      <Checkbox
                        checked={Boolean(col.enableNer)}
                        onCheckedChange={(checked) =>
                          updateColumnConfig(
                            activeItem.id,
                            activeItem.activeSheetIndex,
                            col.colIndex,
                            { enableNer: Boolean(checked) },
                          )
                        }
                      />
                      <span>{t.sheetEnableNer}</span>
                    </label>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main virtualized table viewport */}
      <div className="min-h-0 flex-1">
        {activeItem?.status === 'parsing' ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>
                {`${t.sheetParsingLabel}${processingProgress ? ` (${processingProgress.percent}%)` : '...'}`}
              </span>
            </div>
          </div>
        ) : activeItem?.status === 'error' ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-destructive">
            <AlertCircle className="h-6 w-6" />
            <p className="font-medium">{activeItem.name}</p>
            <p className="text-[13px] opacity-90">{activeItem.errorMessage}</p>
          </div>
        ) : activeSheet ? (
          <VirtualizedSheetTable
            rows={
              previewMode === 'redacted' && activeRedactedSheet
                ? activeRedactedSheet.rows
                : activeSheet.rows
            }
            compareRows={previewMode === 'redacted' ? activeSheet.rows : undefined}
            colCount={activeSheet.colCount}
            headerRegion={activeSheet.headerRegion}
            columns={activeSheet.columns}
            onOverrideHeaderCell={(colIndex, rowIndex) =>
              overrideColumnHeaderCell(activeItem.id, activeItem.activeSheetIndex, colIndex, rowIndex)
            }
          />
        ) : null}
      </div>

      {/* Footer status strip */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-border bg-muted/35 px-3 text-[13px] text-muted-foreground sm:px-4">
        <span>
          {activeSheet
            ? formatMessage(t.sheetFooterDimensions, {
                rows: activeSheet.rowCount.toLocaleString(),
                cols: activeSheet.colCount,
              })
            : ''}
        </span>
        {isProcessing && processingProgress ? (
          <span className="inline-flex items-center gap-2 text-primary tabular-nums">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>
              {processingProgress.stage === 'parsing'
                ? t.sheetStageParsing
                : processingProgress.stage === 'scanning'
                  ? t.sheetStageScanning
                  : t.sheetStageMaterializing}{' '}
              {processingProgress.percent}%
            </span>
          </span>
        ) : redactionResult ? (
          <span className="tabular-nums">
            {formatMessage(t.sheetFooterStats, {
              mappings: redactionResult.glossaryRows.length.toLocaleString(),
              newCount: redactionResult.newEntriesCount.toLocaleString(),
              transforms: redactionResult.columnTransforms.length,
            })}
          </span>
        ) : null}
      </div>

      {/* Confirm returning to text mode and clearing spreadsheet batch */}
      <ConfirmDialog
        open={backConfirmOpen}
        title={t.sheetBackConfirmTitle}
        description={t.sheetBackConfirmDesc}
        confirmLabel={t.sheetBackConfirmAction}
        cancelLabel={t.cancel}
        onConfirm={() => {
          setBackConfirmOpen(false);
          clearSpreadsheetBatch();
          setInputMode('text');
        }}
        onCancel={() => setBackConfirmOpen(false)}
      />

      {/* > 1,000 entries Mapping Vault commit confirmation dialog (ADR-0005) */}
      <ConfirmDialog
        open={vaultCommitModalOpen}
        title={t.sheetVaultModalTitle}
        description={formatMessage(t.sheetVaultModalDesc, {
          count: redactionResult?.newEntriesCount.toLocaleString() ?? 0,
        })}
        confirmLabel={t.sheetVaultModalConfirm}
        cancelLabel={t.sheetVaultModalCancel}
        onConfirm={() => {
          setVaultCommitModalOpen(false);
          void executeExport(true);
        }}
        onCancel={() => {
          setVaultCommitModalOpen(false);
          void executeExport(false);
        }}
      />
    </div>
  );
}
