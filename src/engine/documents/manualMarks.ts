import type { RawDetection } from '@/engine/rules';
import type { DocxBatchItem, DocxTextSegment, ManualMark } from '@/types';

interface OccurrenceCandidate {
  seg: DocxTextSegment;
  localIdx: number;
  start: number;
  end: number;
}

function normalizeContext(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function suffixMatchLength(haystack: string, target: string): number {
  let matched = 0;
  const max = Math.min(haystack.length, target.length);
  while (matched < max) {
    if (haystack[haystack.length - 1 - matched] !== target[target.length - 1 - matched]) {
      break;
    }
    matched += 1;
  }
  return matched;
}

function prefixMatchLength(haystack: string, target: string): number {
  let matched = 0;
  const max = Math.min(haystack.length, target.length);
  while (matched < max) {
    if (haystack[matched] !== target[matched]) {
      break;
    }
    matched += 1;
  }
  return matched;
}

function pickBestCandidate(
  candidates: OccurrenceCandidate[],
  mark: ManualMark,
): OccurrenceCandidate {
  const normBefore = mark.contextBefore ? normalizeContext(mark.contextBefore) : '';
  const normAfter = mark.contextAfter ? normalizeContext(mark.contextAfter) : '';

  if (normBefore || normAfter) {
    let bestScore = 0;
    let bestIdx = -1;
    const preferredIdx = mark.occurrenceInBlock ?? 0;

    for (let i = 0; i < candidates.length; i += 1) {
      const c = candidates[i];
      const segBefore = normalizeContext(c.seg.text.slice(0, c.localIdx));
      const segAfter = normalizeContext(c.seg.text.slice(c.localIdx + mark.text.length));
      const score =
        (normBefore ? suffixMatchLength(segBefore, normBefore) : 0) +
        (normAfter ? prefixMatchLength(segAfter, normAfter) : 0);

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      } else if (
        score > 0 &&
        score === bestScore &&
        bestIdx !== -1 &&
        Math.abs(i - preferredIdx) < Math.abs(bestIdx - preferredIdx)
      ) {
        bestIdx = i;
      }
    }

    if (bestScore > 0 && bestIdx !== -1) {
      return candidates[bestIdx];
    }
  }

  if (mark.occurrenceInBlock !== undefined && candidates[mark.occurrenceInBlock]) {
    return candidates[mark.occurrenceInBlock];
  }

  return candidates[0];
}

/**
 * Expands user-created manual marks into RawDetection spans for both plain-text
 * and .docx batch modes, disambiguating single-occurrence marks by blockIndex,
 * sectionHint, surrounding context, and occurrence index.
 */
export function expandManualMarks(
  text: string,
  manualMarks: ManualMark[],
  item?: DocxBatchItem,
): RawDetection[] {
  const detections: RawDetection[] = [];

  for (let markIdx = 0; markIdx < manualMarks.length; markIdx += 1) {
    const mark = manualMarks[markIdx];
    if (!mark.text) continue;

    if (mark.applyAll) {
      let idx = text.indexOf(mark.text);
      while (idx !== -1) {
        detections.push({
          start: idx,
          end: idx + mark.text.length,
          original: mark.text,
          category: mark.category,
          source: 'manual',
          manualOrder: markIdx,
        });
        idx = text.indexOf(mark.text, idx + mark.text.length);
      }
      continue;
    }

    if (
      mark.start !== undefined &&
      mark.end !== undefined &&
      text.slice(mark.start, mark.end) === mark.text
    ) {
      detections.push({
        start: mark.start,
        end: mark.end,
        original: mark.text,
        category: mark.category,
        source: 'manual',
        manualOrder: markIdx,
      });
      continue;
    }

    if (item?.parsed) {
      const segments = item.parsed.segments;
      let candidateSegs: DocxTextSegment[];

      if (mark.blockIndex !== undefined) {
        candidateSegs = segments.filter((s) => s.blockIndex === mark.blockIndex);
      } else if (mark.sectionHint) {
        const hinted = segments.filter((s) => s.section === mark.sectionHint);
        candidateSegs = hinted.length > 0 ? hinted : segments;
      } else {
        candidateSegs = segments;
      }

      const candidates: OccurrenceCandidate[] = [];
      for (const seg of candidateSegs) {
        let localIdx = seg.text.indexOf(mark.text);
        while (localIdx !== -1) {
          candidates.push({
            seg,
            localIdx,
            start: seg.start + localIdx,
            end: seg.start + localIdx + mark.text.length,
          });
          localIdx = seg.text.indexOf(mark.text, localIdx + mark.text.length);
        }
      }

      if (candidates.length > 0) {
        const chosen = pickBestCandidate(candidates, mark);
        detections.push({
          start: chosen.start,
          end: chosen.end,
          original: mark.text,
          category: mark.category,
          source: 'manual',
          manualOrder: markIdx,
        });
      }
    }
  }

  return detections;
}
