import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { colIndexToLetters } from '@/engine/documents/spreadsheetParser';
import { cn } from '@/lib/utils';
import type { HeaderRegion, SpreadsheetColumnConfig } from '@/types';

interface VirtualizedSheetTableProps {
  rows: string[][];
  colCount: number;
  headerRegion: HeaderRegion;
  columns?: SpreadsheetColumnConfig[];
  /** Original rows for subtle diff highlighting in redacted/restored preview */
  compareRows?: string[][];
  highlightChanged?: boolean;
  /** In Workbench mode, clicking a cell inside HeaderRegion overrides that column's semantic header */
  onOverrideHeaderCell?: (colIndex: number, rowIndex: number) => void;
  locale: 'zh' | 'en';
}

const ROW_HEIGHT = 32;
const COL_WIDTH = 148;
const ROW_NUM_WIDTH = 58;

export function VirtualizedSheetTable({
  rows,
  colCount,
  headerRegion,
  columns,
  compareRows,
  highlightChanged = true,
  onOverrideHeaderCell,
  locale,
}: VirtualizedSheetTableProps) {
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  });

  const safeColCount = Math.max(1, colCount);
  const totalWidth = ROW_NUM_WIDTH + safeColCount * COL_WIDTH;

  return (
    <div
      ref={parentRef}
      className="h-full w-full overflow-auto bg-background font-sans text-[13px]"
    >
      <div style={{ width: totalWidth, minWidth: '100%' }}>
        {/* Sticky Excel column letter + semantic header strip */}
        <div
          className="sticky top-0 z-20 flex border-b border-border bg-muted/90 backdrop-blur-xs"
          style={{ height: 30 }}
        >
          <div
            className="flex shrink-0 items-center justify-center border-r border-border font-mono text-[13px] text-muted-foreground"
            style={{ width: ROW_NUM_WIDTH }}
          >
            #
          </div>
          {Array.from({ length: safeColCount }, (_, c) => {
            const colCfg = columns?.[c];
            const isWarn = Boolean(colCfg?.warning);
            return (
              <div
                key={c}
                className={cn(
                  'flex shrink-0 items-center justify-between gap-1 border-r border-border px-2 font-medium text-foreground',
                  isWarn && 'bg-warning-subtle/80 text-warning',
                )}
                style={{ width: COL_WIDTH }}
                title={colCfg ? `${colIndexToLetters(c)}: ${colCfg.semanticHeader}` : colIndexToLetters(c)}
              >
                <span className="truncate">
                  <span className="mr-1 font-mono text-[13px] text-muted-foreground">
                    {colIndexToLetters(c)}
                  </span>
                  {colCfg?.semanticHeader ?? ''}
                </span>
              </div>
            );
          })}
        </div>

        {/* Virtualized rows */}
        <div
          style={{
            height: `${rowVirtualizer.getTotalSize()}px`,
            position: 'relative',
          }}
        >
          {rowVirtualizer.getVirtualItems().map((virtualRow) => {
            const rowIndex = virtualRow.index;
            const row = rows[rowIndex] ?? [];
            const compRow = compareRows?.[rowIndex];
            const isHeaderRow =
              headerRegion.startRow >= 0 &&
              rowIndex >= headerRegion.startRow &&
              rowIndex <= headerRegion.endRow;

            return (
              <div
                key={virtualRow.key}
                className={cn(
                  'absolute top-0 left-0 flex border-b border-border/70',
                  isHeaderRow ? 'bg-muted/60 font-medium' : rowIndex % 2 === 0 ? 'bg-card' : 'bg-background',
                )}
                style={{
                  height: `${virtualRow.size}px`,
                  transform: `translateY(${virtualRow.start}px)`,
                  width: totalWidth,
                }}
              >
                <div
                  className="flex shrink-0 items-center justify-center border-r border-border/70 bg-muted/30 font-mono text-[13px] text-muted-foreground tabular-nums"
                  style={{ width: ROW_NUM_WIDTH }}
                >
                  {rowIndex + 1}
                </div>
                {Array.from({ length: safeColCount }, (_, c) => {
                  const val = row[c] ?? '';
                  const changed =
                    highlightChanged &&
                    !isHeaderRow &&
                    compRow !== undefined &&
                    (compRow[c] ?? '') !== val;
                  const colCfg = columns?.[c];
                  const isOverriddenHeaderCell =
                    isHeaderRow && colCfg?.headerCellOverrideRow === rowIndex;
                  const canClickOverride = isHeaderRow && Boolean(onOverrideHeaderCell);

                  return (
                    <div
                      key={c}
                      onClick={
                        canClickOverride
                          ? () => onOverrideHeaderCell?.(c, rowIndex)
                          : undefined
                      }
                      title={
                        canClickOverride
                          ? `${val} (${locale === 'zh' ? '点击设为该列语义表头名' : 'Click to set as semantic header'})`
                          : val
                      }
                      className={cn(
                        'flex shrink-0 items-center truncate border-r border-border/60 px-2',
                        canClickOverride && 'cursor-pointer hover:bg-primary/10',
                        isOverriddenHeaderCell && 'bg-primary/15 text-primary ring-1 ring-primary/40 ring-inset',
                        changed && 'bg-primary/8 text-primary font-medium',
                      )}
                      style={{ width: COL_WIDTH }}
                    >
                      <span className="truncate">{val}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
