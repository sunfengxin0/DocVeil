import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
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
import { VirtualizedSheetTable } from '../spreadsheet/VirtualizedSheetTable';
import {
  analyzeSpreadsheetRestore,
  restoreSpreadsheetPreviewRows,
} from '../../../engine/documents/spreadsheetEngine';
import {
  createRestoredSpreadsheetExportBundle,
  namingFromEditionMessages,
  triggerBrowserDownload,
} from '../../../engine/documents/exportBundle';
import type { EffectiveRestoreEntry } from '../../../engine/restore';
import { getCategoryLabelFromPack } from '../../../engine/rules/pack';
import { selectActiveRestoreSpreadsheet, useRestoreStore } from '../../store/useRestoreStore';
import { formatMessage, useEdition, useMessages } from '../../edition/context';
import { cn } from '../../lib/utils';
import type { CategoryId } from '../../../types';

interface SpreadsheetRestoreWorkspaceProps {
  effectiveEntries: EffectiveRestoreEntry[];
  onAddMoreFiles: () => void;
  onNotice: (msg: string) => void;
}

const UNBOUND_TRANSFORM_VALUE = '__unbound__';

export function SpreadsheetRestoreWorkspace({
  effectiveEntries,
  onAddMoreFiles,
  onNotice,
}: SpreadsheetRestoreWorkspaceProps) {
  const { rulePack } = useEdition();
  const t = useMessages();
  const {
    mode,
    spreadsheetBatch,
    activeSpreadsheetId,
    importedGlossary,
    fullwidthCompat,
    highlightRestored,
    disabledPlaceholders,
    disabledCategories,
    disabledColumns,
    disabledTransformIds,
    transformBindings,
    setActiveSpreadsheetId,
    setSpreadsheetSheetIndex,
    removeSpreadsheetFile,
    togglePlaceholderDisabled,
    toggleCategoryDisabled,
    toggleColumnDisabled,
    toggleTransformDisabled,
    setTransformBinding,
  } = useRestoreStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [onlyUnmatched, setOnlyUnmatched] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const activeItem = useMemo(
    () => selectActiveRestoreSpreadsheet({ mode, spreadsheetBatch, activeSpreadsheetId }),
    [mode, spreadsheetBatch, activeSpreadsheetId],
  );

  const columnTransforms = importedGlossary?.columnTransforms ?? [];

  const restoreOptions = useMemo(
    () => ({
      entries: effectiveEntries,
      columnTransforms,
      disabledPlaceholders,
      disabledCategories,
      disabledColumns,
      disabledTransformIds,
      transformBindings,
      fullwidthCompat,
      rulePack,
    }),
    [
      effectiveEntries,
      columnTransforms,
      disabledPlaceholders,
      disabledCategories,
      disabledColumns,
      disabledTransformIds,
      transformBindings,
      fullwidthCompat,
      rulePack,
    ],
  );

  const analysis = useMemo(() => {
    if (!activeItem?.parsed || activeItem.status !== 'ready') return null;
    return analyzeSpreadsheetRestore(activeItem.parsed, restoreOptions);
  }, [activeItem, restoreOptions]);

  const restoredSheets = useMemo(() => {
    if (!activeItem?.parsed || activeItem.status !== 'ready') return null;
    return restoreSpreadsheetPreviewRows(activeItem.parsed, restoreOptions);
  }, [activeItem, restoreOptions]);

  const activeSheet = activeItem?.parsed?.sheets[activeItem.activeSheetIndex] ?? activeItem?.parsed?.sheets[0] ?? null;
  const activeRestored = restoredSheets?.[activeItem?.activeSheetIndex ?? 0] ?? restoredSheets?.[0] ?? null;

  const { filteredPlaceholders, totalFilteredCount } = useMemo(() => {
    if (!analysis) return { filteredPlaceholders: [], totalFilteredCount: 0 };
    const q = searchQuery.trim().toLowerCase();
    const list: Array<{
      placeholder: string;
      original: string | null;
      matched: boolean;
      count: number;
      category: CategoryId;
    }> = [];
    let total = 0;
    for (const g of analysis.categoryGroups) {
      for (const p of g.placeholders) {
        if (onlyUnmatched && p.matched) continue;
        if (
          q &&
          !p.placeholder.toLowerCase().includes(q) &&
          !(p.original?.toLowerCase().includes(q) ?? false)
        ) {
          continue;
        }
        total += 1;
        if (list.length < 100) {
          list.push({ ...p, category: g.category });
        }
      }
    }
    return { filteredPlaceholders: list, totalFilteredCount: total };
  }, [analysis, searchQuery, onlyUnmatched]);

  const readyItems = useMemo(
    () => spreadsheetBatch.filter((i) => i.status === 'ready' && i.parsed !== null),
    [spreadsheetBatch],
  );

  const handleExport = async (targets: typeof readyItems) => {
    if (targets.length === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const bundle = await createRestoredSpreadsheetExportBundle(
        targets.map((i) => ({ name: i.name, buffer: i.buffer })),
        { ...restoreOptions, naming: namingFromEditionMessages(t) },
      );
      triggerBrowserDownload(bundle.blob, bundle.filename);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : t.sheetRestoreExportFailedFallback);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)]">
      {/* Left aggregated control panel (handles 100k+ entries without DOM freeze) */}
      <div className="flex min-h-0 flex-col border-b border-border bg-card lg:border-r lg:border-b-0">
        {/* File tab strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border bg-muted/40 px-3 py-1.5">
          {spreadsheetBatch.map((item) => {
            const isActive = item.id === activeItem?.id;
            return (
              <div
                key={item.id}
                onClick={() => setActiveSpreadsheetId(item.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSpreadsheetId(item.id);
                  }
                }}
                className={cn(
                  'flex max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[13px]',
                  isActive
                    ? 'border-primary/40 bg-card font-medium text-foreground'
                    : 'border-transparent text-muted-foreground hover:bg-card/70',
                )}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="truncate" title={item.name}>
                  {item.name}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSpreadsheetFile(item.id);
                  }}
                  className="ml-0.5 cursor-pointer text-muted-foreground hover:text-destructive"
                  aria-label={t.removeAria}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
          <Button type="button" variant="ghost" size="xs" onClick={onAddMoreFiles}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* Scrollable aggregated controls */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-[13px]">
          {/* 1. Format-Preserving Transforms (v2 glossary) with manual column rebinding */}
          {columnTransforms.length > 0 && activeItem?.parsed && (
            <div className="overflow-hidden rounded-md border border-border bg-card">
              <div className="border-b border-border bg-muted/40 px-2.5 py-1.5">
                <h3 className="font-medium text-foreground">
                  {formatMessage(t.sheetRestoreTransformsHeader, { count: columnTransforms.length })}
                </h3>
              </div>
              <div className="divide-y divide-border">
                {columnTransforms.map((tx) => {
                  const binding = analysis?.matchedTransformBindings[tx.id] ?? null;
                  const enabled = !disabledTransformIds[tx.id];
                  const currentVal = binding
                    ? `${binding.sheetName}::${binding.colIndex}`
                    : UNBOUND_TRANSFORM_VALUE;
                  return (
                    <div key={tx.id} className="space-y-1.5 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                          <Checkbox
                            checked={enabled}
                            onCheckedChange={() => toggleTransformDisabled(tx.id)}
                          />
                          <span className="truncate">{tx.semanticHeader}</span>
                        </label>
                        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[13px] text-muted-foreground">
                          {tx.kind === 'affine_number'
                            ? t.sheetRestoreKindAffine
                            : t.sheetRestoreKindDateShift}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 pl-5">
                        <span className="shrink-0 text-[13px] text-muted-foreground">
                          {t.sheetRestoreTargetColLabel}
                        </span>
                        <Select
                          value={currentVal}
                          onValueChange={(val) => {
                            if (val === UNBOUND_TRANSFORM_VALUE) return;
                            const sepIdx = val.lastIndexOf('::');
                            if (sepIdx <= 0) return;
                            const sheetName = val.slice(0, sepIdx);
                            const colIndex = Number.parseInt(val.slice(sepIdx + 2), 10);
                            if (!Number.isNaN(colIndex)) {
                              setTransformBinding(tx.id, { sheetName, colIndex });
                            }
                          }}
                        >
                          <SelectTrigger className="h-7 min-w-0 flex-1 bg-card text-[13px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={UNBOUND_TRANSFORM_VALUE}>
                              {t.sheetRestoreUnmatchedSelectOption}
                            </SelectItem>
                            {activeItem.parsed?.sheets.flatMap((s) =>
                              s.columns.map((c) => (
                                <SelectItem
                                  key={`${s.name}::${c.colIndex}`}
                                  value={`${s.name}::${c.colIndex}`}
                                >
                                  {s.name} / {c.semanticHeader}
                                </SelectItem>
                              )),
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. Aggregated by Category */}
          {analysis && analysis.categoryGroups.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="font-medium text-foreground">{t.sheetRestoreByCategoryTitle}</h3>
              <div className="space-y-1">
                {analysis.categoryGroups.map((group) => (
                  <label
                    key={group.category}
                    className="flex cursor-pointer items-center justify-between rounded border border-border px-2.5 py-1.5 hover:bg-muted/40"
                  >
                    <span className="flex items-center gap-2">
                      <Checkbox
                        checked={!disabledCategories[group.category]}
                        onCheckedChange={() => toggleCategoryDisabled(group.category)}
                      />
                      <span>{getCategoryLabelFromPack(group.category, rulePack)}</span>
                    </span>
                    <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
                      {formatMessage(t.sheetRestoreCategoryStats, {
                        count: group.placeholderCount.toLocaleString(),
                        occ: group.occurrenceCount.toLocaleString(),
                      })}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* 3. Aggregated by Column */}
          {analysis && analysis.columnSummaries.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="font-medium text-foreground">{t.sheetRestoreByColumnTitle}</h3>
              <div className="space-y-1">
                {analysis.columnSummaries.map((cs) => {
                  const colKey = `${cs.sheetName}::${cs.colIndex}`;
                  return (
                    <label
                      key={colKey}
                      className="flex cursor-pointer items-center justify-between rounded border border-border px-2.5 py-1.5 hover:bg-muted/40"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Checkbox
                          checked={!disabledColumns[colKey]}
                          onCheckedChange={() => toggleColumnDisabled(colKey)}
                        />
                        <span className="truncate">
                          {cs.sheetName} / {cs.semanticHeader}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[13px] text-muted-foreground tabular-nums">
                        {cs.matchedCount.toLocaleString()}
                        {cs.unmatchedCount > 0 && (
                          <span className="ml-1 text-warning">
                            {formatMessage(t.sheetRestoreColUnmatchedBadge, {
                              count: cs.unmatchedCount,
                            })}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Search & locate individual / unmatched placeholders (capped at 100 rendered) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-medium text-foreground">{t.sheetRestoreSearchTitle}</h3>
              <label className="flex cursor-pointer items-center gap-1 text-[13px] text-muted-foreground">
                <Checkbox
                  checked={onlyUnmatched}
                  onCheckedChange={(v) => setOnlyUnmatched(Boolean(v))}
                />
                <span>{t.sheetRestoreUnmatchedOnly}</span>
              </label>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.sheetRestoreSearchPlaceholder}
                className="h-8 pl-8 text-[13px]"
              />
            </div>

            <div className="max-h-60 divide-y divide-border overflow-y-auto rounded border border-border">
              {filteredPlaceholders.length === 0 ? (
                <p className="p-3 text-center text-[13px] text-muted-foreground">
                  {t.sheetRestoreNoSearchMatches}
                </p>
              ) : (
                filteredPlaceholders.map((p) => (
                  <div
                    key={p.placeholder}
                    className={cn(
                      'flex items-center justify-between gap-2 px-2.5 py-1.5 text-[13px]',
                      !p.matched && 'bg-warning-subtle/50',
                    )}
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
                      <Checkbox
                        disabled={!p.matched}
                        checked={p.matched && !disabledPlaceholders[p.placeholder]}
                        onCheckedChange={() => togglePlaceholderDisabled(p.placeholder)}
                      />
                      <span className="shrink-0 font-mono text-[13px] font-medium">
                        {p.placeholder}
                      </span>
                      <span className="truncate text-muted-foreground">
                        {p.matched ? p.original : t.restoreUnmatchedLabel}
                      </span>
                      {!p.matched && <AlertTriangle className="h-3 w-3 shrink-0 text-warning" />}
                    </label>
                    <span className="shrink-0 font-mono text-[13px] text-muted-foreground">
                      ×{p.count}
                    </span>
                  </div>
                ))
              )}
              {totalFilteredCount > 100 && (
                <p className="bg-muted/40 px-2.5 py-1.5 text-center text-[13px] text-muted-foreground">
                  {formatMessage(t.sheetRestoreTruncatedHint, {
                    shown: filteredPlaceholders.length,
                    total: totalFilteredCount,
                  })}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right virtualized restored preview + export bar */}
      <div className="flex min-h-0 flex-col bg-background">
        <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-[13px] lg:h-11 lg:flex-nowrap lg:py-0">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {activeItem?.parsed?.sheets.map((s, idx) => (
              <button
                key={`${s.name}-${idx}`}
                type="button"
                onClick={() => setSpreadsheetSheetIndex(activeItem.id, idx)}
                className={cn(
                  'flex shrink-0 cursor-pointer items-center gap-1 rounded px-2.5 py-1 text-[13px] transition-colors',
                  idx === activeItem.activeSheetIndex
                    ? 'bg-card font-medium text-foreground shadow-2xs ring-1 ring-border'
                    : 'text-muted-foreground hover:bg-card/60',
                )}
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>{s.name}</span>
              </button>
            ))}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
            <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
              {analysis
                ? `${analysis.totalMatchedOccurrences.toLocaleString()} / ${(analysis.totalMatchedOccurrences + analysis.totalUnmatchedOccurrences).toLocaleString()}`
                : '0 / 0'}
            </span>
            {readyItems.length <= 1 ? (
              <Button
                type="button"
                size="xs"
                disabled={readyItems.length === 0 || isExporting}
                onClick={() => void handleExport(readyItems)}
              >
                {isExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {t.sheetRestoreExportSingle}
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={!activeItem || activeItem.status !== 'ready' || isExporting}
                  onClick={() => {
                    if (activeItem && activeItem.status === 'ready') {
                      void handleExport([activeItem]);
                    }
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.sheetRestoreExportCurrent}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  className="tabular-nums"
                  disabled={readyItems.length === 0 || isExporting}
                  onClick={() => void handleExport(readyItems)}
                >
                  {isExporting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  {formatMessage(t.sheetRestoreExportAllZip, { count: readyItems.length })}
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1">
          {activeItem?.status === 'parsing' ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>{t.sheetRestoreParsing}</span>
            </div>
          ) : activeItem?.status === 'error' ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-destructive">
              <AlertCircle className="h-6 w-6" />
              <p className="font-medium">{activeItem.name}</p>
              <p className="text-[13px] opacity-90">{activeItem.errorMessage}</p>
            </div>
          ) : activeSheet && activeRestored ? (
            <VirtualizedSheetTable
              rows={activeRestored.rows}
              compareRows={activeSheet.rows}
              highlightChanged={highlightRestored}
              colCount={activeSheet.colCount}
              headerRegion={activeSheet.headerRegion}
              columns={activeSheet.columns}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
