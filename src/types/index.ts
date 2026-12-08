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
    blockIndex?: number;
    segmentId?: string;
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

export type InputMode = 'text' | 'file' | 'docx_batch';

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

export type DocxSectionType =
  | 'body'
  | 'header'
  | 'footer'
  | 'comment'
  | 'footnote'
  | 'endnote';

export interface DocxRunStyle {
  start: number;
  end: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
}

export interface DocxParagraphStyle {
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  align?: 'left' | 'center' | 'right' | 'justify';
  isListItem?: boolean;
  listOrdered?: boolean;
  listLevel?: number;
  isTextbox?: boolean;
}

export interface DocxTextSegment {
  id: string;
  partPath: string;
  section: DocxSectionType;
  pIndexInPart: number;
  blockIndex?: number;
  text: string;
  start: number;
  end: number;
  style: DocxParagraphStyle;
  runs: DocxRunStyle[];
}

export interface DocxTableCell {
  colSpan: number;
  rowSpan: number;
  isHeader?: boolean;
  segmentIds: string[];
}

export interface DocxTableRow {
  cells: DocxTableCell[];
}

export type DocxBodyBlock =
  | { type: 'paragraph'; blockIndex: number; segmentId: string }
  | { type: 'table'; blockIndex: number; rows: DocxTableRow[] };

export interface DocxParsedDocument {
  extractedText: string;
  paragraphCount: number;
  hasImages: boolean;
  segments: DocxTextSegment[];
  bodyBlocks: DocxBodyBlock[];
  headerSegmentIds: string[];
  footerSegmentIds: string[];
  commentSegmentIds: string[];
  footnoteSegmentIds: string[];
  endnoteSegmentIds: string[];
}

export interface ManualMark {
  id: string;
  text: string;
  category: EntityCategory;
  applyAll: boolean;
  start?: number;
  end?: number;
  blockIndex?: number;
  occurrenceInBlock?: number;
  contextBefore?: string;
  contextAfter?: string;
  sectionHint?: DocxSectionType;
}

export interface DocxBatchItem {
  id: string;
  name: string;
  size: number;
  buffer: ArrayBuffer;
  status: 'parsing' | 'detecting' | 'ready' | 'error';
  errorMessage?: string;
  parsed: DocxParsedDocument | null;
  spans: RedactionSpan[];
  manualMarks: ManualMark[];
  disabledOccurrences: Record<string, boolean>;
}

export type RestoreMode = 'text' | 'docx_batch';

export type RestoreSourceLayer = 'override' | 'imported_glossary' | 'mapping_vault';

export interface ImportedGlossary {
  fileName: string;
  entries: MappingEntry[];
  importedAt: number;
}

export interface RestoreDocxItem {
  id: string;
  name: string;
  size: number;
  buffer: ArrayBuffer;
  status: 'parsing' | 'ready' | 'error';
  errorMessage?: string;
  parsed: DocxParsedDocument | null;
}

export type ModelLoadStatus =
  | { state: 'idle' }
  | { state: 'downloading'; progress: number; loadedMB: number; totalMB: number }
  | { state: 'ready' }
  | { state: 'error'; message: string };
