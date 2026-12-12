import { env, pipeline } from '@huggingface/transformers';
import {
  SlidingWindowNerRunner,
  createOnnxProgressHandler,
  type CategoryId,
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
  'AGE',
  'CITY',
  'COUNTRY',
  'CUSTOMER_ID',
  'EMPLOYEE_ID',
  'GENDER',
  'LICENSE_PLATE',
  'PROVINCE',
  'STATE',
  'TIME',
  'USERNAME',
]);

const EN_LABEL_MAP: Record<string, CategoryId> = {
  PERSON: 'person',
  PER: 'person',
  NAME: 'person',
  FULL_NAME: 'person',
  FULLNAME: 'person',
  FIRSTNAME: 'person',
  FIRST_NAME: 'person',
  LASTNAME: 'person',
  LAST_NAME: 'person',
  GIVENNAME: 'person',
  GIVEN_NAME: 'person',
  SURNAME: 'person',

  ORG: 'organization',
  ORGANIZATION: 'organization',
  ORGANISATION: 'organization',
  COMPANY: 'organization',
  COMPANY_NAME: 'organization',
  INSTITUTION: 'organization',
  EMPLOYER: 'organization',

  ADDRESS: 'address',
  STREET: 'address',
  STREET_ADDRESS: 'address',
  STREETADDRESS: 'address',
  STREET_NAME: 'address',
  SECONDARY_ADDRESS: 'address',
  BUILDING: 'address',
  BUILDING_NUMBER: 'address',
  MAILING_ADDRESS: 'address',

  EMAIL: 'email',
  EMAIL_ADDRESS: 'email',

  PHONE: 'intl_phone',
  PHONE_NUMBER: 'intl_phone',
  MOBILE: 'intl_phone',
  FAX_NUMBER: 'intl_phone',

  CREDIT_CARD: 'bank_card',
  CREDIT_DEBIT_CARD: 'bank_card',
  BANK_CARD: 'bank_card',

  CVV: 'card_security',
  IBAN: 'iban',
  ACCOUNT_NUMBER: 'bank_routing',
  ROUTING_NUMBER: 'bank_routing',
  SWIFT_BIC: 'swift_bic',
  SSN: 'us_ssn',
  US_SSN: 'us_ssn',
  PASSPORT: 'passport',
  DRIVERS_LICENSE: 'driver_license',
  TAX_ID: 'tax_id',
  GOVERNMENT_ID: 'eu_national_id',
  MEDICAL_RECORD_NUMBER: 'medical_id',
  MRN: 'medical_id',
  DATE_OF_BIRTH: 'dob',
  DOB: 'dob',
  DATE: 'date',
  ZIP: 'postal_code',
  ZIPCODE: 'postal_code',
  ZIP_CODE: 'postal_code',
  POSTAL_CODE: 'postal_code',
  POSTCODE: 'postal_code',

  URL: 'network',
  IP: 'network',
  IP_ADDRESS: 'network',
  IPV4: 'network',
  IPV6: 'network',
  MAC: 'network',
  MAC_ADDRESS: 'network',

  API_KEY: 'secret',
  PASSWORD: 'secret',
  PIN: 'secret',
  JWT: 'secret',
  SECRET: 'secret',
};

/**
 * Maps Wismut/nym-pii-multilingual-small (and standard English NER) labels to
 * matching `pack-en` CategoryIds so NER complements deterministic rules instead
 * of being discarded, while still ignoring coarse geo names and unmapped labels.
 */
export function mapEnglishNerLabel(rawLabel: string): CategoryId | null {
  const clean = rawLabel.replace(/^[BIES]-/i, '').toUpperCase().trim();
  if (!clean || IGNORED_EN_LABELS.has(clean)) {
    return null;
  }
  return EN_LABEL_MAP[clean] ?? null;
}

const STANDALONE_GEO_RE = /^[A-Za-z.\s-]{2,28}$/;
const BARE_NUMERIC_RE = /^\d{1,6}$/;

function countDigits(value: string): number {
  return (value.match(/\d/g) ?? []).length;
}

function passesEnglishStructuredSanity(category: CategoryId, trimmed: string): boolean {
  switch (category) {
    case 'email':
      return trimmed.includes('@');
    case 'card_security':
      return /^\d{3,4}$/.test(trimmed) || /^(?:0[1-9]|1[0-2])\s*[/-]\s*\d{2,4}$/.test(trimmed);
    case 'bank_card':
      return countDigits(trimmed) >= 8;
    case 'intl_phone':
      return countDigits(trimmed) >= 7;
    case 'us_ssn':
    case 'bank_routing':
      return countDigits(trimmed) >= 4;
    case 'dob':
    case 'date':
    case 'postal_code':
      return countDigits(trimmed) >= 1;
    case 'network':
      return trimmed.includes('.') || trimmed.includes(':');
    case 'swift_bic':
      return /^[A-Z0-9]{8}(?:[A-Z0-9]{3})?$/i.test(trimmed);
    case 'passport':
    case 'driver_license':
    case 'tax_id':
    case 'eu_national_id':
    case 'medical_id':
    case 'iban':
      return trimmed.length >= 4 && countDigits(trimmed) >= 1;
    case 'secret':
      return trimmed.length >= 4;
    default:
      return true;
  }
}

/**
 * Filters coarse standalone geo strings on `address` and applies lightweight
 * structural sanity guards on complementary NER-sourced structured categories.
 */
export function filterEnglishNerDetections(detections: RawDetection[]): RawDetection[] {
  return detections.filter((det) => {
    const trimmed = det.original.trim();
    if (det.category === 'address') {
      if (BARE_NUMERIC_RE.test(trimmed)) return false;
      if (!/\d/.test(trimmed) && STANDALONE_GEO_RE.test(trimmed)) return false;
      return true;
    }
    return passesEnglishStructuredSanity(det.category, trimmed);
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
    env.allowRemoteModels = true;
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
      if (isLocal && (modelId === '/models/en-ner' || modelId.endsWith('/models/en-ner'))) {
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
    enabledRules: Record<string, boolean>,
  ): Promise<RawDetection[]> {
    if (!this.classifier) return [];
    const activeClassifier = this.classifier;
    return this.runner.detectWithClassifier(
      text,
      enabledRules,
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
