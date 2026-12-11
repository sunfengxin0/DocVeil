import type { CoreCategory, NerProgressCallback, RawDetection } from '../../types';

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

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveWordOffsets(
  slice: string,
  rawWord: string,
  searchCursor: number,
): { start: number; end: number } | null {
  const cleaned = rawWord.replace(/^[▁]|##/g, '').trim();
  if (!cleaned) return null;

  const exactIdx = slice.indexOf(cleaned, searchCursor);
  if (exactIdx !== -1) {
    return { start: exactIdx, end: exactIdx + cleaned.length };
  }

  // Fallback for Chinese / BERT WordPiece models whose tokenizer inserts spaces
  // between characters/subwords and lowercases ASCII tokens without returning start/end.
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  const fuzzyRe = new RegExp(parts.map(escapeRegexLiteral).join('\\s*'), 'i');
  const match = fuzzyRe.exec(slice.slice(searchCursor));
  if (!match) return null;
  const start = searchCursor + match.index;
  return { start, end: start + match[0].length };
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
        const resolved = resolveWordOffsets(slice, item.word, searchCursor);
        if (!resolved) continue;
        start = resolved.start;
        end = resolved.end;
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
      const original = slice.slice(sp.start, sp.end).trim().replace(/[,;，；。]+$/, '').trim();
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

export interface OnnxProgressInfo {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

/**
 * Throttles Transformers.js `.onnx` download progress events to monotonic MB/percentage updates.
 */
export function createOnnxProgressHandler(
  onProgress?: NerProgressCallback,
): ((info: OnnxProgressInfo) => void) | undefined {
  if (!onProgress) return undefined;
  let lastPct = -1;
  let lastLoadedMB = -1;

  return (info) => {
    if (
      info.status !== 'progress' ||
      typeof info.file !== 'string' ||
      !info.file.endsWith('.onnx') ||
      typeof info.loaded !== 'number' ||
      typeof info.total !== 'number' ||
      info.total <= 0
    ) {
      return;
    }
    const pct = Math.min(
      100,
      Math.max(0, Math.round(info.progress ?? (info.loaded / info.total) * 100)),
    );
    const loadedMB = Number((info.loaded / 1024 / 1024).toFixed(1));
    const totalMB = Number((info.total / 1024 / 1024).toFixed(1));
    if (pct <= lastPct && loadedMB <= lastLoadedMB) return;
    lastPct = Math.max(lastPct, pct);
    lastLoadedMB = Math.max(lastLoadedMB, loadedMB);
    onProgress(lastPct, lastLoadedMB, totalMB);
  };
}
