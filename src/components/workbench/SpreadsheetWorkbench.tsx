import { useEffect, useMemo, useRef, useState } from 'react';
import * as Comlink from 'comlink';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Shuffle,
  Table2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { VirtualizedSheetTable } from '@/components/spreadsheet/VirtualizedSheetTable';
import { useAppStore } from '@/store/useAppStore';
import { useMappingStore } from '@/store/useMappingStore';
import { useRulesStore } from '@/store/useRulesStore';
import {
  useSpreadsheetStore,
  type SpreadsheetProgress,
} from '@/store/useSpreadsheetStore';
import {
  parseSpreadsheetBuffer,
  redactSpreadsheetBatch,
} from '@/engine/documents/spreadsheetEngine';
import { getEngineWorker } from '@/workers/workerClient';
import {
  createSpreadsheetExportBundle,
  shouldPromptVaultCommit,
  triggerBrowserDownload,
} from '@/engine/documents/exportBundle';
import { RULE_DEFINITIONS } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type {
  ColumnPolicyType,
  EntityCategory,
  FormatPreservingKind,
  ParsedSpreadsheetFile,
} from '@/types';

const POLICY_LABELS = {
  zh: {
    redact_column: '整列代号替换',
    format_preserving: '格式保留变换',
    content_scan: '内容扫描',
    keep: '不脱敏',
  },
  en: {
    redact_column: 'Column Redact',
    format_preserving: 'Format-Preserving',
    content_scan: 'Content Scan',
    keep: 'Keep Original',
  },
} as const;

export function SpreadsheetWorkbench() {
  const locale = useAppStore((s) => s.locale);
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

  const [isExporting, setIsExporting] = useState(false);
  const [vaultCommitModalOpen, setVaultCommitModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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
            parsed = await parseSpreadsheetBuffer(item.buffer.slice(0), item.name);
          }
          setProcessingProgress(null);
          updateSpreadsheetItem(item.id, { parsed, status: 'ready', errorMessage: undefined });
        } catch (err) {
          setProcessingProgress(null);
          updateSpreadsheetItem(item.id, {
            status: 'error',
            parsed: null,
            errorMessage:
              err instanceof Error
                ? err.message
                : locale === 'zh'
                  ? '表格解析失败，请确认文件未损坏。'
                  : 'Failed to parse spreadsheet file.',
          });
        } finally {
          parsingIdsRef.current.delete(item.id);
        }
      })();
    }
  }, [items, locale, setProcessingProgress, updateSpreadsheetItem]);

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
            locale,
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
              onProgress: (p) => {
                if (!cancelled) setProcessingProgress(p);
              },
            });
          }
          if (!cancelled) {
            setRedactionResult(res);
          }
        } catch (err) {
          console.error('[DocVeil] Spreadsheet redaction failed:', err);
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
    locale,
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
      setNotice(
        locale === 'zh'
          ? `暂不支持旧版表格格式（请先另存为 .xlsx 或 .csv）：${legacy.join('、')}`
          : `Legacy format not supported (save as .xlsx or .csv first): ${legacy.join(', ')}`,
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
        { includeGlossary: includeExportGlossary, locale },
      );
      triggerBrowserDownload(bundle.blob, bundle.filename);
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : locale === 'zh'
            ? '导出脱敏表格失败'
            : 'Failed to export redacted spreadsheet',
      );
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
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2 text-[13px]">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              clearSpreadsheetBatch();
              setInputMode('text');
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {locale === 'zh' ? '返回文本' : 'Back'}
          </Button>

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
                    {item.parsed.totalRows.toLocaleString()}行
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSpreadsheetFile(item.id);
                    if (items.length <= 1) setInputMode('text');
                  }}
                  className="ml-0.5 rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label="Remove"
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
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0 text-primary"
          >
            <Plus className="h-3.5 w-3.5" />
            {locale === 'zh' ? '添加表格' : 'Add Sheet'}
          </Button>
        </div>

        {/* Global switches & Export */}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground select-none">
            <Switch
              checked={shufflePlaceholderOrder}
              onCheckedChange={setShufflePlaceholderOrder}
            />
            <Shuffle className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{locale === 'zh' ? '随机打乱编号顺序' : 'Shuffle IDs'}</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground select-none">
            <Switch
              checked={globalExportAsStaticValues}
              onCheckedChange={setGlobalExportAsStaticValues}
            />
            <span>{locale === 'zh' ? '导出为静态值' : 'Static Values'}</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground select-none">
            <Switch
              checked={includeExportGlossary}
              onCheckedChange={setIncludeExportGlossary}
            />
            <span>{locale === 'zh' ? '附带导出词表' : 'Include Glossary'}</span>
          </label>

          <div
            role="group"
            aria-label={locale === 'zh' ? '预览模式切换' : 'Preview mode'}
            className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 text-[13px]"
          >
            <button
              type="button"
              onClick={() => setPreviewMode('redacted')}
              aria-pressed={previewMode === 'redacted'}
              className={cn(
                'cursor-pointer rounded px-2.5 py-1 transition-colors',
                previewMode === 'redacted'
                  ? 'bg-card font-medium text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {locale === 'zh' ? '脱敏后预览' : 'Redacted'}
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('original')}
              aria-pressed={previewMode === 'original'}
              className={cn(
                'cursor-pointer rounded px-2.5 py-1 transition-colors',
                previewMode === 'original'
                  ? 'bg-card font-medium text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {locale === 'zh' ? '原表预览' : 'Original'}
            </button>
          </div>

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
            {locale === 'zh' ? '导出脱敏结果' : 'Export Redacted'}
          </Button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 border-b border-warning-border bg-warning-subtle px-4 py-1.5 text-[13px] text-warning">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sheet tabs + Header Region controls */}
      {activeItem?.parsed && activeSheet && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-[13px]">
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
                    {locale === 'zh' ? '隐藏' : 'Hidden'}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Header Region start/end row */}
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground">
                {locale === 'zh' ? '表头区行号：' : 'Header Rows:'}
              </span>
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
                {locale === 'zh'
                  ? '（点击表头区单元格可覆写该列语义表头名）'
                  : '(Click header cell to override column label)'}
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
                  {locale === 'zh'
                    ? `本表公式转静态值（${activeSheet.formulas.length} 个公式${activeRedactedSheet && activeRedactedSheet.affectedFormulaCount > 0 ? `，受影响 ${activeRedactedSheet.affectedFormulaCount} 个` : ''}）`
                    : `Sheet static values (${activeSheet.formulas.length} formulas${activeRedactedSheet && activeRedactedSheet.affectedFormulaCount > 0 ? `, ${activeRedactedSheet.affectedFormulaCount} affected` : ''})`}
                </span>
              </label>
            )}
          </div>
        </div>
      )}

      {/* Column Policy configuration bar */}
      {activeItem?.parsed && activeSheet && (
        <div className="shrink-0 border-b border-border bg-card">
          {hasFormatPreserving && (
            <p className="border-b border-border/60 bg-primary/5 px-3 py-1.5 text-[13px] text-muted-foreground">
              {locale === 'zh'
                ? '格式保留变换提示：同批次同名列自动共享随机参数，保留线性趋势与大小排序以便 AI 分析；不对 AI 新建的跨行聚合公式（如 SUM）自动逆算。'
                : 'Format-Preserving Transform: Columns with the same header share random parameters across the batch, preserving trends and ordering; AI-created cross-row aggregates (e.g. SUM) are not auto-inverted.'}
            </p>
          )}
          <div className="overflow-x-auto px-3 py-2">
            <div className="flex gap-2">
              {activeSheet.columns.map((col) => (
                <div
                  key={col.colIndex}
                  className={cn(
                    'flex w-56 shrink-0 flex-col gap-1.5 rounded-md border p-2 text-[13px]',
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
                        title={
                          locale === 'zh'
                            ? `抽样发现 ${col.warning.sampleCount} 条强规则敏感项（如 ${col.warning.sampleValue}）`
                            : `Sampling detected ${col.warning.sampleCount} strong-rule hit(s) (e.g. ${col.warning.sampleValue})`
                        }
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {locale === 'zh' ? '漏敏预警' : 'Risk'}
                      </span>
                    )}
                  </div>

                  <select
                    value={col.policy}
                    onChange={(e) => {
                      const nextPolicy = e.target.value as ColumnPolicyType;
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
                    className="h-7 rounded border border-border bg-background px-1.5 text-[13px] text-foreground outline-none"
                  >
                    <option value="redact_column">{POLICY_LABELS[locale].redact_column}</option>
                    <option value="format_preserving">{POLICY_LABELS[locale].format_preserving}</option>
                    <option value="content_scan">{POLICY_LABELS[locale].content_scan}</option>
                    <option value="keep">{POLICY_LABELS[locale].keep}</option>
                  </select>

                  {col.policy === 'redact_column' && (
                    <div className="flex items-center gap-1">
                      <select
                        value={col.category}
                        onChange={(e) => {
                          const cat = e.target.value as EntityCategory;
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
                        className="h-7 min-w-0 flex-1 rounded border border-border bg-background px-1.5 text-[13px] text-foreground"
                      >
                        <option value="custom">
                          {locale === 'zh' ? '自定义前缀' : 'Custom Prefix'}
                        </option>
                        {RULE_DEFINITIONS.map((def) => (
                          <option key={def.key} value={def.key}>
                            {locale === 'zh' ? def.zhLabel : def.enLabel}
                          </option>
                        ))}
                      </select>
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
                          placeholder={locale === 'zh' ? '前缀' : 'Prefix'}
                        />
                      )}
                    </div>
                  )}

                  {col.policy === 'format_preserving' && (
                    <select
                      value={col.transformKind ?? 'affine_number'}
                      onChange={(e) =>
                        updateColumnConfig(activeItem.id, activeItem.activeSheetIndex, col.colIndex, {
                          transformKind: e.target.value as FormatPreservingKind,
                        })
                      }
                      className="h-7 rounded border border-border bg-background px-1.5 text-[13px] text-foreground"
                    >
                      <option value="affine_number">
                        {locale === 'zh' ? '数值仿射变换 (y=ax+b)' : 'Affine Number (y=ax+b)'}
                      </option>
                      <option value="date_shift">
                        {locale === 'zh' ? '日期统一平移 (d+Δ)' : 'Date Shift (d+Δ)'}
                      </option>
                    </select>
                  )}

                  {col.policy === 'content_scan' && (
                    <label
                      className="flex cursor-pointer items-center gap-1.5 text-[13px] text-muted-foreground select-none"
                      title={
                        modelStatus.state !== 'ready'
                          ? locale === 'zh'
                            ? '本地语义模型就绪后将同时启用 NER 扫描'
                            : 'NER runs once the local semantic model is ready'
                          : undefined
                      }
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
                      <span>
                        {locale === 'zh' ? '启用 NER 扫描' : 'Enable NER'}
                      </span>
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
                {locale === 'zh'
                  ? `正在解析表格${processingProgress ? ` (${processingProgress.percent}%)` : '...'}`
                  : `Parsing spreadsheet${processingProgress ? ` (${processingProgress.percent}%)` : '...'}`}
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
            locale={locale}
          />
        ) : null}
      </div>

      {/* Footer status strip */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-1.5 text-[13px] text-muted-foreground">
        <span>
          {activeSheet
            ? locale === 'zh'
              ? `共 ${activeSheet.rowCount.toLocaleString()} 行 × ${activeSheet.colCount} 列（全量处理，无截断）`
              : `${activeSheet.rowCount.toLocaleString()} rows × ${activeSheet.colCount} cols (full processing, no truncation)`
            : ''}
        </span>
        {isProcessing && processingProgress ? (
          <span className="inline-flex items-center gap-2 text-primary tabular-nums">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>
              {processingProgress.stage === 'parsing'
                ? locale === 'zh'
                  ? '解析中'
                  : 'Parsing'
                : processingProgress.stage === 'scanning'
                  ? locale === 'zh'
                    ? '扫描敏感项'
                    : 'Scanning'
                  : locale === 'zh'
                    ? '生成脱敏表'
                    : 'Materializing'}{' '}
              {processingProgress.percent}%
            </span>
          </span>
        ) : redactionResult ? (
          <span className="tabular-nums">
            {locale === 'zh'
              ? `生效映射 ${redactionResult.glossaryRows.length.toLocaleString()} 条（新增 ${redactionResult.newEntriesCount.toLocaleString()} 条）· 变换列 ${redactionResult.columnTransforms.length} 列`
              : `Active mappings: ${redactionResult.glossaryRows.length.toLocaleString()} (${redactionResult.newEntriesCount.toLocaleString()} new) · Transforms: ${redactionResult.columnTransforms.length}`}
          </span>
        ) : null}
      </div>

      {/* > 1,000 entries Mapping Vault commit confirmation dialog (ADR-0005) */}
      <ConfirmDialog
        open={vaultCommitModalOpen}
        title={locale === 'zh' ? '新增映射超过 1,000 条' : 'Over 1,000 New Mappings'}
        description={
          locale === 'zh'
            ? `本次表格脱敏共产生 ${redactionResult?.newEntriesCount.toLocaleString() ?? 0} 条新增映射。是否同时写入全局映射本？（无论是否写入，都会随包生成独立的 v2 导出词表用于后续还原）`
            : `This export contains ${redactionResult?.newEntriesCount.toLocaleString() ?? 0} new mappings. Also save them to your global Mapping Vault? (An independent v2 Export Glossary is always generated for restoration.)`
        }
        confirmLabel={locale === 'zh' ? '同时写入全局映射本' : 'Also Save to Mapping Vault'}
        cancelLabel={locale === 'zh' ? '仅生成导出词表' : 'Export Glossary Only'}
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
