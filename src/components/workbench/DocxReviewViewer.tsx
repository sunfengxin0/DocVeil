import { useEffect, useMemo, useRef } from 'react';
import { Image as ImageIcon, Loader2, AlertCircle } from 'lucide-react';
import { RedactionPill } from '@/components/workbench/RedactionPill';
import { mapSpansToSegments } from '@/engine/documents/docxProcessor';
import {
  emitScrollSync,
  findCenterBlockIndex,
  isScrollSyncLockedFor,
  scrollElementToCenter,
  subscribeScrollSync,
} from '@/lib/scrollSync';
import { cn } from '@/lib/utils';
import type {
  DocxBatchItem,
  DocxRunStyle,
  DocxTextSegment,
  EntityCategory,
  Locale,
  RedactionSpan,
} from '@/types';

interface DocxReviewViewerProps {
  item: DocxBatchItem;
  locale: Locale;
  selectedCategory: EntityCategory | 'all';
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onToggleSpan: (span: RedactionSpan) => void;
  onEditSpan: (span: RedactionSpan, anchorEl: HTMLElement) => void;
}

function renderStyledPlainText(
  text: string,
  baseStart: number,
  baseEnd: number,
  runs: DocxRunStyle[],
  keyPrefix: string,
): React.ReactNode {
  if (baseEnd <= baseStart) return null;
  const relevantRuns = runs.filter((r) => r.end > baseStart && r.start < baseEnd);
  if (relevantRuns.length === 0) {
    return text.slice(baseStart, baseEnd);
  }

  const nodes: React.ReactNode[] = [];
  let cursor = baseStart;

  for (let i = 0; i < relevantRuns.length; i += 1) {
    const run = relevantRuns[i];
    const rStart = Math.max(baseStart, run.start);
    const rEnd = Math.min(baseEnd, run.end);
    if (rStart > cursor) {
      nodes.push(<span key={`${keyPrefix}-p-${cursor}`}>{text.slice(cursor, rStart)}</span>);
    }
    if (rEnd > rStart) {
      nodes.push(
        <span
          key={`${keyPrefix}-r-${rStart}-${i}`}
          className={cn(
            run.bold && 'font-semibold',
            run.italic && 'italic',
            run.underline && 'underline',
            run.strike && 'line-through',
          )}
          style={run.color ? { color: run.color } : undefined}
        >
          {text.slice(rStart, rEnd)}
        </span>,
      );
      cursor = rEnd;
    }
  }

  if (cursor < baseEnd) {
    nodes.push(<span key={`${keyPrefix}-tail-${cursor}`}>{text.slice(cursor, baseEnd)}</span>);
  }
  return nodes;
}

function getParagraphClassName(seg: DocxTextSegment): string {
  const { headingLevel, align, isListItem, isTextbox } = seg.style;
  return cn(
    'leading-7 text-foreground break-words',
    headingLevel === 1 && 'text-xl font-bold tracking-tight mt-4 mb-2',
    headingLevel === 2 && 'text-lg font-bold tracking-tight mt-3.5 mb-1.5',
    headingLevel === 3 && 'text-base font-semibold mt-3 mb-1',
    headingLevel && headingLevel >= 4 && 'text-sm font-semibold mt-2.5 mb-1',
    !headingLevel && 'text-sm my-1.5',
    align === 'center' && 'text-center',
    align === 'right' && 'text-right',
    align === 'justify' && 'text-justify',
    isListItem && 'relative pl-5',
    isTextbox && 'my-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-[13px]',
  );
}

export function DocxReviewViewer({
  item,
  locale,
  selectedCategory,
  scrollContainerRef,
  onToggleSpan,
  onEditSpan,
}: DocxReviewViewerProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  const segmentMap = useMemo(() => {
    const map = new Map<string, DocxTextSegment>();
    if (item.parsed) {
      for (const seg of item.parsed.segments) {
        map.set(seg.id, seg);
      }
    }
    return map;
  }, [item.parsed]);

  // Group spans by owning segment id for O(1) lookup during render
  const spansBySegment = useMemo(() => {
    const map = new Map<string, RedactionSpan[]>();
    if (!item.parsed || item.spans.length === 0) return map;

    const spanToSeg = mapSpansToSegments(item.parsed.segments, item.spans);
    const sortedSpans = [...item.spans].sort((a, b) => a.start - b.start);

    for (const sp of sortedSpans) {
      const seg = spanToSeg.get(sp.id);
      if (!seg) continue;
      let list = map.get(seg.id);
      if (!list) {
        list = [];
        map.set(seg.id, list);
      }
      list.push(sp);
    }

    return map;
  }, [item.parsed, item.spans]);

  // Bidirectional centered scroll sync: right scroll -> center corresponding left block
  useEffect(() => {
    const scrollEl = scrollContainerRef.current;
    if (!scrollEl) return;

    let rafId: number | null = null;
    const handleScroll = () => {
      if (isScrollSyncLockedFor('right')) return;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const container = rootRef.current;
        if (!container) return;
        const blocks = container.querySelectorAll('[data-block-index]');
        if (blocks.length === 0) return;
        const blockIndex = findCenterBlockIndex(scrollEl, blocks);
        if (blockIndex !== null) {
          emitScrollSync({ type: 'block', from: 'right', blockIndex });
        }
      });
    };

    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener('scroll', handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [scrollContainerRef, item.id]);

  // Listen to left-pane scroll -> center matching block on right
  useEffect(() => {
    return subscribeScrollSync((event) => {
      if (event.type !== 'block' || event.from !== 'left') return;
      const scrollEl = scrollContainerRef.current;
      const container = rootRef.current;
      if (!scrollEl || !container) return;

      const target = container.querySelector(`[data-block-index="${event.blockIndex}"]`);
      if (!target) return;
      scrollElementToCenter(scrollEl, target, 'auto');
    });
  }, [scrollContainerRef]);

  const renderSegmentInline = (seg: DocxTextSegment) => {
    const segSpans = spansBySegment.get(seg.id) ?? [];
    if (!seg.text) {
      return <span className="inline-block h-4">&nbsp;</span>;
    }

    if (segSpans.length === 0) {
      return renderStyledPlainText(seg.text, 0, seg.text.length, seg.runs, seg.id);
    }

    const nodes: React.ReactNode[] = [];
    let localCursor = 0;

    for (const sp of segSpans) {
      const relStart = sp.start - seg.start;
      const relEnd = sp.end - seg.start;
      if (relStart < localCursor || relEnd > seg.text.length) continue;

      if (relStart > localCursor) {
        nodes.push(
          <span key={`${seg.id}-t-${localCursor}`}>
            {renderStyledPlainText(seg.text, localCursor, relStart, seg.runs, `${seg.id}-${localCursor}`)}
          </span>,
        );
      }

      nodes.push(
        <RedactionPill
          key={`pill-${sp.id}`}
          span={sp}
          locale={locale}
          dimmed={selectedCategory !== 'all' && sp.category !== selectedCategory}
          onToggle={(target) => {
            onToggleSpan(target);
            if (seg.blockIndex !== undefined) {
              emitScrollSync(
                { type: 'block', from: 'right', blockIndex: seg.blockIndex, highlight: true },
                450,
              );
            }
          }}
          onEdit={onEditSpan}
        />,
      );

      localCursor = relEnd;
    }

    if (localCursor < seg.text.length) {
      nodes.push(
        <span key={`${seg.id}-end`}>
          {renderStyledPlainText(seg.text, localCursor, seg.text.length, seg.runs, `${seg.id}-end`)}
        </span>,
      );
    }

    return nodes;
  };

  const renderAuxCard = (title: string, segIds: string[]) => {
    if (segIds.length === 0) return null;
    return (
      <div className="rounded-lg border border-border bg-muted/35 px-4 py-3">
        <div className="mb-1.5 text-[13px] font-semibold tracking-wide text-muted-foreground uppercase">
          {title}
        </div>
        <div className="space-y-1 text-[13px] leading-6 text-foreground">
          {segIds.map((id) => {
            const seg = segmentMap.get(id);
            if (!seg) return null;
            return <div key={id}>{renderSegmentInline(seg)}</div>;
          })}
        </div>
      </div>
    );
  };

  if (item.status === 'parsing') {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>{locale === 'zh' ? '正在解析 Word 文档结构...' : 'Parsing Word structure...'}</span>
      </div>
    );
  }

  if (item.status === 'error' || !item.parsed) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive-border bg-destructive-subtle p-4 text-sm text-destructive">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>
          {item.errorMessage ||
            (locale === 'zh' ? '文档解析失败' : 'Failed to parse document')}
        </span>
      </div>
    );
  }

  const { parsed } = item;

  return (
    <div ref={rootRef} className="mx-auto max-w-3xl space-y-4 pb-8">
      {parsed.hasImages && (
        <div className="flex items-center gap-2 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-[13px] text-warning">
          <ImageIcon className="h-4 w-4 shrink-0" />
          <span>
            {locale === 'zh'
              ? '文档含图片，图片内文字未自动脱敏，请在导出前人工核对。'
              : 'This document contains images; text inside images is not automatically redacted.'}
          </span>
        </div>
      )}

      {renderAuxCard(locale === 'zh' ? '页眉' : 'Header', parsed.headerSegmentIds)}

      <div className="rounded-xl border border-border bg-card px-6 py-5 shadow-xs">
        {(() => {
          const orderedCounters = new Map<number, number>();
          return parsed.bodyBlocks.map((block, idx) => {
            if (block.type === 'paragraph') {
              const seg = segmentMap.get(block.segmentId);
              if (!seg) return null;
              const lvl = seg.style.listLevel ?? 0;
              let levelCount = 0;
              if (seg.style.isListItem && seg.style.listOrdered) {
                for (const key of orderedCounters.keys()) {
                  if (key > lvl) orderedCounters.delete(key);
                }
                levelCount = (orderedCounters.get(lvl) ?? 0) + 1;
                orderedCounters.set(lvl, levelCount);
              } else {
                orderedCounters.clear();
              }
              const listMarker = seg.style.listOrdered ? `${levelCount}.` : '•';
              const listIndent = seg.style.isListItem ? lvl * 16 : 0;

              return (
                <div
                  key={`blk-p-${block.blockIndex}-${seg.id}-${idx}`}
                  data-block-index={block.blockIndex}
                  className={getParagraphClassName(seg)}
                  style={listIndent > 0 ? { marginLeft: `${listIndent}px` } : undefined}
                >
                  {seg.style.isListItem && (
                    <span className="pointer-events-none absolute left-0.5 text-[13px] text-muted-foreground tabular-nums select-none">
                      {listMarker}
                    </span>
                  )}
                  {renderSegmentInline(seg)}
                </div>
              );
            }

            orderedCounters.clear();
            return (
              <div
                key={`blk-t-${block.blockIndex}-${idx}`}
                data-block-index={block.blockIndex}
                className="my-3 overflow-x-auto rounded-md border border-border"
              >
                <table className="w-full border-collapse text-left text-[13px]">
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={`r-${rIdx}`} className="border-b border-border last:border-b-0">
                        {row.cells.map((cell, cIdx) => {
                          const CellTag = cell.isHeader ? 'th' : 'td';
                          return (
                            <CellTag
                              key={`c-${rIdx}-${cIdx}`}
                              colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
                              rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
                              className={cn(
                                'min-w-[120px] border-r border-border px-3 py-2 align-top last:border-r-0',
                                cell.isHeader && 'bg-muted/60 font-semibold whitespace-nowrap',
                              )}
                            >
                              {cell.segmentIds.length === 0 ? (
                                <span className="text-muted-foreground">&nbsp;</span>
                              ) : (
                                <div className="space-y-1">
                                  {cell.segmentIds.map((segId) => {
                                    const seg = segmentMap.get(segId);
                                    if (!seg) return null;
                                    return (
                                      <div key={segId} className="leading-6">
                                        {renderSegmentInline(seg)}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </CellTag>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          });
        })()}
      </div>

      {renderAuxCard(locale === 'zh' ? '页脚' : 'Footer', parsed.footerSegmentIds)}
      {renderAuxCard(locale === 'zh' ? '批注' : 'Comments', parsed.commentSegmentIds)}
      {renderAuxCard(locale === 'zh' ? '脚注' : 'Footnotes', parsed.footnoteSegmentIds)}
      {renderAuxCard(locale === 'zh' ? '尾注' : 'Endnotes', parsed.endnoteSegmentIds)}
    </div>
  );
}
