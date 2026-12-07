export type Locale = 'zh' | 'en';

export type ActiveView = 'workbench' | 'restore' | 'rules';

export type RuleGroupId = 'semantic' | 'universal' | 'china' | 'international';

export type EntityCategory =
  // Group A: Semantic (Multilingual Local NER)
  | 'person'
  | 'organization'
  | 'address'
  // Group B: Universal & Secrets
  | 'email'
  | 'bank_card'
  | 'passport'
  | 'network'
  | 'secret'
  | 'amount'
  // Group C: China Mainland
  | 'cn_mobile'
  | 'cn_id_card'
  | 'cn_uscc'
  | 'wechat'
  | 'qq'
  | 'cn_plate'
  | 'cn_landline'
  | 'cn_postcode'
  | 'cn_ethnicity'
  // Group D: International / US & EU
  | 'intl_phone'
  | 'us_ssn'
  | 'iban'
  | 'tax_id'
  // Custom dictionary / manual
  | 'custom';

export type DetectionSource =
  | 'manual'
  | 'custom_dict'
  | 'strong_rule'
  | 'rule'
  | 'ner';

export interface RedactionSpan {
  id: string;
  start: number;
  end: number;
  original: string;
  normalizedKey: string;
  category: EntityCategory;
  source: DetectionSource;
  placeholder: string;
  /** true = redact/mask, false = keep original */
  enabled: boolean;
  /** Optional location anchor for file-mode scroll sync */
  location?: {
    sheetName?: string;
    row?: number;
    col?: number;
    paragraphIndex?: number;
  };
}

export interface MappingEntry {
  id: string;
  original: string;
  normalizedKey: string;
  placeholder: string;
  category: EntityCategory;
  createdAt: number;
}

export interface RuleDefinition {
  key: EntityCategory;
  group: RuleGroupId;
  defaultEnabled: boolean;
  zhLabel: string;
  enLabel: string;
  zhPrefix: string;
  enPrefix: string;
  zhDesc: string;
  enDesc: string;
}

export type InputMode = 'text' | 'file';

export type SupportedFileExt = 'txt' | 'md' | 'csv' | 'docx' | 'xlsx';

export interface LoadedFileMeta {
  name: string;
  ext: SupportedFileExt;
  size: number;
  buffer: ArrayBuffer;
  charCount: number;
  sheetNames?: string[];
  truncatedRowsWarning?: boolean;
}

export type ModelLoadStatus =
  | { state: 'idle' }
  | { state: 'downloading'; progress: number; loadedMB: number; totalMB: number }
  | { state: 'ready' }
  | { state: 'error'; message: string };
