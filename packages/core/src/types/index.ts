import type { EditionMessages } from './messages';

export type { EditionMessages, PrivacyVerifyStep } from './messages';

export type Locale = string;

export type ActiveView = 'workbench' | 'restore' | 'rules';

export type CoreCategory = 'person' | 'organization' | 'address' | 'custom';

export type CategoryId = CoreCategory | (string & {});

/** Compatibility alias for existing references */
export type EntityCategory = CategoryId;

export type RuleGroupId = string;

export type CategoryColorToken =
  | 'indigo'
  | 'violet'
  | 'blue'
  | 'emerald'
  | 'cyan'
  | 'fuchsia'
  | 'rose'
  | 'amber'
  | 'orange'
  | 'pink'
  | 'slate';

export type DetectionSource =
  | 'manual'
  | 'custom_dict'
  | 'strong_rule'
  | 'rule'
  | 'ner';

export interface RawDetection {
  start: number;
  end: number;
  original: string;
  category: CategoryId;
  source: DetectionSource;
  /** Monotonic creation index for manual marks so newer manual re-selections override older overlapping ones. */
  manualOrder?: number;
}

export interface RuleEngineOptions {
  enabledRules: Record<string, boolean>;
  whitelist: string[];
  customTerms: string[];
}

export interface RegexRuleSpec {
  category: CategoryId;
  source: DetectionSource;
  pattern: RegExp;
  /** Optional capture group index (1-based) to redact only the value while preserving prefix */
  captureGroup?: number;
  /** Optional trimmer returning { trimLeft, trimRight } character counts to strip leading/trailing particles */
  trimMatch?: (value: string) => { trimLeft: number; trimRight: number };
  /** Optional context keywords required within +/- contextWindow chars */
  contextPattern?: RegExp;
  contextWindow?: number;
  validator?: (value: string, fullText: string, matchStart: number) => boolean;
}

export interface RuleGroupSpec {
  id: RuleGroupId;
  label: string;
  order: number;
}

export interface CategorySpec {
  id: CategoryId;
  groupId: RuleGroupId;
  label: string;
  description: string;
  placeholderPrefix: string;
  defaultEnabled: boolean;
  color: CategoryColorToken;
  /** Used for 100-row strong-rule column sampling on untyped/keep columns */
  strongSampling?: boolean;
  /** Keeps restored numeric strings (like phone/IDs/zip) as text instead of Excel numbers */
  textOnlyInSpreadsheet?: boolean;
  /** Optional entity normalization function for cross-document matching */
  normalizeKey?: (original: string) => string;
  /** Regex rule specifications belonging to this category */
  regexRules?: RegexRuleSpec[];
  /** Static dictionary terms compiled via Aho-Corasick (e.g. 56 Chinese ethnic groups) */
  acTerms?: string[];
}

export interface HeaderKeywordRuleSpec {
  pattern: RegExp;
  policy: ColumnPolicyType;
  category: CategoryId;
  transformKind?: FormatPreservingKind;
}

export interface SpreadsheetHeuristicsSpec {
  headerKeywordRules: HeaderKeywordRuleSpec[];
  fallbackColumnPrefix: string;
}

export interface NerProgressCallback {
  (progress: number, loadedMB: number, totalMB: number): void;
}

export interface NerProvider {
  isReady(): boolean;
  init(modelSource?: string, onProgress?: NerProgressCallback): Promise<void>;
  detect(
    text: string,
    enabledSemantic: { person: boolean; organization: boolean; address: boolean },
  ): Promise<RawDetection[]>;
}

export interface RulePack {
  id: string;
  groups: RuleGroupSpec[];
  categories: CategorySpec[];
  spreadsheet: SpreadsheetHeuristicsSpec;
  createNerProvider: () => NerProvider;
  defaultModelBaseUrl: string;
  /** Built-in placeholder prefixes scanned for unmatched warnings in Restore */
  builtinPlaceholderPrefixes: string[];
  /** Fallback prefix when category is custom */
  customPlaceholderPrefix: string;
  /** Fallback prefix for completely unknown categories */
  unknownPlaceholderPrefix: string;
  /** Whether Restore matches fullwidth brackets like 【人名1】 by default */
  allowFullwidthBrackets: boolean;
  defaults: {
    whitelistRaw: string;
    customTermsRaw: string;
    sampleText: string;
  };
}

export interface EditionLocaleBundle {
  label: string;
  messages: EditionMessages;
}

export interface EditionConfig {
  editionId: string;
  brandName: string;
  defaultLocale: Locale;
  storagePrefix: string;
  rulePack: RulePack;
  messages: EditionMessages;
  /** Optional multi-locale map for future expansion (e.g. en + fr) */
  locales?: Record<string, EditionLocaleBundle>;
}

export interface RedactionSpan {
  id: string;
  start: number;
  end: number;
  original: string;
  normalizedKey: string;
  category: CategoryId;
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
  category: CategoryId;
  createdAt: number;
}

export type InputMode = 'text' | 'docx_batch' | 'spreadsheet_batch';

export type SupportedFileExt = 'txt' | 'md' | 'csv' | 'docx' | 'xlsx';

export type DocumentFileKind = 'docx' | 'md' | 'txt';

export type TextFileEncoding = 'utf-8' | 'utf-8-bom' | 'gbk';

export type TextLineEnding = '\n' | '\r\n';

export type MarkdownImageKind = 'data' | 'remote' | 'local';

export type MarkdownInlineNode =
  | {
      type: 'text';
      text: string;
      start: number;
      end: number;
      inlineGroupId: string;
    }
  | {
      type: 'code_inline';
      text: string;
      start: number;
      end: number;
      inlineGroupId: string;
    }
  | {
      type: 'strong' | 'em' | 'strike';
      children: MarkdownInlineNode[];
    }
  | {
      type: 'link';
      href: string;
      hrefStart: number;
      hrefEnd: number;
      children: MarkdownInlineNode[];
    }
  | {
      type: 'image';
      alt: string;
      altStart: number;
      altEnd: number;
      src: string;
      srcStart: number;
      srcEnd: number;
      imageKind: MarkdownImageKind;
    }
  | {
      type: 'softbreak' | 'hardbreak';
    };

export interface MarkdownTableCellNode {
  segmentId: string;
  align?: 'left' | 'center' | 'right';
  isHeader?: boolean;
  children: MarkdownInlineNode[];
}

export interface MarkdownListItemNode {
  checked?: boolean;
  blocks: MarkdownBlockNode[];
}

export type MarkdownBlockNode =
  | {
      type: 'heading';
      level: 1 | 2 | 3 | 4 | 5 | 6;
      segmentId: string;
      children: MarkdownInlineNode[];
    }
  | {
      type: 'paragraph';
      segmentId: string;
      children: MarkdownInlineNode[];
    }
  | {
      type: 'code_block';
      segmentId: string;
      language: string;
      text: string;
      start: number;
      end: number;
      inlineGroupId: string;
    }
  | {
      type: 'blockquote';
      blocks: MarkdownBlockNode[];
    }
  | {
      type: 'list';
      ordered: boolean;
      startNumber?: number;
      items: MarkdownListItemNode[];
    }
  | {
      type: 'table';
      headers: MarkdownTableCellNode[];
      rows: MarkdownTableCellNode[][];
    }
  | {
      type: 'hr';
    };

export interface ParsedTextLineSegment {
  segmentId: string;
  text: string;
  start: number;
  end: number;
}

export interface ParsedTextDocument {
  kind: 'md' | 'txt';
  rawText: string;
  encoding: TextFileEncoding;
  lineEnding: TextLineEnding;
  hasImages: boolean;
  frontmatter: {
    start: number;
    end: number;
    contentStart: number;
    contentEnd: number;
    raw: string;
  } | null;
  blocks: MarkdownBlockNode[];
  lines: ParsedTextLineSegment[];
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
  category: CategoryId;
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
  kind?: DocumentFileKind;
  size: number;
  buffer: ArrayBuffer;
  status: 'parsing' | 'detecting' | 'ready' | 'error';
  errorMessage?: string;
  parsed: DocxParsedDocument | null;
  textParsed?: ParsedTextDocument | null;
  spans: RedactionSpan[];
  manualMarks: ManualMark[];
  disabledOccurrences: Record<string, boolean>;
}

export type ColumnPolicyType =
  | 'redact_column'
  | 'format_preserving'
  | 'content_scan'
  | 'keep';

export type FormatPreservingKind = 'affine_number' | 'date_shift';

export interface ColumnTransformParam {
  id: string;
  semanticHeader: string;
  sheetName: string;
  colIndex: number;
  kind: FormatPreservingKind;
  /** Affine number transform: y = a * x + b */
  a?: number;
  b?: number;
  /** Decimal precision for rounding after inverse affine transform */
  decimals?: number;
  /** Date shift transform: d' = d + deltaDays */
  deltaDays?: number;
}

export interface ExportGlossaryV2 {
  version: 2;
  entries: MappingEntry[];
  columnTransforms: ColumnTransformParam[];
}

export interface HeaderRegion {
  /** 0-indexed inclusive start row; -1 when no header region exists */
  startRow: number;
  /** 0-indexed inclusive end row; data starts at endRow + 1 */
  endRow: number;
}

export interface ColumnWarning {
  category: CategoryId;
  sampleCount: number;
  sampleValue: string;
}

export interface SpreadsheetColumnConfig {
  colIndex: number;
  semanticHeader: string;
  /** Optional user override pointing to a specific row inside HeaderRegion */
  headerCellOverrideRow?: number;
  policy: ColumnPolicyType;
  category: CategoryId;
  /** Custom prefix when category === 'custom' or user edits prefix */
  customPrefix?: string;
  transformKind?: FormatPreservingKind;
  enableNer?: boolean;
  warning?: ColumnWarning;
  detectedType: 'text' | 'number' | 'date' | 'mixed' | 'empty';
}

export interface SpreadsheetMergeRange {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface SpreadsheetFormulaCell {
  row: number;
  col: number;
  ref: string;
  formula: string;
  cachedValue: string;
  /** Original cell type attribute if any (e.g. 'str', 'b', 'e', undefined for numeric) */
  cellType?: string;
}

export interface SpreadsheetComment {
  ref: string;
  text: string;
}

export interface ParsedSpreadsheetSheet {
  name: string;
  sheetIndex: number;
  sheetPath?: string;
  commentPath?: string;
  hidden: boolean;
  hiddenRows: number[];
  hiddenCols: number[];
  merges: SpreadsheetMergeRange[];
  rows: string[][];
  rowCount: number;
  colCount: number;
  headerRegion: HeaderRegion;
  columns: SpreadsheetColumnConfig[];
  formulas: SpreadsheetFormulaCell[];
  comments: SpreadsheetComment[];
  dateColumnsHint: Record<number, boolean>;
  exportAsStaticValues: boolean;
}

export interface ParsedSpreadsheetFile {
  fileName: string;
  ext: 'xlsx' | 'csv';
  encoding?: 'utf-8' | 'utf-8-bom' | 'gbk';
  sheets: ParsedSpreadsheetSheet[];
  totalRows: number;
}

export type RestoreMode = 'text' | 'docx_batch' | 'spreadsheet_batch';

export type RestoreSourceLayer = 'override' | 'imported_glossary' | 'mapping_vault';

export interface ImportedGlossary {
  fileName: string;
  version: 2;
  entries: MappingEntry[];
  columnTransforms?: ColumnTransformParam[];
  importedAt: number;
}

export interface RestoreDocxItem {
  id: string;
  name: string;
  kind?: DocumentFileKind;
  size: number;
  buffer: ArrayBuffer;
  status: 'parsing' | 'ready' | 'error';
  errorMessage?: string;
  parsed: DocxParsedDocument | null;
  textParsed?: ParsedTextDocument | null;
}

export type ModelLoadStatus =
  | { state: 'idle' }
  | { state: 'downloading'; progress: number; loadedMB: number; totalMB: number }
  | { state: 'ready' }
  | { state: 'error'; message: string };
