import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, Check, Pencil, ArrowRight, ShieldOff, X, Loader2 } from 'lucide-react';
import { selectActiveDocx, useAppStore } from '@/store/useAppStore';
import { useMappingStore } from '@/store/useMappingStore';
import { useRulesStore } from '@/store/useRulesStore';
import { buildRedactedText } from '@/engine/merger';
import { createDocxExportBundle, triggerBrowserDownload } from '@/engine/documents/exportBundle';
import {
  getBatchItemSourceText,
  isDocumentBatchItemReady,
  resolveItemKind,
} from '@/engine/documents/textDocumentProcessor';
import { DocxReviewViewer } from '@/components/workbench/DocxReviewViewer';
import { DocxRedactedPreview } from '@/components/workbench/DocxRedactedPreview';
import { TextDocumentReviewViewer } from '@/components/workbench/TextDocumentReviewViewer';
import { TextDocumentPreview } from '@/components/workbench/TextDocumentPreview';
import { ManualMarkPopover } from '@/components/workbench/ManualMarkPopover';
import { RedactionPill } from '@/components/workbench/RedactionPill';
import {
  extractReviewSelection,
  type SelectionAnchor,
} from '@/lib/reviewSelection';
import {
  emitScrollSync,
  isScrollSyncLockedFor,
  scrollElementToCenter,
  subscribeScrollSync,
} from '@/lib/scrollSync';
import { getCategoryLabel, UI_TEXT } from '@/i18n/messages';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { getCategoryColor } from '@/lib/categoryColors';
import type { EntityCategory, RedactionSpan } from '@/types';

interface PopoverPos {
  top: number;
  left: number;
}

interface ReviewSelectionDraft {
  text: string;
  start: number;
  end: number;
  anchor: SelectionAnchor;
}

interface GroupedTerm {
  normalizedKey: string;
  original: string;
  placeholder: string;
  category: EntityCategory;
  total: number;
  enabledCount: number;
  representative: RedactionSpan;
}

const POPOVER_WIDTH = 336;
const POPOVER_EST_HEIGHT = 164;

export function ReviewPane() {
  const {
    locale,
    inputMode,
    sourceText,
    spans: singleSpans,
    docxBatch,
    activeDocxId,
    includeExportGlossary,
    isDemoContent,
    addManualMark,
    toggleSpanEnabled,
    setAllSameTermEnabled,
    setCategoryEnabledForDoc,
    setCustomPlaceholder,
    setFocusedSpanId,
    setActiveView,
    setIncludeExportGlossary,
  } = useAppStore();
  const { entries: vaultEntries, commitEntries } = useMappingStore();
  const addToWhitelist = useRulesStore((s) => s.addToWhitelist);

  const activeDocx = selectActiveDocx({ inputMode, docxBatch, activeDocxId });
  const activeDocKind = activeDocx ? resolveItemKind(activeDocx) : 'docx';

  const spans = inputMode === 'docx_batch' ? (activeDocx?.spans ?? []) : singleSpans;
  const activeSourceText =
    inputMode === 'docx_batch' ? (activeDocx ? getBatchItemSourceText(activeDocx) : '') : sourceText;

  const [viewMode, setViewMode] = useState<'review' | 'entities' | 'preview'>('review');
  const [selectedCategory, setSelectedCategory] = useState<EntityCategory | 'all'>('all');
  const [editingSpan, setEditingSpan] = useState<RedactionSpan | null>(null);
  const [popoverPos, setPopoverPos] = useState<PopoverPos | null>(null);
  const [customDraft, setCustomDraft] = useState('');
  const [customError, setCustomError] = useState('');
  const [reviewSelection, setReviewSelection] = useState<ReviewSelectionDraft | null>(null);
  const [pendingScrollSpanId, setPendingScrollSpanId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; showRestoreLink: boolean } | null>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const reviewContentRef = useRef<HTMLDivElement>(null);

  const t = UI_TEXT[locale];
  const redactedText = useMemo(
    () => buildRedactedText(activeSourceText, spans),
    [activeSourceText, spans],
  );
  const activeCount = spans.filter((s) => s.enabled).length;
  const readyDocxCount = docxBatch.filter((d) => isDocumentBatchItemReady(d)).length;

  // Reset transient state when switching documents or modes
  useEffect(() => {
    setSelectedCategory('all');
    setEditingSpan(null);
    setReviewSelection(null);
    if (inputMode !== 'docx_batch') {
      setViewMode((cur) => (cur === 'preview' ? 'review' : cur));
    }
  }, [activeDocxId, inputMode]);

  // Clear review selection when switching view modes or source text changes
  useEffect(() => {
    setReviewSelection(null);
  }, [viewMode, activeSourceText]);

  // Jump to and highlight a specific pill after clicking an entity row in docx_batch mode
  useEffect(() => {
    if (viewMode !== 'review' || !pendingScrollSpanId) return;
    const scrollEl = scrollContainerRef.current;
    const contentEl = reviewContentRef.current;
    if (!scrollEl || !contentEl) return;

    const rafId = requestAnimationFrame(() => {
      const target = contentEl.querySelector(
        `[data-span-id="${CSS.escape(pendingScrollSpanId)}"]`,
      ) as HTMLElement | null;
      if (target) {
        scrollElementToCenter(scrollEl, target, 'smooth');
        target.classList.add('ring-2', 'ring-primary', 'ring-offset-1');
        setTimeout(() => {
          target.classList.remove('ring-2', 'ring-primary', 'ring-offset-1');
        }, 1200);
      }
      setPendingScrollSpanId(null);
    });

    return () => cancelAnimationFrame(rafId);
  }, [viewMode, pendingScrollSpanId]);

  // Plain-text mode: listen to scroll ratio from SourcePane <textarea>
  useEffect(() => {
    if (inputMode !== 'text' || viewMode !== 'review') return;
    return subscribeScrollSync((event) => {
      if (event.type !== 'ratio' || event.from !== 'left') return;
      const el = scrollContainerRef.current;
      if (!el) return;
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll > 0) {
        el.scrollTop = Math.round(event.ratio * maxScroll);
      }
    });
  }, [inputMode, viewMode]);

  // Close edit popover on Escape or outside click
  useEffect(() => {
    if (!editingSpan) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingSpan(null);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setEditingSpan(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [editingSpan]);

  // Aggregate counts per category
  const categoryCounts = useMemo(() => {
    const map = new Map<EntityCategory, { total: number; enabled: number }>();
    for (const sp of spans) {
      const cur = map.get(sp.category) ?? { total: 0, enabled: 0 };
      cur.total += 1;
      if (sp.enabled) cur.enabled += 1;
      map.set(sp.category, cur);
    }
    return [...map.entries()];
  }, [spans]);

  // Entities grouped by category -> deduplicated by normalizedKey
  const groupedByCategory = useMemo(() => {
    const catMap = new Map<EntityCategory, Map<string, GroupedTerm>>();
    for (const sp of spans) {
      if (selectedCategory !== 'all' && sp.category !== selectedCategory) continue;
      let termMap = catMap.get(sp.category);
      if (!termMap) {
        termMap = new Map();
        catMap.set(sp.category, termMap);
      }
      const existing = termMap.get(sp.normalizedKey);
      if (existing) {
        existing.total += 1;
        if (sp.enabled) existing.enabledCount += 1;
      } else {
        termMap.set(sp.normalizedKey, {
          normalizedKey: sp.normalizedKey,
          original: sp.original,
          placeholder: sp.placeholder,
          category: sp.category,
          total: 1,
          enabledCount: sp.enabled ? 1 : 0,
          representative: sp,
        });
      }
    }
    return [...catMap.entries()].map(([category, termMap]) => ({
      category,
      terms: [...termMap.values()],
    }));
  }, [spans, selectedCategory]);

  const showToast = (message: string, showRestoreLink = true) => {
    setToast({ message, showRestoreLink });
    setTimeout(() => {
      setToast((cur) => (cur?.message === message ? null : cur));
    }, 5000);
  };

  const commitSpansToVault = (targetSpans: RedactionSpan[]) => {
    if (isDemoContent) return;
    const active = targetSpans.filter((s) => s.enabled);
    if (active.length === 0) return;
    const nextCounters: Partial<Record<EntityCategory, number>> = {};
    for (const sp of active) {
      const numMatch = sp.placeholder.match(/(\d+)\]$/);
      if (numMatch) {
        const val = Number(numMatch[1]);
        nextCounters[sp.category] = Math.max(nextCounters[sp.category] ?? 0, val);
      }
    }
    commitEntries(
      active.map((sp) => ({
        original: sp.original,
        normalizedKey: sp.normalizedKey,
        placeholder: sp.placeholder,
        category: sp.category,
      })),
      nextCounters,
    );
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(redactedText);
    commitSpansToVault(spans);
    setCopiedFlag(true);
    setTimeout(() => setCopiedFlag(false), 2500);
    showToast(
      locale === 'zh'
        ? isDemoContent
          ? '已复制示范文本（未写入映射本）'
          : '已复制并更新映射本'
        : isDemoContent
          ? 'Sample copied (vault unchanged)'
          : 'Copied & vault updated',
      true,
    );
  };

  const handleExportDocx = async (scope: 'all' | 'current') => {
    const targets =
      scope === 'current'
        ? activeDocx && isDocumentBatchItemReady(activeDocx)
          ? [activeDocx]
          : []
        : docxBatch.filter((item) => isDocumentBatchItemReady(item));

    if (targets.length === 0) return;

    setIsExporting(true);
    try {
      const result = await createDocxExportBundle(targets, {
        includeGlossary: includeExportGlossary,
        locale,
      });
      triggerBrowserDownload(result.blob, result.filename);

      // Commit all active spans from exported docs into persistent Mapping Vault
      const allExportedSpans = targets.flatMap((d) => d.spans);
      commitSpansToVault(allExportedSpans);

      showToast(
        locale === 'zh'
          ? result.glossaryCount > 0
            ? `已导出 ${result.exportedCount} 份文档与导出词表（${result.glossaryCount} 条），并更新映射本`
            : `已导出 ${result.exportedCount} 份脱敏文档并更新映射本`
          : result.glossaryCount > 0
            ? `Exported ${result.exportedCount} doc(s) + Export Glossary (${result.glossaryCount} terms)`
            : `Exported ${result.exportedCount} redacted doc(s) & updated vault`,
        true,
      );
    } catch (err) {
      console.error('[DocVeil] Export .docx failed:', err);
      showToast(
        locale === 'zh'
          ? '导出失败，请检查文档状态后重试'
          : 'Export failed, please retry',
        false,
      );
    } finally {
      setIsExporting(false);
    }
  };

  const openEditor = (span: RedactionSpan, anchorEl: HTMLElement) => {
    setReviewSelection(null);
    const rect = anchorEl.getBoundingClientRect();
    const margin = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = rect.left;
    if (left + POPOVER_WIDTH + margin > vw) {
      left = Math.max(margin, vw - POPOVER_WIDTH - margin);
    }

    let top = rect.bottom + 6;
    if (top + POPOVER_EST_HEIGHT + margin > vh && rect.top - POPOVER_EST_HEIGHT - 6 > margin) {
      top = rect.top - POPOVER_EST_HEIGHT - 6;
    }

    setPopoverPos({ top, left });
    setEditingSpan(span);
    setCustomDraft(span.placeholder.replace(/^\[|\]$/g, ''));
    setCustomError('');
  };

  const saveCustomPlaceholder = () => {
    if (!editingSpan) return;
    const trimmed = customDraft.trim().replace(/^\[|\]$/g, '');
    if (!trimmed) {
      setCustomError(locale === 'zh' ? '代号不能为空' : 'Placeholder cannot be empty');
      return;
    }
    const formatted = `[${trimmed}]`;

    const vaultConflict = vaultEntries.some(
      (e) => e.placeholder === formatted && e.normalizedKey !== editingSpan.normalizedKey,
    );
    const allCurrentSpans =
      inputMode === 'docx_batch' ? docxBatch.flatMap((d) => d.spans) : spans;
    const docConflict = allCurrentSpans.some(
      (s) => s.placeholder === formatted && s.normalizedKey !== editingSpan.normalizedKey,
    );

    if (vaultConflict || docConflict) {
      setCustomError(
        locale === 'zh' ? '该代号已被其他原文占用' : 'Placeholder already used by another term',
      );
      return;
    }

    setCustomPlaceholder(editingSpan.normalizedKey, formatted);
    setEditingSpan(null);
  };

  const handleReviewMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (viewMode !== 'review' || !activeSourceText || !reviewContentRef.current) return;

    const result = extractReviewSelection(reviewContentRef.current, activeSourceText, {
      requireSameSegment: inputMode === 'docx_batch',
      requireSameInlineGroup: inputMode === 'docx_batch' && activeDocKind === 'md',
      fallbackClientX: e.clientX,
      fallbackClientY: e.clientY,
    });

    if (!result) {
      setReviewSelection(null);
      return;
    }

    if (result.kind === 'cross_segment') {
      setReviewSelection(null);
      showToast(
        locale === 'zh'
          ? '暂不支持跨段落或跨表格单元格划选'
          : 'Cross-paragraph or cross-cell selection is not supported',
        false,
      );
      return;
    }

    if (result.kind === 'cross_syntax') {
      setReviewSelection(null);
      showToast(
        locale === 'zh'
          ? '暂不支持跨 Markdown 格式标记划选，请在连续文本内划选'
          : 'Selection cannot cross Markdown formatting markers; select within a continuous text span',
        false,
      );
      return;
    }

    setEditingSpan(null);
    setReviewSelection({
      text: result.text,
      start: result.start,
      end: result.end,
      anchor: result.anchor,
    });
  };

  const handleConfirmManualMark = (category: EntityCategory, applyAll: boolean) => {
    if (!reviewSelection) return;
    addManualMark({
      text: reviewSelection.text,
      category,
      applyAll,
      start: reviewSelection.start,
      end: reviewSelection.end,
    });
    window.getSelection()?.removeAllRanges();
    setReviewSelection(null);
  };

  const renderAnnotated = () => {
    if (!activeSourceText) {
      return (
        <p className="text-sm text-muted-foreground">
          {locale === 'zh'
            ? '脱敏审核结果将在此实时展示...'
            : 'Redacted preview will appear here...'}
        </p>
      );
    }

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    const sorted = [...spans].sort((a, b) => a.start - b.start);
    const occCounts = new Map<string, number>();

    for (const sp of sorted) {
      if (sp.start < cursor || sp.end > activeSourceText.length) continue;

      if (sp.start > cursor) {
        nodes.push(
          <span
            key={`txt-${cursor}`}
            data-char-start={cursor}
            data-char-end={sp.start}
          >
            {activeSourceText.slice(cursor, sp.start)}
          </span>,
        );
      }

      const occIdx = occCounts.get(sp.normalizedKey) ?? 0;
      occCounts.set(sp.normalizedKey, occIdx + 1);

      nodes.push(
        <RedactionPill
          key={`span-${sp.normalizedKey}-${occIdx}`}
          span={sp}
          locale={locale}
          dimmed={selectedCategory !== 'all' && sp.category !== selectedCategory}
          onToggle={(target) => {
            toggleSpanEnabled(target.id);
            setFocusedSpanId(target.id);
            if (inputMode === 'text') {
              emitScrollSync(
                { type: 'text_range', from: 'right', start: target.start, end: target.end },
                350,
              );
            }
          }}
          onEdit={openEditor}
        />,
      );
      cursor = sp.end;
    }

    if (cursor < activeSourceText.length) {
      nodes.push(
        <span
          key="txt-end"
          data-char-start={cursor}
          data-char-end={activeSourceText.length}
        >
          {activeSourceText.slice(cursor)}
        </span>,
      );
    }
    return <div className="whitespace-pre-wrap text-sm leading-8 text-foreground">{nodes}</div>;
  };

  const renderEntityList = () => {
    if (groupedByCategory.length === 0) {
      return (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {locale === 'zh' ? '当前文档暂无命中的敏感词' : 'No sensitive entities detected yet'}
        </p>
      );
    }

    return (
      <div className="mx-auto max-w-4xl space-y-3">
        {groupedByCategory.map(({ category, terms }) => {
          const catTotal = terms.reduce((acc, item) => acc + item.total, 0);
          const catEnabled = terms.reduce((acc, item) => acc + item.enabledCount, 0);
          const catColor = getCategoryColor(category);

          return (
            <div
              key={category}
              className="overflow-hidden rounded-lg border border-border bg-card"
            >
              <div className="flex items-center justify-between border-b border-border bg-muted/50 px-3.5 py-2 text-[13px]">
                <div className="flex items-center gap-2">
                  <span className={cn('h-2 w-2 shrink-0 rounded-full', catColor.dot)} />
                  <span className="font-semibold text-foreground">
                    {getCategoryLabel(category, locale)}
                  </span>
                  <span className="rounded bg-muted px-2 py-0.5 text-[13px] font-medium text-muted-foreground tabular-nums">
                    {catEnabled}/{catTotal}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setCategoryEnabledForDoc(category, false)}
                  >
                    {locale === 'zh' ? '全部保留' : 'Keep all'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setCategoryEnabledForDoc(category, true)}
                    className="bg-accent text-accent-foreground hover:bg-accent/80"
                  >
                    {locale === 'zh' ? '全部脱敏' : 'Redact all'}
                  </Button>
                </div>
              </div>

              <ul className="divide-y divide-border">
                {terms.map((term) => {
                  const allEnabled = term.enabledCount === term.total;
                  const partial = term.enabledCount > 0 && term.enabledCount < term.total;
                  const checkedState: boolean | 'indeterminate' = allEnabled
                    ? true
                    : partial
                      ? 'indeterminate'
                      : false;
                  return (
                    <li
                      key={term.normalizedKey}
                      onClick={() => {
                        const rep = term.representative;
                        if (inputMode === 'docx_batch') {
                          setViewMode('review');
                          setPendingScrollSpanId(rep.id);
                        } else if (inputMode === 'text') {
                          emitScrollSync(
                            { type: 'text_range', from: 'right', start: rep.start, end: rep.end },
                            350,
                          );
                        }
                      }}
                      className="flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-[13px] transition-colors duration-150 hover:bg-muted/40"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center"
                        >
                          <Checkbox
                            checked={checkedState}
                            onCheckedChange={() => setAllSameTermEnabled(term.normalizedKey, !allEnabled)}
                          />
                        </span>
                        <span
                          className={cn(
                            'shrink-0 font-mono font-medium',
                            allEnabled || partial
                              ? catColor.text
                              : 'text-muted-foreground line-through',
                          )}
                        >
                          {term.placeholder}
                        </span>
                        <span className="text-muted-foreground">→</span>
                        <span
                          className={cn(
                            'truncate',
                            allEnabled || partial
                              ? 'text-foreground'
                              : 'text-muted-foreground line-through',
                          )}
                          title={term.original}
                        >
                          {term.original}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-muted-foreground tabular-nums">
                          ×{term.total}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditor(term.representative, e.currentTarget);
                          }}
                          title={locale === 'zh' ? '编辑代号 / 白名单' : 'Edit / whitelist'}
                          className="text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section className="relative flex min-h-0 flex-col bg-background">
      {/* Top toolbar */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-4">
        <Tabs
          value={viewMode}
          onValueChange={(value) => setViewMode(value as 'review' | 'entities' | 'preview')}
        >
          <TabsList>
            <TabsTrigger value="review">
              {inputMode === 'docx_batch' ? t.docxReviewView : t.reviewView}
            </TabsTrigger>
            <TabsTrigger value="entities" className="tabular-nums">
              {t.entitiesView} ({spans.length})
            </TabsTrigger>
            {inputMode === 'docx_batch' && (
              <TabsTrigger value="preview">{t.layoutPreviewView}</TabsTrigger>
            )}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-3 text-[13px] text-muted-foreground tabular-nums">
          {inputMode === 'docx_batch' && activeDocx && (
            <span className="hidden truncate max-w-[240px] text-foreground/80 sm:inline" title={activeDocx.name}>
              {activeDocx.name}
            </span>
          )}
          <span>
            {locale === 'zh'
              ? `已遮罩 ${activeCount} / ${spans.length} 处`
              : `Masked ${activeCount} / ${spans.length}`}
          </span>
        </div>
      </div>

      {/* Category aggregate filter bar (hidden in read-only layout preview) */}
      {spans.length > 0 && viewMode !== 'preview' && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card/70 px-3 py-2 text-[13px] sm:px-4">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={cn(
              'cursor-pointer rounded-full px-2.5 py-0.5 font-medium tabular-nums transition-colors duration-150',
              selectedCategory === 'all'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-foreground hover:bg-muted/80',
            )}
          >
            {locale === 'zh' ? '全部' : 'All'} {spans.length}
          </button>

          {categoryCounts.map(([cat, stats]) => {
            const catColor = getCategoryColor(cat);
            const isActive = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(isActive ? 'all' : cat)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium tabular-nums transition-colors duration-150',
                  isActive ? catColor.filterActive : catColor.filterInactive,
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    isActive ? 'bg-white' : catColor.dot,
                  )}
                />
                <span>
                  {getCategoryLabel(cat, locale)} {stats.enabled}/{stats.total}
                </span>
              </button>
            );
          })}

          {selectedCategory !== 'all' && (
            <div className="ml-auto flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setCategoryEnabledForDoc(selectedCategory, false)}
              >
                {locale === 'zh' ? '本类全部保留' : 'Keep all'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => setCategoryEnabledForDoc(selectedCategory, true)}
                className="bg-accent text-accent-foreground hover:bg-accent/80"
              >
                {locale === 'zh' ? '本类全部脱敏' : 'Redact all'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Review / Categorized Entity List / On-demand Redacted Layout Preview */}
      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          if (editingSpan) setEditingSpan(null);
          if (reviewSelection) setReviewSelection(null);
          if (inputMode === 'text' && viewMode === 'review' && !isScrollSyncLockedFor('right')) {
            const el = e.currentTarget;
            const maxScroll = el.scrollHeight - el.clientHeight;
            if (maxScroll > 0) {
              emitScrollSync({ type: 'ratio', from: 'right', ratio: el.scrollTop / maxScroll });
            }
          }
        }}
        className={cn(
          'min-h-0 flex-1 overflow-auto',
          viewMode === 'preview' ? 'bg-muted/25 p-3' : 'p-4',
        )}
      >
        {viewMode === 'review' ? (
          <div ref={reviewContentRef} onMouseUp={handleReviewMouseUp}>
            {inputMode === 'docx_batch' && activeDocx ? (
              activeDocKind === 'docx' ? (
                <DocxReviewViewer
                  item={activeDocx}
                  locale={locale}
                  selectedCategory={selectedCategory}
                  onToggleSpan={(sp) => {
                    toggleSpanEnabled(sp.id);
                    setFocusedSpanId(sp.id);
                  }}
                  onEditSpan={openEditor}
                />
              ) : (
                <TextDocumentReviewViewer
                  item={activeDocx}
                  locale={locale}
                  selectedCategory={selectedCategory}
                  onToggleSpan={(sp) => {
                    toggleSpanEnabled(sp.id);
                    setFocusedSpanId(sp.id);
                  }}
                  onEditSpan={openEditor}
                />
              )
            ) : (
              renderAnnotated()
            )}
          </div>
        ) : viewMode === 'preview' && inputMode === 'docx_batch' && activeDocx ? (
          activeDocKind === 'docx' ? (
            <DocxRedactedPreview
              item={activeDocx}
              locale={locale}
              scrollContainerRef={scrollContainerRef}
            />
          ) : (
            <TextDocumentPreview item={activeDocx} locale={locale} />
          )
        ) : (
          renderEntityList()
        )}
      </div>

      {/* Floating manual mark popover for right-pane / single-pane review selection */}
      {reviewSelection && (
        <ManualMarkPopover
          text={reviewSelection.text}
          anchor={reviewSelection.anchor}
          locale={locale}
          onConfirm={handleConfirmManualMark}
          onClose={() => setReviewSelection(null)}
        />
      )}

      {/* Anchored inline edit popover directly below the clicked entity */}
      {editingSpan && popoverPos && (
        <div
          ref={popoverRef}
          style={{ top: popoverPos.top, left: popoverPos.left, width: POPOVER_WIDTH }}
          className="fixed z-40 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-lg"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2 text-[13px]">
            <span className="truncate font-medium text-foreground">
              {locale === 'zh' ? '微调：' : 'Edit: '}
              <span className="font-mono text-primary">{editingSpan.original}</span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setEditingSpan(null)}
              className="h-6 w-6 shrink-0"
              aria-label="Close"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center rounded-md border border-input bg-card px-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/25">
              <span className="font-mono text-[13px] text-muted-foreground">[</span>
              <Input
                type="text"
                autoFocus
                value={customDraft}
                onChange={(e) => {
                  setCustomDraft(e.target.value);
                  setCustomError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveCustomPlaceholder();
                }}
                className="h-8 border-0 bg-transparent px-1 font-mono shadow-none focus-visible:ring-0"
                placeholder={locale === 'zh' ? '自定义代号' : 'Custom tag'}
              />
              <span className="font-mono text-[13px] text-muted-foreground">]</span>
            </div>
            <Button type="button" size="xs" onClick={saveCustomPlaceholder}>
              {locale === 'zh' ? '改代号' : 'Rename'}
            </Button>
          </div>

          {customError && <p className="mt-1.5 text-[13px] text-destructive">{customError}</p>}

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5 text-[13px]">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                setAllSameTermEnabled(editingSpan.normalizedKey, false);
                setEditingSpan(null);
              }}
            >
              {locale === 'zh' ? '同词保留' : 'Keep all'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                setAllSameTermEnabled(editingSpan.normalizedKey, true);
                setEditingSpan(null);
              }}
            >
              {locale === 'zh' ? '同词脱敏' : 'Redact all'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                addToWhitelist(editingSpan.original);
                setEditingSpan(null);
              }}
              className="ml-auto border-warning-border bg-warning-subtle text-warning hover:bg-warning-border/25"
            >
              <ShieldOff className="h-3 w-3" />
              {locale === 'zh' ? '白名单' : 'Whitelist'}
            </Button>
          </div>
        </div>
      )}

      {/* Action success / non-blocking feedback toast */}
      {toast && (
        <div className="absolute right-4 bottom-16 z-20 flex items-center gap-3 rounded-lg bg-foreground px-3.5 py-2.5 text-[13px] text-background shadow-lg">
          <span>{toast.message}</span>
          {toast.showRestoreLink && (
            <button
              type="button"
              onClick={() => setActiveView('restore')}
              className="flex cursor-pointer items-center gap-1 font-medium text-accent underline-offset-4 hover:underline"
            >
              {locale === 'zh' ? '去还原 AI 回复' : 'Restore AI reply'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Footer actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-3 py-2.5 sm:px-4">
        {inputMode === 'docx_batch' ? (
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-foreground select-none">
            <Checkbox
              checked={includeExportGlossary}
              onCheckedChange={(checked) => setIncludeExportGlossary(checked === true)}
            />
            <span>
              {locale === 'zh'
                ? '附带本次导出词表（.json + .csv）'
                : 'Include export glossary (.json + .csv)'}
            </span>
          </label>
        ) : (
          <span className="text-[13px] text-muted-foreground">{t.footerNotice}</span>
        )}

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant={inputMode === 'text' ? 'default' : 'outline'}
            size="sm"
            disabled={!activeSourceText}
            onClick={() => void handleCopy()}
          >
            {copiedFlag ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {t.copyRedacted}
          </Button>

          {inputMode === 'docx_batch' && (
            <>
              {docxBatch.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isExporting || !activeDocx || !isDocumentBatchItemReady(activeDocx)}
                  onClick={() => void handleExportDocx('current')}
                >
                  {locale === 'zh' ? '仅导出当前' : 'Export current'}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                className="tabular-nums"
                disabled={isExporting || readyDocxCount === 0}
                onClick={() => void handleExportDocx('all')}
              >
                {isExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {docxBatch.length > 1
                  ? locale === 'zh'
                    ? `导出全部 ${readyDocxCount} 份文档`
                    : `Export all (${readyDocxCount})`
                  : t.exportRedacted}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
