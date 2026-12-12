import type { CategoryId, NerProgressCallback, RawDetection } from '../../types';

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
    enabledRules: Record<string, boolean>,
    classifySlice: (slice: string) => Promise<TokenClassificationSpan[]>,
    mapLabel: (rawLabel: string) => CategoryId | null,
    postFilter?: (detections: RawDetection[], paragraph: string) => RawDetection[],
    options?: { minScore?: number; windowSize?: number; stride?: number },
  ): Promise<RawDetection[]> {
    if (!text.trim()) return [];
    if (!Object.values(enabledRules).some(Boolean)) {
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
        if (!enabledRules[hit.category]) {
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

const ASCII_ALNUM_RE = /[A-Za-z0-9]/;

function isAsciiWordBoundaryAligned(text: string, start: number, end: number): boolean {
  if (start < 0 || end > text.length || start >= end) return false;
  if (ASCII_ALNUM_RE.test(text[start]) && start > 0 && ASCII_ALNUM_RE.test(text[start - 1])) {
    return false;
  }
  if (ASCII_ALNUM_RE.test(text[end - 1]) && end < text.length && ASCII_ALNUM_RE.test(text[end])) {
    return false;
  }
  return true;
}

function findExactBoundaryMatch(
  paragraph: string,
  winStart: number,
  slice: string,
  cleaned: string,
  searchCursor: number,
): { start: number; end: number } | null {
  let cursor = searchCursor;
  while (cursor < slice.length) {
    const exactIdx = slice.indexOf(cleaned, cursor);
    if (exactIdx === -1) return null;
    const end = exactIdx + cleaned.length;
    if (isAsciiWordBoundaryAligned(paragraph, winStart + exactIdx, winStart + end)) {
      return { start: exactIdx, end };
    }
    cursor = exactIdx + 1;
  }
  return null;
}

function findFuzzyBoundaryMatch(
  paragraph: string,
  winStart: number,
  slice: string,
  cleaned: string,
  searchCursor: number,
): { start: number; end: number } | null {
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  const fuzzyRe = new RegExp(parts.map(escapeRegexLiteral).join('\\s*'), 'ig');
  fuzzyRe.lastIndex = searchCursor;
  let match: RegExpExecArray | null;
  while ((match = fuzzyRe.exec(slice)) !== null) {
    if (match[0].length === 0) {
      fuzzyRe.lastIndex += 1;
      continue;
    }
    const start = match.index;
    const end = start + match[0].length;
    if (isAsciiWordBoundaryAligned(paragraph, winStart + start, winStart + end)) {
      return { start, end };
    }
    fuzzyRe.lastIndex = start + 1;
  }
  return null;
}

function resolveWordOffsets(
  paragraph: string,
  winStart: number,
  slice: string,
  rawWord: string,
  searchCursor: number,
): { start: number; end: number } | null {
  // Reject orphan BERT WordPiece continuation subwords (e.g. "##me" inside "Acme").
  if (rawWord.trimStart().startsWith('##')) return null;

  const cleaned = rawWord.replace(/^[▁]|##/g, '').trim();
  if (!cleaned) return null;

  const hasUppercase = /[A-Z]/.test(cleaned);
  if (hasUppercase) {
    return (
      findExactBoundaryMatch(paragraph, winStart, slice, cleaned, searchCursor) ??
      findFuzzyBoundaryMatch(paragraph, winStart, slice, cleaned, searchCursor)
    );
  }

  // For uncased tokens (e.g. BERT WordPiece lowercasing), prefer the earliest
  // boundary-aligned match so an earlier capitalized word isn't skipped for a later lowercase email.
  const exact = findExactBoundaryMatch(paragraph, winStart, slice, cleaned, searchCursor);
  const fuzzy = findFuzzyBoundaryMatch(paragraph, winStart, slice, cleaned, searchCursor);
  if (exact && (!fuzzy || exact.start <= fuzzy.start)) {
    return exact;
  }
  return fuzzy;
}

async function inferParagraphSlices(
  paragraph: string,
  classifySlice: (slice: string) => Promise<TokenClassificationSpan[]>,
  mapLabel: (rawLabel: string) => CategoryId | null,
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
    const sliceSpans: Array<{ start: number; end: number; category: CategoryId }> = [];

    for (const item of rawOutput) {
      if (item.score < minScore) continue;
      const label = item.entity_group ?? item.entity ?? '';
      const category = mapLabel(label);
      if (!category) continue;

      let start = item.start;
      let end = item.end;

      if (start === undefined || end === undefined) {
        const resolved = resolveWordOffsets(paragraph, winStart, slice, item.word, searchCursor);
        if (!resolved) continue;
        start = resolved.start;
        end = resolved.end;
      } else if (!isAsciiWordBoundaryAligned(paragraph, winStart + start, winStart + end)) {
        continue;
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
      const absEnd = absStart + original.length;
      if (!isAsciiWordBoundaryAligned(paragraph, absStart, absEnd)) continue;
      detections.push({
        start: absStart,
        end: absEnd,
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
