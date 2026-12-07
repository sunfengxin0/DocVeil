import { env, pipeline } from '@huggingface/transformers';
import type { EntityCategory } from '@/types';
import type { RawDetection } from '@/engine/rules';

export const DEFAULT_MODEL_ID = 'CheezOne/pii-detector-chinese-japanese-korean-english-small';

export interface NerProgressCallback {
  (progress: number, loadedMB: number, totalMB: number): void;
}

interface TokenClassificationItem {
  entity?: string;
  entity_group?: string;
  score: number;
  word: string;
  start?: number;
  end?: number;
  index?: number;
}

const MAX_PARAGRAPH_CACHE_SIZE = 500;

function mapNerLabelToCategory(rawLabel: string): EntityCategory | null {
  const clean = rawLabel.replace(/^[BI]-/i, '').toUpperCase();
  if (
    clean.includes('PERSON') ||
    clean === 'PER' ||
    clean === 'NAME' ||
    clean === 'SURNAME' ||
    clean === 'GIVENNAME' ||
    clean === 'GIVEN_NAME' ||
    clean === 'LASTNAME' ||
    clean === 'FIRSTNAME'
  ) {
    return 'person';
  }
  if (
    clean.includes('ORG') ||
    clean.includes('COMPANY') ||
    clean.includes('INSTITUTION')
  ) {
    return 'organization';
  }
  if (
    clean.includes('ADDRESS') ||
    clean.includes('STREET') ||
    clean.includes('BUILDING') ||
    clean === 'LOC'
  ) {
    return 'address';
  }
  return null;
}

/**
 * Local multilingual NER engine powered by @huggingface/transformers (Transformers.js v4)
 * running ONNX Runtime Web (WASM) with exact native BPE/SentencePiece tokenization.
 */
export class LocalNerClient {
  private classifier: ((text: string, options?: Record<string, unknown>) => Promise<unknown>) | null =
    null;
  private paragraphCache = new Map<string, RawDetection[]>();
  private loadingPromise: Promise<void> | null = null;

  isReady(): boolean {
    return this.classifier !== null;
  }

  async init(modelSource?: string, onProgress?: NerProgressCallback): Promise<void> {
    if (this.isReady()) return;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = this.loadInternal(modelSource?.trim() || '', onProgress).finally(() => {
      this.loadingPromise = null;
    });
    return this.loadingPromise;
  }

  private async loadInternal(modelSource: string, onProgress?: NerProgressCallback): Promise<void> {
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    let modelId = DEFAULT_MODEL_ID;

    if (modelSource) {
      if (modelSource.startsWith('/')) {
        // Local public/ folder mode, e.g. /models/ner-v1
        env.allowLocalModels = true;
        env.allowRemoteModels = false;
        env.localModelPath = modelSource.replace(/\/+$/, '') + '/';
        modelId = '';
      } else if (modelSource.includes('hf-mirror.com')) {
        env.remoteHost = 'https://hf-mirror.com/';
      } else if (modelSource.startsWith('http') && !modelSource.includes('huggingface.co')) {
        // Custom Cloudflare R2 host serving /{modelId}/resolve/main/...
        env.remoteHost = modelSource.replace(/\/+$/, '') + '/';
      }
    }

    let lastPct = -1;
    let lastLoadedMB = -1;

    const pipe = await pipeline('token-classification', modelId, {
      dtype: 'q8',
      progress_callback: (info: {
        status?: string;
        file?: string;
        progress?: number;
        loaded?: number;
        total?: number;
      }) => {
        if (!onProgress) return;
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
        const pct = Math.min(100, Math.max(0, Math.round(info.progress ?? (info.loaded / info.total) * 100)));
        const loadedMB = Number((info.loaded / 1024 / 1024).toFixed(1));
        const totalMB = Number((info.total / 1024 / 1024).toFixed(1));
        if (pct <= lastPct && loadedMB <= lastLoadedMB) return;
        lastPct = Math.max(lastPct, pct);
        lastLoadedMB = Math.max(lastLoadedMB, loadedMB);
        onProgress(lastPct, lastLoadedMB, totalMB);
      },
    });

    this.classifier = pipe as unknown as (
      text: string,
      options?: Record<string, unknown>,
    ) => Promise<unknown>;
  }

  async detect(
    text: string,
    enabledSemantic: { person: boolean; organization: boolean; address: boolean },
  ): Promise<RawDetection[]> {
    if (!this.classifier || !text.trim()) return [];
    if (!enabledSemantic.person && !enabledSemantic.organization && !enabledSemantic.address) {
      return [];
    }

    const results: RawDetection[] = [];
    const paraRegex = /[^\n]+/g;
    let match: RegExpExecArray | null;

    while ((match = paraRegex.exec(text)) !== null) {
      const para = match[0];
      const baseOffset = match.index;
      if (!para.trim()) continue;

      let paraHits = this.paragraphCache.get(para);
      if (!paraHits) {
        paraHits = await this.inferParagraph(para);
        if (this.paragraphCache.size >= MAX_PARAGRAPH_CACHE_SIZE) {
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

  private async inferParagraph(paragraph: string): Promise<RawDetection[]> {
    if (!this.classifier) return [];

    // Split ultra-long paragraphs into <=400-char windows to stay safely under 512 tokens
    const windowSize = 400;
    const stride = 50;
    const detections: RawDetection[] = [];

    for (let winStart = 0; winStart < paragraph.length; ) {
      const winEnd = Math.min(winStart + windowSize, paragraph.length);
      const slice = paragraph.slice(winStart, winEnd);

      const rawOutput = (await this.classifier(slice, {
        ignore_labels: ['O'],
        aggregation_strategy: 'simple',
      })) as TokenClassificationItem[];

      let searchCursor = 0;
      const sliceSpans: Array<{ start: number; end: number; category: EntityCategory }> = [];

      for (const item of rawOutput) {
        if (item.score < 0.45) continue;
        const label = item.entity_group ?? item.entity ?? '';
        const category = mapNerLabelToCategory(label);
        if (!category) continue;

        let start = item.start;
        let end = item.end;

        // Fallback character offset alignment when Transformers.js omits start/end
        if (start === undefined || end === undefined) {
          const cleanedWord = item.word.replace(/^▁|^##/, '').trim();
          if (!cleanedWord) continue;
          const foundIdx = slice.indexOf(cleanedWord, searchCursor);
          if (foundIdx === -1) continue;
          start = foundIdx;
          end = foundIdx + cleanedWord.length;
        }

        searchCursor = Math.max(searchCursor, end);

        // Merge adjacent same-category spans (e.g. SURNAME "王" + GIVENNAME "小明", or "Alice" + "Johnson")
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
}
