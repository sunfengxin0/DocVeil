import type { CoreCategory, RawDetection } from '../../types';

export interface TokenClassificationSpan {
  entity?: string;
  entity_group?: string;
  score: number;
  word: string;
  start?: number;
  end?: number;
}

const DEFAULT_MAX_PARAGRAPH_CACHE_SIZE = 500;

/**
 * Reusable paragraph-cached sliding-window NER runner (pure JS, zero runtime deps).
 * Shared by regional NerProvider implementations while leaving model loading & label mapping
 * completely independent inside each pack.
 */
export class SlidingWindowNerRunner {
  private paragraphCache = new Map<string, RawDetection[]>();
  private readonly maxCacheSize: number;

  constructor(maxCacheSize = DEFAULT_MAX_PARAGRAPH_CACHE_SIZE) {
    this.maxCacheSize = maxCacheSize;
  }

  clearCache(): void {
    this.paragraphCache.clear();
  }

  async detectWithClassifier(
    text: string,
    enabledSemantic: { person: boolean; organization: boolean; address: boolean },
    classifySlice: (slice: string) => Promise<TokenClassificationSpan[]>,
    mapLabel: (rawLabel: string) => CoreCategory | null,
    postFilter?: (detections: RawDetection[], paragraph: string) => RawDetection[],
    options?: { minScore?: number; windowSize?: number; stride?: number },
  ): Promise<RawDetection[]> {
    if (!text.trim()) return [];
    if (!enabledSemantic.person && !enabledSemantic.organization && !enabledSemantic.address) {
      return [];
    }

    const minScore = options?.minScore ?? 0.45;
    const windowSize = options?.windowSize ?? 400;
    const stride = options?.stride ?? 50;

    const results: RawDetection[] = [];
    const paraRegex = /[^\n]+/g;
    let match: RegExpExecArray | null;

    while ((match = paraRegex.exec(text)) !== null) {
      const para = match[0];
      const baseOffset = match.index;
      if (!para.trim()) continue;

      let paraHits = this.paragraphCache.get(para);
      if (!paraHits) {
        const rawHits = await inferParagraphSlices(
          para,
          classifySlice,
          mapLabel,
          minScore,
          windowSize,
          stride,
        );
        paraHits = postFilter ? postFilter(rawHits, para) : rawHits;
        if (this.paragraphCache.size >= this.maxCacheSize) {
          const oldestKey = this.paragraphCache.keys().next().value;
          if (oldestKey !== undefined) this.paragraphCache.delete(oldestKey);
        }
        this.paragraphCache.set(para, paraHits);
      }

      for (const hit of paraHits) {
        if (
          (hit.category === 'person' && !enabledSemantic.person) ||
          (hit.category === 'organization' && !enabledSemantic.organization) ||
          (hit.category === 'address' && !enabledSemantic.address)
        ) {
          continue;
        }
        results.push({
          ...hit,
          start: baseOffset + hit.start,
          end: baseOffset + hit.end,
        });
      }
    }

    return results;
  }
}

async function inferParagraphSlices(
  paragraph: string,
  classifySlice: (slice: string) => Promise<TokenClassificationSpan[]>,
  mapLabel: (rawLabel: string) => CoreCategory | null,
  minScore: number,
  windowSize: number,
  stride: number,
): Promise<RawDetection[]> {
  const detections: RawDetection[] = [];

  for (let winStart = 0; winStart < paragraph.length; ) {
    const winEnd = Math.min(winStart + windowSize, paragraph.length);
    const slice = paragraph.slice(winStart, winEnd);
    const rawOutput = await classifySlice(slice);

    let searchCursor = 0;
    const sliceSpans: Array<{ start: number; end: number; category: CoreCategory }> = [];

    for (const item of rawOutput) {
      if (item.score < minScore) continue;
      const label = item.entity_group ?? item.entity ?? '';
      const category = mapLabel(label);
      if (!category) continue;

      let start = item.start;
      let end = item.end;

      if (start === undefined || end === undefined) {
        const cleanedWord = item.word.replace(/^▁|^##/, '').trim();
        if (!cleanedWord) continue;
        const foundIdx = slice.indexOf(cleanedWord, searchCursor);
        if (foundIdx === -1) continue;
        start = foundIdx;
        end = foundIdx + cleanedWord.length;
      }

      searchCursor = Math.max(searchCursor, end);

      const prev = sliceSpans[sliceSpans.length - 1];
      if (prev && prev.category === category && start <= prev.end + 1) {
        const gap = slice.slice(prev.end, start);
        if (gap === '' || gap === ' ') {
          prev.end = Math.max(prev.end, end);
          continue;
        }
      }

      sliceSpans.push({ start, end, category });
    }

    for (const sp of sliceSpans) {
      const original = slice.slice(sp.start, sp.end).trim();
      if (original.length < 2) continue;
      const trimLeft = slice.slice(sp.start, sp.end).indexOf(original);
      const absStart = winStart + sp.start + Math.max(0, trimLeft);
      detections.push({
        start: absStart,
        end: absStart + original.length,
        original,
        category: sp.category,
        source: 'ner',
      });
    }

    if (winEnd >= paragraph.length) break;
    winStart = Math.max(winStart + 1, winEnd - stride);
  }

  return detections;
}
