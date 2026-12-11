import { env, pipeline } from '@huggingface/transformers';
import {
  SlidingWindowNerRunner,
  createOnnxProgressHandler,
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
  '[PAD]',
  'ACCOUNT_NUMBER',
  'AGE',
  'API_KEY',
  'CITY',
  'COUNTRY',
  'CREDIT_CARD',
  'CREDIT_DEBIT_CARD',
  'CUSTOMER_ID',
  'CVV',
  'DATE',
  'DATE_OF_BIRTH',
  'DOB',
  'DRIVERS_LICENSE',
  'EMAIL',
  'EMAIL_ADDRESS',
  'EMPLOYEE_ID',
  'FAX_NUMBER',
  'GENDER',
  'GOVERNMENT_ID',
  'IBAN',
  'IP',
  'IP_ADDRESS',
  'IPV4',
  'IPV6',
  'JWT',
  'LICENSE_PLATE',
  'MAC',
  'MAC_ADDRESS',
  'MEDICAL_RECORD_NUMBER',
  'MOBILE',
  'PASSPORT',
  'PASSWORD',
  'PHONE',
  'PHONE_NUMBER',
  'PIN',
  'POSTAL_CODE',
  'POSTCODE',
  'PROVINCE',
  'ROUTING_NUMBER',
  'SECRET',
  'SSN',
  'STATE',
  'SWIFT_BIC',
  'TAX_ID',
  'TIME',
  'URL',
  'US_SSN',
  'USERNAME',
  'ZIP',
  'ZIPCODE',
  'ZIP_CODE',
  'BANK_CARD',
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
    clean === 'SURNAME'
  ) {
    return 'person';
  }
  if (
    clean === 'ORG' ||
    clean === 'ORGANIZATION' ||
    clean === 'ORGANISATION' ||
    clean === 'COMPANY' ||
    clean === 'COMPANY_NAME' ||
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
    clean === 'STREET_NAME' ||
    clean === 'SECONDARY_ADDRESS' ||
    clean === 'BUILDING' ||
    clean === 'BUILDING_NUMBER' ||
    clean === 'MAILING_ADDRESS'
  ) {
    return 'address';
  }
  return null;
}

const STANDALONE_GEO_RE = /^[A-Za-z.\s-]{2,28}$/;
const BARE_NUMERIC_RE = /^\d{1,6}$/;

/**
 * Prevents bare city/country strings (e.g. "New York", "London") and isolated building numbers
 * from being misclassified as full street addresses.
 */
export function filterEnglishNerDetections(detections: RawDetection[]): RawDetection[] {
  return detections.filter((det) => {
    if (det.category !== 'address') return true;
    const trimmed = det.original.trim();
    if (BARE_NUMERIC_RE.test(trimmed)) {
      return false;
    }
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
    env.useBrowserCache = typeof caches !== 'undefined';

    let modelId = DEFAULT_EN_MODEL_ID;
    let isLocal = false;

    if (modelSource) {
      if (
        modelSource.startsWith('/') ||
        modelSource.startsWith('./') ||
        modelSource.startsWith('../')
      ) {
        env.allowLocalModels = true;
        env.allowRemoteModels = false;
        modelId = modelSource.replace(/\/+$/, '');
        isLocal = true;
      } else if (modelSource.startsWith('http') && !modelSource.includes('huggingface.co')) {
        env.remoteHost = modelSource.replace(/\/+$/, '') + '/';
      }
    }

    const progressCallback = createOnnxProgressHandler(onProgress);
    let pipe;
    try {
      pipe = await pipeline('token-classification', modelId, {
        ...(isLocal
          ? { dtype: 'int8' as const }
          : { subfolder: 'edge-int8', dtype: 'int8' as const }),
        progress_callback: progressCallback,
      });
    } catch (err) {
      if (isLocal && modelId === '/models/en-ner') {
        env.allowLocalModels = false;
        env.allowRemoteModels = true;
        pipe = await pipeline('token-classification', DEFAULT_EN_MODEL_ID, {
          subfolder: 'edge-int8',
          dtype: 'int8',
          progress_callback: progressCallback,
        });
      } else {
        throw err;
      }
    }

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
