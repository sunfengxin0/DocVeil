import { useEffect, useRef } from 'react';
import { SourcePane } from '@/components/workbench/SourcePane';
import { ReviewPane } from '@/components/workbench/ReviewPane';
import { useAppStore } from '@/store/useAppStore';
import { useRulesStore } from '@/store/useRulesStore';
import { useMappingStore } from '@/store/useMappingStore';
import { runRuleEngine, type RawDetection } from '@/engine/rules';
import { areSpansEqual, projectSpansAcrossEdit, resolveConflicts, toRedactionSpans } from '@/engine/merger';
import { getEngineWorker } from '@/workers/workerClient';
import type { EntityCategory, RedactionSpan } from '@/types';

export function WorkbenchPage() {
  const {
    sourceText,
    locale,
    manualMarks,
    disabledOccurrences,
    customPlaceholders,
    nerRevision,
    setSpans,
  } = useAppStore();
  const { enabledRules, whitelistRaw, customTermsRaw } = useRulesStore();
  const allocateDraftPlaceholder = useMappingStore((s) => s.allocateDraftPlaceholder);

  const prevNerRef = useRef<{ text: string; hits: RawDetection[] }>({ text: '', hits: [] });
  const lastWorkerInputsRef = useRef<{
    sourceText: string;
    enabledRules: typeof enabledRules;
    whitelistRaw: string;
    customTermsRaw: string;
    nerRevision: number;
  } | null>(null);

  useEffect(() => {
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

    // Expand manual marks into RawDetections with highest priority
    const manualDetections: RawDetection[] = [];
    for (const mark of manualMarks) {
      if (!mark.text) continue;
      if (mark.applyAll) {
        let idx = sourceText.indexOf(mark.text);
        while (idx !== -1) {
          manualDetections.push({
            start: idx,
            end: idx + mark.text.length,
            original: mark.text,
            category: mark.category,
            source: 'manual',
          });
          idx = sourceText.indexOf(mark.text, idx + mark.text.length);
        }
      } else if (
        mark.start !== undefined &&
        mark.end !== undefined &&
        sourceText.slice(mark.start, mark.end) === mark.text
      ) {
        manualDetections.push({
          start: mark.start,
          end: mark.end,
          original: mark.text,
          category: mark.category,
          source: 'manual',
        });
      }
    }

    const applyAndSet = (detections: RawDetection[]) => {
      if (cancelled) return;
      const resolved = resolveConflicts([...detections, ...manualDetections], new Set(whitelist));
      const draftMap = new Map<string, string>();
      const draftCounters: Partial<Record<EntityCategory, number>> = {};

      const baseSpans = toRedactionSpans(resolved, (normalizedKey, category) => {
        if (customPlaceholders[normalizedKey]) {
          return customPlaceholders[normalizedKey];
        }
        return allocateDraftPlaceholder(normalizedKey, category, locale, draftMap, draftCounters);
      });

      // Re-apply preserved per-occurrence keep/redact overrides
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

    // 1. Instant synchronous rule pass (<10ms), preserving projected NER hits
    const fastHits = runRuleEngine(sourceText, {
      enabledRules,
      whitelist,
      customTerms,
    });
    applyAndSet([...fastHits, ...filteredProjectedNer]);

    // 2. Debounced async Web Worker pass (includes local multilingual ONNX NER when ready)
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
            console.error('[DocVeil] Worker NER pass failed:', err);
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
    sourceText,
    locale,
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

  return (
    <div className="grid h-full grid-cols-1 lg:grid-cols-2">
      <SourcePane />
      <ReviewPane />
    </div>
  );
}
