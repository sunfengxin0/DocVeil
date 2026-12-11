import type { CategoryId, DetectionSource, RedactionSpan, RulePack } from '../types';
import { normalizeEntityKey, type RawDetection } from './rules';

const SOURCE_PRIORITY: Record<DetectionSource, number> = {
  manual: 5,
  custom_dict: 4,
  strong_rule: 3,
  rule: 2,
  ner: 1,
};

/**
 * Resolves overlapping spans by source priority -> longer interval,
 * and drops whitelisted matches (except manual marks).
 */
export function resolveConflicts(
  detections: RawDetection[],
  whitelist: Set<string>,
): RawDetection[] {
  const filtered = detections.filter(
    (d) => d.source === 'manual' || !whitelist.has(d.original.trim()),
  );

  const sorted = [...filtered].sort((a, b) => {
    const prioDiff = SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source];
    if (prioDiff !== 0) return prioDiff;
    if (a.source === 'manual' && b.source === 'manual') {
      const orderDiff = (b.manualOrder ?? 0) - (a.manualOrder ?? 0);
      if (orderDiff !== 0) return orderDiff;
    }
    const lenDiff = b.end - b.start - (a.end - a.start);
    if (lenDiff !== 0) return lenDiff;
    return a.start - b.start;
  });

  const accepted: RawDetection[] = [];
  for (const cand of sorted) {
    const overlaps = accepted.some((item) => cand.start < item.end && cand.end > item.start);
    if (!overlaps) {
      accepted.push(cand);
    }
  }

  return accepted.sort((a, b) => a.start - b.start);
}

export function buildRedactedText(sourceText: string, spans: RedactionSpan[]): string {
  const active = spans.filter((s) => s.enabled).sort((a, b) => a.start - b.start);
  let cursor = 0;
  let output = '';
  for (const span of active) {
    if (span.start < cursor) continue;
    output += sourceText.slice(cursor, span.start) + span.placeholder;
    cursor = span.end;
  }
  return output + sourceText.slice(cursor);
}

export function toRedactionSpans(
  resolved: RawDetection[],
  assignPlaceholder: (normalizedKey: string, category: CategoryId) => string,
  rulePack?: RulePack | null,
): RedactionSpan[] {
  return resolved.map((item, idx) => {
    const normalizedKey = normalizeEntityKey(item.original, item.category, rulePack);
    return {
      id: `${item.start}-${item.end}-${idx}`,
      start: item.start,
      end: item.end,
      original: item.original,
      normalizedKey,
      category: item.category,
      source: item.source,
      placeholder: assignPlaceholder(normalizedKey, item.category),
      enabled: true,
    };
  });
}

function computeEditDelta(prevText: string, nextText: string) {
  const minLen = Math.min(prevText.length, nextText.length);
  let prefixLen = 0;
  while (prefixLen < minLen && prevText[prefixLen] === nextText[prefixLen]) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  const maxSuffix = minLen - prefixLen;
  while (
    suffixLen < maxSuffix &&
    prevText[prevText.length - 1 - suffixLen] === nextText[nextText.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  return {
    prefixLen,
    prevSuffixStart: prevText.length - suffixLen,
    delta: nextText.length - prevText.length,
  };
}

/**
 * Projects previously detected spans across a single text edit so untouched entities
 * remain visible at their shifted offsets without flickering while async NER re-runs.
 */
export function projectSpansAcrossEdit<
  T extends { start: number; end: number; original: string },
>(items: T[], prevText: string, nextText: string): T[] {
  if (items.length === 0 || !nextText) return [];
  if (prevText === nextText) return items;

  const { prefixLen, prevSuffixStart, delta } = computeEditDelta(prevText, nextText);
  const projected: T[] = [];

  for (const item of items) {
    let nextStart: number;
    let nextEnd: number;

    if (item.end <= prefixLen) {
      nextStart = item.start;
      nextEnd = item.end;
    } else if (item.start >= prevSuffixStart) {
      nextStart = item.start + delta;
      nextEnd = item.end + delta;
    } else {
      continue;
    }

    if (
      nextStart >= 0 &&
      nextEnd <= nextText.length &&
      nextText.slice(nextStart, nextEnd) === item.original
    ) {
      projected.push({ ...item, start: nextStart, end: nextEnd });
    }
  }

  return projected;
}

export function areSpansEqual(a: RedactionSpan[], b: RedactionSpan[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const sa = a[i];
    const sb = b[i];
    if (
      sa.id !== sb.id ||
      sa.start !== sb.start ||
      sa.end !== sb.end ||
      sa.original !== sb.original ||
      sa.normalizedKey !== sb.normalizedKey ||
      sa.category !== sb.category ||
      sa.source !== sb.source ||
      sa.placeholder !== sb.placeholder ||
      sa.enabled !== sb.enabled
    ) {
      return false;
    }
  }
  return true;
}
