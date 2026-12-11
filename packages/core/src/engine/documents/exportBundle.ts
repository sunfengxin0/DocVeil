import JSZip from 'jszip';
import {
  exportRedactedDocx,
  exportRestoredDocx,
  type DocxRestoreOptions,
} from './docxProcessor';
import {
  exportRedactedTextDocument,
  exportRestoredTextDocument,
  isDocumentBatchItemReady,
  resolveItemKind,
} from './textDocumentProcessor';
import { exportRedactedSpreadsheet } from './spreadsheetExport';
import {
  exportRestoredSpreadsheet,
  type SpreadsheetRestoreOptions,
} from './spreadsheetRestore';
import type { RedactedSpreadsheetFile } from './spreadsheetRedactor';
import { getCategoryLabelFromPack } from '../rules/pack';
import type {
  CategoryId,
  ColumnTransformParam,
  DocxBatchItem,
  EditionMessages,
  ExportGlossaryV2,
  MappingEntry,
  RestoreDocxItem,
  RulePack,
} from '../../types';

export const SPREADSHEET_VAULT_COMMIT_THRESHOLD = 1000;

export function shouldPromptVaultCommit(newEntryCount: number): boolean {
  return newEntryCount > SPREADSHEET_VAULT_COMMIT_THRESHOLD;
}

export interface ExportGlossaryRow {
  placeholder: string;
  original: string;
  normalizedKey: string;
  category: CategoryId;
  count: number;
  sourceFiles: string[];
}

export interface ExportBundleNaming {
  redactedSuffix: string;
  restoredSuffix: string;
  glossaryJsonName: string;
  glossaryCsvName: string;
  glossaryCsvHeaders: [string, string, string, string, string];
  docRedactedZipPrefix: string;
  docRestoredZipPrefix: string;
  sheetRedactedZipPrefix: string;
  sheetRestoredZipPrefix: string;
  customCategoryLabel: string;
}

export function namingFromEditionMessages(messages: EditionMessages): ExportBundleNaming {
  return {
    redactedSuffix: messages.exportFileRedactedSuffix,
    restoredSuffix: messages.exportFileRestoredSuffix,
    glossaryJsonName: messages.exportGlossaryJsonName,
    glossaryCsvName: messages.exportGlossaryCsvName,
    glossaryCsvHeaders: messages.exportGlossaryCsvHeaders,
    docRedactedZipPrefix: messages.exportZipDocRedactedPrefix,
    docRestoredZipPrefix: messages.exportZipDocRestoredPrefix,
    sheetRedactedZipPrefix: messages.exportZipSheetRedactedPrefix,
    sheetRestoredZipPrefix: messages.exportZipSheetRestoredPrefix,
    customCategoryLabel: messages.customCategoryLabel,
  };
}

const NEUTRAL_DEFAULT_NAMING: ExportBundleNaming = {
  redactedSuffix: '_redacted',
  restoredSuffix: '_restored',
  glossaryJsonName: 'export-glossary.json',
  glossaryCsvName: 'export-glossary.csv',
  glossaryCsvHeaders: ['Placeholder', 'Original', 'Category', 'Occurrences', 'Source Files'],
  docRedactedZipPrefix: 'Redacted_Export',
  docRestoredZipPrefix: 'Restored_Export',
  sheetRedactedZipPrefix: 'Spreadsheet_Redacted',
  sheetRestoredZipPrefix: 'Spreadsheet_Restored',
  customCategoryLabel: 'Custom Term',
};

function deduplicateZipEntryName(name: string, usedNames: Set<string>): string {
  if (!usedNames.has(name)) {
    usedNames.add(name);
    return name;
  }
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
  let n = 2;
  while (usedNames.has(`${base}_${n}${ext}`)) n += 1;
  const unique = `${base}_${n}${ext}`;
  usedNames.add(unique);
  return unique;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function buildRedactedDocxFilename(
  originalName: string,
  redactedSuffix = '_redacted',
): string {
  const match = /^([\s\S]*?)(\.docx|\.md|\.markdown|\.txt)$/i.exec(originalName);
  const base = match ? match[1] : originalName;
  const ext = match ? match[2].toLowerCase() : '.docx';
  return `${base}${redactedSuffix}${ext}`;
}

/**
 * Aggregates active redaction spans from the exported document(s) into a
 * point-in-time Export Glossary snapshot.
 */
export function buildExportGlossary(items: DocxBatchItem[]): ExportGlossaryRow[] {
  const map = new Map<
    string,
    {
      placeholder: string;
      original: string;
      normalizedKey: string;
      category: CategoryId;
      count: number;
      sourceFiles: Set<string>;
    }
  >();

  for (const item of items) {
    for (const span of item.spans) {
      if (!span.enabled) continue;
      const key = `${span.placeholder}::${span.normalizedKey}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.sourceFiles.add(item.name);
      } else {
        map.set(key, {
          placeholder: span.placeholder,
          original: span.original,
          normalizedKey: span.normalizedKey,
          category: span.category,
          count: 1,
          sourceFiles: new Set([item.name]),
        });
      }
    }
  }

  return [...map.values()]
    .map((entry) => ({
      ...entry,
      sourceFiles: [...entry.sourceFiles],
    }))
    .sort((a, b) => {
      const catCmp = a.category.localeCompare(b.category);
      if (catCmp !== 0) return catCmp;
      return a.placeholder.localeCompare(b.placeholder, undefined, { numeric: true });
    });
}

export function buildExportGlossaryV2(
  rows: ExportGlossaryRow[],
  columnTransforms: ColumnTransformParam[] = [],
): ExportGlossaryV2 {
  const now = Date.now();
  const entries: MappingEntry[] = rows.map((row, idx) => ({
    id: `export-${now}-${idx}`,
    original: row.original,
    normalizedKey: row.normalizedKey,
    placeholder: row.placeholder,
    category: row.category,
    createdAt: now,
  }));
  return {
    version: 2,
    entries,
    columnTransforms,
  };
}

export function serializeGlossaryV2Json(glossary: ExportGlossaryV2): string {
  return JSON.stringify(glossary, null, 2);
}

/**
 * Serializes the Export Glossary into a UTF-8 BOM CSV with 5 columns.
 */
export function serializeGlossaryCsv(
  rows: ExportGlossaryRow[],
  options: {
    headers: [string, string, string, string, string];
    rulePack?: RulePack | null;
    customCategoryLabel?: string;
  },
): string {
  const lines = [options.headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    const categoryLabel = options.rulePack
      ? getCategoryLabelFromPack(row.category, options.rulePack, options.customCategoryLabel)
      : row.category === 'custom'
        ? (options.customCategoryLabel ?? 'Custom Term')
        : row.category;

    lines.push(
      [
        row.placeholder,
        row.original,
        categoryLabel,
        String(row.count),
        row.sourceFiles.join('; '),
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export interface ExportBundleResult {
  blob: Blob;
  filename: string;
  exportedCount: number;
  glossaryCount: number;
}

async function exportSingleRedactedBatchDoc(item: DocxBatchItem): Promise<Blob> {
  const kind = resolveItemKind(item);
  if (kind === 'docx') {
    return exportRedactedDocx(item.buffer, item.parsed!, item.spans);
  }
  return exportRedactedTextDocument(item.textParsed!, item.spans);
}

export async function createDocxExportBundle(
  items: DocxBatchItem[],
  options: {
    includeGlossary: boolean;
    rulePack?: RulePack | null;
    naming?: ExportBundleNaming;
  },
): Promise<ExportBundleResult> {
  const readyItems = items.filter((item) => isDocumentBatchItemReady(item));
  if (readyItems.length === 0) {
    throw new Error('No ready documents to export');
  }
  const naming = options.naming ?? NEUTRAL_DEFAULT_NAMING;
  const glossaryRows = buildExportGlossary(readyItems);

  // Single file without glossary -> direct file download preserving original extension
  if (readyItems.length === 1 && !options.includeGlossary) {
    const single = readyItems[0];
    const blob = await exportSingleRedactedBatchDoc(single);
    return {
      blob,
      filename: buildRedactedDocxFilename(single.name, naming.redactedSuffix),
      exportedCount: 1,
      glossaryCount: 0,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of readyItems) {
    const docBlob = await exportSingleRedactedBatchDoc(item);
    const outName = deduplicateZipEntryName(
      buildRedactedDocxFilename(item.name, naming.redactedSuffix),
      usedNames,
    );
    zip.file(outName, docBlob);
  }

  if (options.includeGlossary) {
    const v2 = buildExportGlossaryV2(glossaryRows, []);
    zip.file(naming.glossaryJsonName, serializeGlossaryV2Json(v2));
    zip.file(
      naming.glossaryCsvName,
      serializeGlossaryCsv(glossaryRows, {
        headers: naming.glossaryCsvHeaders,
        rulePack: options.rulePack,
        customCategoryLabel: naming.customCategoryLabel,
      }),
    );
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    blob: zipBlob,
    filename: `${naming.docRedactedZipPrefix}_${formatTimestamp()}.zip`,
    exportedCount: readyItems.length,
    glossaryCount: options.includeGlossary ? glossaryRows.length : 0,
  };
}

export function buildRestoredDocxFilename(
  originalName: string,
  restoredSuffix = '_restored',
): string {
  const match = /^([\s\S]*?)(\.docx|\.md|\.markdown|\.txt)$/i.exec(originalName);
  const rawBase = match ? match[1] : originalName;
  const ext = match ? match[2].toLowerCase() : '.docx';
  const cleanedBase = rawBase.replace(/(?:_已脱敏|_redacted)$/i, '');
  return `${cleanedBase}${restoredSuffix}${ext}`;
}

export interface RestoredExportBundleResult {
  blob: Blob;
  filename: string;
  exportedCount: number;
}

async function exportSingleRestoredBatchDoc(
  item: RestoreDocxItem,
  options: DocxRestoreOptions,
): Promise<Blob> {
  const kind = resolveItemKind(item);
  if (kind === 'docx') {
    return exportRestoredDocx(item.buffer, item.parsed!, options);
  }
  return exportRestoredTextDocument(item.textParsed!, {
    entries: options.entries,
    disabledPlaceholders: options.disabledPlaceholders,
    fullwidthCompat: options.fullwidthCompat,
    rulePack: options.rulePack,
  });
}

export async function createRestoredDocxExportBundle(
  items: RestoreDocxItem[],
  options: DocxRestoreOptions & { naming?: ExportBundleNaming },
): Promise<RestoredExportBundleResult> {
  const readyItems = items.filter((item) => isDocumentBatchItemReady(item));
  if (readyItems.length === 0) {
    throw new Error('No ready documents to export');
  }
  const naming = options.naming ?? NEUTRAL_DEFAULT_NAMING;

  if (readyItems.length === 1) {
    const single = readyItems[0];
    const blob = await exportSingleRestoredBatchDoc(single, options);
    return {
      blob,
      filename: buildRestoredDocxFilename(single.name, naming.restoredSuffix),
      exportedCount: 1,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of readyItems) {
    const docBlob = await exportSingleRestoredBatchDoc(item, options);
    const outName = deduplicateZipEntryName(
      buildRestoredDocxFilename(item.name, naming.restoredSuffix),
      usedNames,
    );
    zip.file(outName, docBlob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    blob: zipBlob,
    filename: `${naming.docRestoredZipPrefix}_${formatTimestamp()}.zip`,
    exportedCount: readyItems.length,
  };
}

export function buildRedactedSpreadsheetFilename(
  originalName: string,
  redactedSuffix = '_redacted',
): string {
  const dotIdx = originalName.lastIndexOf('.');
  const base = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const ext = dotIdx > 0 ? originalName.slice(dotIdx).toLowerCase() : '.xlsx';
  return `${base}${redactedSuffix}${ext}`;
}

export function buildRestoredSpreadsheetFilename(
  originalName: string,
  restoredSuffix = '_restored',
): string {
  const dotIdx = originalName.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const ext = dotIdx > 0 ? originalName.slice(dotIdx).toLowerCase() : '.xlsx';
  const cleanedBase = rawBase.replace(/(?:_已脱敏|_redacted)$/i, '');
  return `${cleanedBase}${restoredSuffix}${ext}`;
}

export async function createSpreadsheetExportBundle(
  items: Array<{
    buffer: ArrayBuffer;
    redactedFile: RedactedSpreadsheetFile;
  }>,
  glossaryRows: ExportGlossaryRow[],
  columnTransforms: ColumnTransformParam[],
  options: {
    includeGlossary: boolean;
    rulePack?: RulePack | null;
    naming?: ExportBundleNaming;
  },
): Promise<ExportBundleResult> {
  if (items.length === 0) {
    throw new Error('No ready spreadsheet files to export');
  }
  const naming = options.naming ?? NEUTRAL_DEFAULT_NAMING;

  if (items.length === 1 && !options.includeGlossary) {
    const single = items[0];
    const blob = await exportRedactedSpreadsheet(single.buffer, single.redactedFile);
    return {
      blob,
      filename: buildRedactedSpreadsheetFilename(
        single.redactedFile.fileName,
        naming.redactedSuffix,
      ),
      exportedCount: 1,
      glossaryCount: 0,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of items) {
    const fileBlob = await exportRedactedSpreadsheet(item.buffer, item.redactedFile);
    const outName = deduplicateZipEntryName(
      buildRedactedSpreadsheetFilename(item.redactedFile.fileName, naming.redactedSuffix),
      usedNames,
    );
    zip.file(outName, fileBlob);
  }

  if (options.includeGlossary) {
    const v2 = buildExportGlossaryV2(glossaryRows, columnTransforms);
    zip.file(naming.glossaryJsonName, serializeGlossaryV2Json(v2));
    zip.file(
      naming.glossaryCsvName,
      serializeGlossaryCsv(glossaryRows, {
        headers: naming.glossaryCsvHeaders,
        rulePack: options.rulePack,
        customCategoryLabel: naming.customCategoryLabel,
      }),
    );
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    blob: zipBlob,
    filename: `${naming.sheetRedactedZipPrefix}_${formatTimestamp()}.zip`,
    exportedCount: items.length,
    glossaryCount: options.includeGlossary ? glossaryRows.length : 0,
  };
}

export async function createRestoredSpreadsheetExportBundle(
  items: Array<{ name: string; buffer: ArrayBuffer }>,
  options: SpreadsheetRestoreOptions & { naming?: ExportBundleNaming },
): Promise<RestoredExportBundleResult> {
  if (items.length === 0) {
    throw new Error('No ready spreadsheet files to restore');
  }
  const naming = options.naming ?? NEUTRAL_DEFAULT_NAMING;

  if (items.length === 1) {
    const single = items[0];
    const blob = await exportRestoredSpreadsheet(single.buffer, single.name, options);
    return {
      blob,
      filename: buildRestoredSpreadsheetFilename(single.name, naming.restoredSuffix),
      exportedCount: 1,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of items) {
    const fileBlob = await exportRestoredSpreadsheet(item.buffer, item.name, options);
    const outName = deduplicateZipEntryName(
      buildRestoredSpreadsheetFilename(item.name, naming.restoredSuffix),
      usedNames,
    );
    zip.file(outName, fileBlob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    blob: zipBlob,
    filename: `${naming.sheetRestoredZipPrefix}_${formatTimestamp()}.zip`,
    exportedCount: items.length,
  };
}

export function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
