import { useEffect, useRef, useState } from 'react';
import { SourcePane } from '../components/workbench/SourcePane';
import { DocxBatchSidebar } from '../components/workbench/DocxBatchSidebar';
import { ReviewPane } from '../components/workbench/ReviewPane';
import { SpreadsheetWorkbench } from '../components/workbench/SpreadsheetWorkbench';
import { useAppStore } from '../store/useAppStore';
import { useRulesStore } from '../store/useRulesStore';
import { useMappingStore } from '../store/useMappingStore';
import { runRuleEngine, type RawDetection } from '../../engine/rules';
import {
  areSpansEqual,
  projectSpansAcrossEdit,
  resolveConflicts,
  toRedactionSpans,
} from '../../engine/merger';
import { mapSpansToSegments, parseDocx } from '../../engine/documents/docxProcessor';
import {
  getBatchItemSourceText,
  isDocumentBatchItemReady,
  parseTextDocument,
  resolveItemKind,
} from '../../engine/documents/textDocumentProcessor';
import { expandManualMarks } from '../../engine/documents/manualMarks';
import { getEngineWorker } from '../worker/workerClient';
import { formatMessage, useEdition, useMessages } from '../edition/context';
import { cn } from '../lib/utils';
import type { CategoryId, RedactionSpan } from '../../types';

export function WorkbenchPage() {
  const { rulePack } = useEdition();
  const t = useMessages();
  const {
    inputMode,
    sourceText,
    manualMarks,
    disabledOccurrences,
    customPlaceholders,
    nerRevision,
    docxBatch,
    setSpans,
    updateDocxItem,
  } = useAppStore();
  const { enabledRules, whitelistRaw, customTermsRaw } = useRulesStore();
  const allocateDraftPlaceholder = useMappingStore((s) => s.allocateDraftPlaceholder);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const prevNerRef = useRef<{ text: string; hits: RawDetection[] }>({ text: '', hits: [] });
  const lastWorkerInputsRef = useRef<{
    sourceText: string;
    enabledRules: typeof enabledRules;
    whitelistRaw: string;
    customTermsRaw: string;
    nerRevision: number;
  } | null>(null);

  // Per-docx NER cache keyed by item.id
  const docxNerCacheRef = useRef<
    Map<
      string,
      {
        hits: RawDetection[];
        nerRevision: number;
        enabledRules: typeof enabledRules;
        whitelistRaw: string;
        customTermsRaw: string;
      }
    >
  >(new Map());
  const parsingIdsRef = useRef<Set<string>>(new Set());

  // 1. Parse newly added documents (.docx / .md / .txt) in the batch
  useEffect(() => {
    if (inputMode !== 'docx_batch') return;

    const pending = docxBatch.filter(
      (item) => item.status === 'parsing' && !parsingIdsRef.current.has(item.id),
    );
    if (pending.length === 0) return;

    for (const item of pending) {
      parsingIdsRef.current.add(item.id);
      void (async () => {
        const kind = resolveItemKind(item);
        try {
          if (kind === 'docx') {
            const parsed = await parseDocx(item.buffer.slice(0));
            updateDocxItem(item.id, { parsed, textParsed: null, status: 'detecting' });
          } else {
            const textParsed = parseTextDocument(item.buffer.slice(0), kind);
            updateDocxItem(item.id, { parsed: null, textParsed, status: 'detecting' });
          }
        } catch (err) {
          console.error(`[Redactor] Failed to parse .${kind}:`, item.name, err);
          updateDocxItem(item.id, {
            status: 'error',
            errorMessage: formatMessage(t.docParseInvalidFailed, { kind }),
          });
        } finally {
          parsingIdsRef.current.delete(item.id);
        }
      })();
    }
  }, [inputMode, docxBatch, t.docParseInvalidFailed, updateDocxItem]);

  // 2. Unified document batch detection + shared placeholder allocation
  const batchSignature = docxBatch
    .map(
      (item) =>
        `${item.id}:${item.status}:${getBatchItemSourceText(item).length}:${item.manualMarks.length}:${Object.keys(item.disabledOccurrences).length}`,
    )
    .join('|');

  useEffect(() => {
    if (inputMode !== 'docx_batch') return;

    const currentBatch = useAppStore.getState().docxBatch;
    const activeIds = new Set(currentBatch.map((i) => i.id));
    for (const cachedId of docxNerCacheRef.current.keys()) {
      if (!activeIds.has(cachedId)) docxNerCacheRef.current.delete(cachedId);
    }

    const parsedItems = currentBatch.filter((i) => isDocumentBatchItemReady(i));
    if (parsedItems.length === 0) return;

    let cancelled = false;

    const whitelist = whitelistRaw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    const customTerms = customTermsRaw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    const whitelistSet = new Set(whitelist);

    const recomputeAllDocxSpans = () => {
      if (cancelled) return;
      const latestBatch = useAppStore.getState().docxBatch;
      const draftMap = new Map<string, string>();
      const draftCounters: Partial<Record<CategoryId, number>> = {};

      for (const item of latestBatch) {
        if (!isDocumentBatchItemReady(item)) continue;
        const text = getBatchItemSourceText(item);

        const fastHits = runRuleEngine(
          text,
          {
            enabledRules,
            whitelist,
            customTerms,
          },
          rulePack,
        );
        const cachedNer = docxNerCacheRef.current.get(item.id)?.hits ?? [];
        const filteredNer = cachedNer.filter(
          (h) =>
            (h.category === 'person' && enabledRules.person) ||
            (h.category === 'organization' && enabledRules.organization) ||
            (h.category === 'address' && enabledRules.address),
        );
        const manualHits = expandManualMarks(text, item.manualMarks, item);

        const resolved = resolveConflicts(
          [...fastHits, ...filteredNer, ...manualHits],
          whitelistSet,
        );

        const baseSpans = toRedactionSpans(
          resolved,
          (normalizedKey, category) => {
            if (customPlaceholders[normalizedKey]) {
              return customPlaceholders[normalizedKey];
            }
            return allocateDraftPlaceholder(normalizedKey, category, draftMap, draftCounters);
          },
          rulePack,
        );

        // Attach blockIndex & segmentId location metadata (for .docx) and re-apply disabled overrides
        const spanToSeg = item.parsed ? mapSpansToSegments(item.parsed.segments, baseSpans) : null;
        const occCounts = new Map<string, number>();

        const finalSpans: RedactionSpan[] = baseSpans.map((sp) => {
          const seg = spanToSeg?.get(sp.id);
          const idx = occCounts.get(sp.original) ?? 0;
          occCounts.set(sp.original, idx + 1);
          const occKey = `${sp.original}::${idx}`;
          return {
            ...sp,
            enabled: !item.disabledOccurrences[occKey],
            location: seg
              ? { blockIndex: seg.blockIndex, segmentId: seg.id }
              : undefined,
          };
        });

        const needsStatusUpdate = item.status === 'detecting';
        if (!areSpansEqual(item.spans, finalSpans) || needsStatusUpdate) {
          updateDocxItem(item.id, {
            spans: finalSpans,
            status: 'ready',
          });
        }
      }
    };

    // Fast synchronous pass across all docs in the batch
    recomputeAllDocxSpans();

    // Background async NER pass for any doc whose NER cache is stale
    const anySemanticEnabled =
      enabledRules.person || enabledRules.organization || enabledRules.address;
    if (anySemanticEnabled) {
      void (async () => {
        try {
          const worker = getEngineWorker();
          const ready = await worker.isNerReady();
          if (cancelled || !ready) return;

          for (const item of parsedItems) {
            if (cancelled || !isDocumentBatchItemReady(item)) return;
            const cached = docxNerCacheRef.current.get(item.id);
            const stale =
              !cached ||
              cached.nerRevision !== nerRevision ||
              cached.enabledRules !== enabledRules ||
              cached.whitelistRaw !== whitelistRaw ||
              cached.customTermsRaw !== customTermsRaw;

            if (!stale) continue;

            const combined = await worker.analyzeText(
              getBatchItemSourceText(item),
              { enabledRules, whitelist, customTerms },
              true,
            );
            if (cancelled) return;

            docxNerCacheRef.current.set(item.id, {
              hits: combined.filter((d) => d.source === 'ner'),
              nerRevision,
              enabledRules,
              whitelistRaw,
              customTermsRaw,
            });
            recomputeAllDocxSpans();
          }
        } catch (err) {
          console.error('[Redactor] Batch NER pass failed:', err);
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [
    inputMode,
    batchSignature,
    rulePack,
    enabledRules,
    whitelistRaw,
    customTermsRaw,
    customPlaceholders,
    nerRevision,
    allocateDraftPlaceholder,
    updateDocxItem,
  ]);

  // 3. Single text / non-docx file detection pipeline
  useEffect(() => {
    if (inputMode === 'docx_batch' || inputMode === 'spreadsheet_batch') return;

    if (!sourceText.trim()) {
      prevNerRef.current = { text: '', hits: [] };
      lastWorkerInputsRef.current = null;
      if (useAppStore.getState().spans.length > 0) {
        setSpans([]);
      }
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const whitelist = whitelistRaw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    const customTerms = customTermsRaw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    const manualDetections = expandManualMarks(sourceText, manualMarks);

    const applyAndSet = (detections: RawDetection[]) => {
      if (cancelled) return;
      const resolved = resolveConflicts([...detections, ...manualDetections], new Set(whitelist));
      const draftMap = new Map<string, string>();
      const draftCounters: Partial<Record<CategoryId, number>> = {};

      const baseSpans = toRedactionSpans(
        resolved,
        (normalizedKey, category) => {
          if (customPlaceholders[normalizedKey]) {
            return customPlaceholders[normalizedKey];
          }
          return allocateDraftPlaceholder(normalizedKey, category, draftMap, draftCounters);
        },
        rulePack,
      );

      const occCounts = new Map<string, number>();
      const finalSpans: RedactionSpan[] = baseSpans.map((sp) => {
        const idx = occCounts.get(sp.original) ?? 0;
        occCounts.set(sp.original, idx + 1);
        const occKey = `${sp.original}::${idx}`;
        return disabledOccurrences[occKey] ? { ...sp, enabled: false } : sp;
      });

      if (!areSpansEqual(useAppStore.getState().spans, finalSpans)) {
        setSpans(finalSpans);
      }
    };

    const projectedNer = projectSpansAcrossEdit(
      prevNerRef.current.hits,
      prevNerRef.current.text,
      sourceText,
    );
    prevNerRef.current = { text: sourceText, hits: projectedNer };

    const filteredProjectedNer = projectedNer.filter(
      (h) =>
        (h.category === 'person' && enabledRules.person) ||
        (h.category === 'organization' && enabledRules.organization) ||
        (h.category === 'address' && enabledRules.address),
    );

    const fastHits = runRuleEngine(
      sourceText,
      {
        enabledRules,
        whitelist,
        customTerms,
      },
      rulePack,
    );
    applyAndSet([...fastHits, ...filteredProjectedNer]);

    const anySemanticEnabled =
      enabledRules.person || enabledRules.organization || enabledRules.address;
    const prevInputs = lastWorkerInputsRef.current;
    const workerInputsChanged =
      !prevInputs ||
      prevInputs.sourceText !== sourceText ||
      prevInputs.enabledRules !== enabledRules ||
      prevInputs.whitelistRaw !== whitelistRaw ||
      prevInputs.customTermsRaw !== customTermsRaw ||
      prevInputs.nerRevision !== nerRevision;

    if (anySemanticEnabled && workerInputsChanged) {
      const textChanged = prevInputs?.sourceText !== sourceText;
      const delay = textChanged ? 250 : 0;

      timerId = setTimeout(() => {
        const runWorkerPass = async () => {
          try {
            if (cancelled) return;
            const worker = getEngineWorker();
            const ready = await worker.isNerReady();
            if (cancelled || !ready) return;
            const combined = await worker.analyzeText(
              sourceText,
              { enabledRules, whitelist, customTerms },
              true,
            );
            if (cancelled) return;
            prevNerRef.current = {
              text: sourceText,
              hits: combined.filter((d) => d.source === 'ner'),
            };
            lastWorkerInputsRef.current = {
              sourceText,
              enabledRules,
              whitelistRaw,
              customTermsRaw,
              nerRevision,
            };
            applyAndSet(combined);
          } catch (err) {
            console.error('[Redactor] Worker NER pass failed:', err);
          }
        };
        void runWorkerPass();
      }, delay);
    }

    return () => {
      cancelled = true;
      if (timerId !== undefined) clearTimeout(timerId);
    };
  }, [
    inputMode,
    sourceText,
    rulePack,
    enabledRules,
    whitelistRaw,
    customTermsRaw,
    manualMarks,
    disabledOccurrences,
    customPlaceholders,
    nerRevision,
    allocateDraftPlaceholder,
    setSpans,
  ]);

  if (inputMode === 'spreadsheet_batch') {
    return <SpreadsheetWorkbench />;
  }

  if (inputMode === 'docx_batch') {
    return (
      <div
        className={cn(
          'grid h-full min-h-0 grid-cols-1 lg:grid-rows-1',
          sidebarCollapsed
            ? 'grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[44px_minmax(0,1fr)]'
            : 'grid-rows-[minmax(160px,38%)_minmax(0,1fr)] lg:grid-cols-[268px_minmax(0,1fr)]',
        )}
      >
        <DocxBatchSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />
        <ReviewPane />
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-2 lg:grid-rows-1">
      <SourcePane />
      <ReviewPane />
    </div>
  );
}
