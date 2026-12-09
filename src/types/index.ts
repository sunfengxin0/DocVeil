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
  category: EntityCategory;
  sampleCount: number;
  sampleValue: string;
}

export interface SpreadsheetColumnConfig {
  colIndex: number;
  semanticHeader: string;
  /** Optional user override pointing to a specific row inside HeaderRegion */
  headerCellOverrideRow?: number;
  policy: ColumnPolicyType;
  category: EntityCategory;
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
