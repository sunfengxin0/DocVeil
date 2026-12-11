import { env, pipeline } from '@huggingface/transformers';
import {
  SlidingWindowNerRunner,
  type CoreCategory,
  type NerProgressCallback,
  type NerProvider,
  type RawDetection,
} from '@docveil/core/engine';

export const DEFAULT_EN_MODEL_ID = 'Wismut/nym-pii-multilingual-small';

interface TokenClassificationItem {
  entity?: string;
  entity_group?: string;
  score: number;
  word: string;
  start?: number;
  end?: number;
}

const IGNORED_EN_LABELS = new Set([
  'O',
  'CITY',
  'STATE',
  'PROVINCE',
  'COUNTRY',
  'ZIP',
  'ZIPCODE',
  'POSTCODE',
  'POSTAL_CODE',
  'EMAIL',
  'EMAIL_ADDRESS',
  'PHONE',
  'PHONE_NUMBER',
  'MOBILE',
  'SSN',
  'US_SSN',
  'IBAN',
  'CREDIT_CARD',
  'BANK_CARD',
  'IP',
  'IP_ADDRESS',
  'IPV4',
  'IPV6',
  'MAC',
  'UUID',
  'URL',
  'PASSWORD',
  'API_KEY',
  'SECRET',
  'JWT',
  'DATE',
  'DOB',
  'DATE_OF_BIRTH',
  'AGE',
  'GENDER',
]);

/**
 * Maps Wismut/nym-pii-multilingual-small (and standard English NER) labels strictly
 * to the three semantic categories (`person`, `organization`, `address`), while ignoring
 * deterministic identifiers handled by checksum/regex rules and coarse geo names (city/country).
 */
export function mapEnglishNerLabel(rawLabel: string): CoreCategory | null {
  const clean = rawLabel.replace(/^[BIES]-/i, '').toUpperCase().trim();
  if (!clean || IGNORED_EN_LABELS.has(clean)) {
    return null;
  }
  if (
    clean === 'PERSON' ||
    clean === 'PER' ||
    clean === 'NAME' ||
    clean === 'FULL_NAME' ||
    clean === 'FULLNAME' ||
    clean === 'FIRSTNAME' ||
    clean === 'FIRST_NAME' ||
    clean === 'LASTNAME' ||
    clean === 'LAST_NAME' ||
    clean === 'GIVENNAME' ||
    clean === 'GIVEN_NAME' ||
    clean === 'SURNAME' ||
    clean === 'USERNAME'
  ) {
    return 'person';
  }
  if (
    clean === 'ORG' ||
    clean === 'ORGANIZATION' ||
    clean === 'ORGANISATION' ||
    clean === 'COMPANY' ||
    clean === 'INSTITUTION' ||
    clean === 'EMPLOYER'
  ) {
    return 'organization';
  }
  if (
    clean === 'ADDRESS' ||
    clean === 'STREET' ||
    clean === 'STREET_ADDRESS' ||
    clean === 'STREETADDRESS' ||
    clean === 'BUILDING' ||
    clean === 'MAILING_ADDRESS'
  ) {
    return 'address';
  }
  return null;
}

const STANDALONE_GEO_RE = /^[A-Za-z.\s-]{2,28}$/;

/**
 * Prevents bare city/country strings (e.g. "New York", "London") that lack
 * street numbers or street suffixes from being misclassified as street addresses.
 */
export function filterEnglishNerDetections(detections: RawDetection[]): RawDetection[] {
  return detections.filter((det) => {
    if (det.category !== 'address') return true;
    const trimmed = det.original.trim();
    if (!/\d/.test(trimmed) && STANDALONE_GEO_RE.test(trimmed)) {
      return false;
    }
    return true;
  });
}

export class EnglishNerProvider implements NerProvider {
  private classifier:
    | ((text: string, options?: Record<string, unknown>) => Promise<unknown>)
    | null = null;
  private loadingPromise: Promise<void> | null = null;
  private readonly runner = new SlidingWindowNerRunner();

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

    let modelId = DEFAULT_EN_MODEL_ID;
    let isLocal = false;

    if (modelSource) {
      if (modelSource.startsWith('/')) {
        env.allowLocalModels = true;
        env.allowRemoteModels = false;
        env.localModelPath = modelSource.replace(/\/+$/, '') + '/';
        modelId = '';
        isLocal = true;
      } else if (modelSource.startsWith('http') && !modelSource.includes('huggingface.co')) {
        env.remoteHost = modelSource.replace(/\/+$/, '') + '/';
      }
    }

    let lastPct = -1;
    let lastLoadedMB = -1;

    const pipe = await pipeline('token-classification', modelId, {
      ...(isLocal
        ? { dtype: 'q8' as const }
        : { subfolder: 'edge-int8', model_file_name: 'model', dtype: 'fp32' as const }),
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
    if (!this.classifier) return [];
    const activeClassifier = this.classifier;
    return this.runner.detectWithClassifier(
      text,
      enabledSemantic,
      async (slice) =>
        (await activeClassifier(slice, {
          ignore_labels: ['O'],
          aggregation_strategy: 'simple',
        })) as TokenClassificationItem[],
      mapEnglishNerLabel,
      (hits) => filterEnglishNerDetections(hits),
    );
  }
}
