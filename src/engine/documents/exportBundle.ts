import JSZip from 'jszip';
import {
  exportRedactedDocx,
  exportRestoredDocx,
  type DocxRestoreOptions,
} from '@/engine/documents/docxProcessor';
import {
  exportRedactedTextDocument,
  exportRestoredTextDocument,
  isDocumentBatchItemReady,
  resolveItemKind,
} from '@/engine/documents/textDocumentProcessor';
import { exportRedactedSpreadsheet } from '@/engine/documents/spreadsheetExport';
import {
  exportRestoredSpreadsheet,
  type SpreadsheetRestoreOptions,
} from '@/engine/documents/spreadsheetRestore';
import type { RedactedSpreadsheetFile } from '@/engine/documents/spreadsheetRedactor';
import { getCategoryLabel } from '@/i18n/messages';
import type {
  ColumnTransformParam,
  DocxBatchItem,
  EntityCategory,
  ExportGlossaryV2,
  Locale,
  MappingEntry,
  RestoreDocxItem,
} from '@/types';

export const SPREADSHEET_VAULT_COMMIT_THRESHOLD = 1000;

export function shouldPromptVaultCommit(newEntryCount: number): boolean {
  return newEntryCount > SPREADSHEET_VAULT_COMMIT_THRESHOLD;
}

export interface ExportGlossaryRow {
  placeholder: string;
  original: string;
  normalizedKey: string;
  category: EntityCategory;
  count: number;
  sourceFiles: string[];
}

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

export function buildRedactedDocxFilename(originalName: string, locale: Locale): string {
  const match = /^([\s\S]*?)(\.docx|\.md|\.markdown|\.txt)$/i.exec(originalName);
  const base = match ? match[1] : originalName;
  const ext = match ? match[2].toLowerCase() : '.docx';
  const suffix = locale === 'zh' ? '_已脱敏' : '_redacted';
  return `${base}${suffix}${ext}`;
}

/**
 * Aggregates active redaction spans from the exported document(s) into a
 * point-in-time Export Glossary (导出词表) snapshot.
 */
export function buildExportGlossary(items: DocxBatchItem[]): ExportGlossaryRow[] {
  const map = new Map<
    string,
    {
      placeholder: string;
      original: string;
      normalizedKey: string;
      category: EntityCategory;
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
 * Serializes the Export Glossary into a UTF-8 BOM CSV with 5 columns:
 * 代号,原文,类别,出现次数,来源文档
 */
export function serializeGlossaryCsv(rows: ExportGlossaryRow[], locale: Locale): string {
  const header =
    locale === 'zh'
      ? ['代号', '原文', '类别', '出现次数', '来源文档']
      : ['Placeholder', 'Original', 'Category', 'Occurrences', 'Source Files'];

  const lines = [header.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.placeholder,
        row.original,
        getCategoryLabel(row.category, locale),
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

/**
 * Generates either a single redacted .docx (when exporting 1 file with glossary disabled)
 * or a single .zip archive containing the redacted .docx file(s) and optional Export Glossary (.json + .csv).
 */
async function exportSingleRedactedBatchDoc(item: DocxBatchItem): Promise<Blob> {
  const kind = resolveItemKind(item);
  if (kind === 'docx') {
    return exportRedactedDocx(item.buffer, item.parsed!, item.spans);
  }
  return exportRedactedTextDocument(item.textParsed!, item.spans);
}

export async function createDocxExportBundle(
  items: DocxBatchItem[],
  options: { includeGlossary: boolean; locale: Locale },
): Promise<ExportBundleResult> {
  const readyItems = items.filter((item) => isDocumentBatchItemReady(item));
  if (readyItems.length === 0) {
    throw new Error('No ready documents to export');
  }

  const glossaryRows = buildExportGlossary(readyItems);

  // Single file without glossary -> direct file download preserving original extension
  if (readyItems.length === 1 && !options.includeGlossary) {
    const single = readyItems[0];
    const blob = await exportSingleRedactedBatchDoc(single);
    return {
      blob,
      filename: buildRedactedDocxFilename(single.name, options.locale),
      exportedCount: 1,
      glossaryCount: 0,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of readyItems) {
    const docBlob = await exportSingleRedactedBatchDoc(item);
    const outName = deduplicateZipEntryName(
      buildRedactedDocxFilename(item.name, options.locale),
      usedNames,
    );
    zip.file(outName, docBlob);
  }

  if (options.includeGlossary) {
    const jsonName = options.locale === 'zh' ? '导出词表.json' : 'export-glossary.json';
    const csvName = options.locale === 'zh' ? '导出词表.csv' : 'export-glossary.csv';
    const v2 = buildExportGlossaryV2(glossaryRows, []);
    zip.file(jsonName, serializeGlossaryV2Json(v2));
    zip.file(csvName, serializeGlossaryCsv(glossaryRows, options.locale));
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipPrefix = options.locale === 'zh' ? 'DocVeil_脱敏导出' : 'DocVeil_Redacted';
  return {
    blob: zipBlob,
    filename: `${zipPrefix}_${formatTimestamp()}.zip`,
    exportedCount: readyItems.length,
    glossaryCount: options.includeGlossary ? glossaryRows.length : 0,
  };
}

export function buildRestoredDocxFilename(originalName: string, locale: Locale): string {
  const match = /^([\s\S]*?)(\.docx|\.md|\.markdown|\.txt)$/i.exec(originalName);
  const rawBase = match ? match[1] : originalName;
  const ext = match ? match[2].toLowerCase() : '.docx';
  const cleanedBase = rawBase.replace(/(?:_已脱敏|_redacted)$/i, '');
  const suffix = locale === 'zh' ? '_已还原' : '_restored';
  return `${cleanedBase}${suffix}${ext}`;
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
  });
}

/**
 * Generates either a single restored document (1 ready doc) or a single .zip archive
 * (2+ ready docs) with smart suffix replacement and archive name deduplication.
 */
export async function createRestoredDocxExportBundle(
  items: RestoreDocxItem[],
  options: DocxRestoreOptions & { locale: Locale },
): Promise<RestoredExportBundleResult> {
  const readyItems = items.filter((item) => isDocumentBatchItemReady(item));
  if (readyItems.length === 0) {
    throw new Error('No ready documents to export');
  }

  if (readyItems.length === 1) {
    const single = readyItems[0];
    const blob = await exportSingleRestoredBatchDoc(single, options);
    return {
      blob,
      filename: buildRestoredDocxFilename(single.name, options.locale),
      exportedCount: 1,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of readyItems) {
    const docBlob = await exportSingleRestoredBatchDoc(item, options);
    const outName = deduplicateZipEntryName(
      buildRestoredDocxFilename(item.name, options.locale),
      usedNames,
    );
    zip.file(outName, docBlob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipPrefix = options.locale === 'zh' ? 'DocVeil_还原导出' : 'DocVeil_Restored';
  return {
    blob: zipBlob,
    filename: `${zipPrefix}_${formatTimestamp()}.zip`,
    exportedCount: readyItems.length,
  };
}

export function buildRedactedSpreadsheetFilename(originalName: string, locale: Locale): string {
  const dotIdx = originalName.lastIndexOf('.');
  const base = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const ext = dotIdx > 0 ? originalName.slice(dotIdx).toLowerCase() : '.xlsx';
  const suffix = locale === 'zh' ? '_已脱敏' : '_redacted';
  return `${base}${suffix}${ext}`;
}

export function buildRestoredSpreadsheetFilename(originalName: string, locale: Locale): string {
  const dotIdx = originalName.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const ext = dotIdx > 0 ? originalName.slice(dotIdx).toLowerCase() : '.xlsx';
  const cleanedBase = rawBase.replace(/(?:_已脱敏|_redacted)$/i, '');
  const suffix = locale === 'zh' ? '_已还原' : '_restored';
  return `${cleanedBase}${suffix}${ext}`;
}

export async function createSpreadsheetExportBundle(
  items: Array<{
    buffer: ArrayBuffer;
    redactedFile: RedactedSpreadsheetFile;
  }>,
  glossaryRows: ExportGlossaryRow[],
  columnTransforms: ColumnTransformParam[],
  options: { includeGlossary: boolean; locale: Locale },
): Promise<ExportBundleResult> {
  if (items.length === 0) {
    throw new Error('No ready spreadsheet files to export');
  }

  if (items.length === 1 && !options.includeGlossary) {
    const single = items[0];
    const blob = await exportRedactedSpreadsheet(single.buffer, single.redactedFile);
    return {
      blob,
      filename: buildRedactedSpreadsheetFilename(single.redactedFile.fileName, options.locale),
      exportedCount: 1,
      glossaryCount: 0,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of items) {
    const fileBlob = await exportRedactedSpreadsheet(item.buffer, item.redactedFile);
    const outName = deduplicateZipEntryName(
      buildRedactedSpreadsheetFilename(item.redactedFile.fileName, options.locale),
      usedNames,
    );
    zip.file(outName, fileBlob);
  }

  if (options.includeGlossary) {
    const jsonName = options.locale === 'zh' ? '导出词表.json' : 'export-glossary.json';
    const csvName = options.locale === 'zh' ? '导出词表.csv' : 'export-glossary.csv';
    const v2 = buildExportGlossaryV2(glossaryRows, columnTransforms);
    zip.file(jsonName, serializeGlossaryV2Json(v2));
    zip.file(csvName, serializeGlossaryCsv(glossaryRows, options.locale));
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipPrefix = options.locale === 'zh' ? 'DocVeil_表格脱敏导出' : 'DocVeil_Spreadsheet_Redacted';
  return {
    blob: zipBlob,
    filename: `${zipPrefix}_${formatTimestamp()}.zip`,
    exportedCount: items.length,
    glossaryCount: options.includeGlossary ? glossaryRows.length : 0,
  };
}

export async function createRestoredSpreadsheetExportBundle(
  items: Array<{ name: string; buffer: ArrayBuffer }>,
  options: SpreadsheetRestoreOptions & {
    locale: Locale;
  },
): Promise<RestoredExportBundleResult> {
  if (items.length === 0) {
    throw new Error('No ready spreadsheet files to restore');
  }

  if (items.length === 1) {
    const single = items[0];
    const blob = await exportRestoredSpreadsheet(single.buffer, single.name, options);
    return {
      blob,
      filename: buildRestoredSpreadsheetFilename(single.name, options.locale),
      exportedCount: 1,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of items) {
    const fileBlob = await exportRestoredSpreadsheet(item.buffer, item.name, options);
    const outName = deduplicateZipEntryName(
      buildRestoredSpreadsheetFilename(item.name, options.locale),
      usedNames,
    );
    zip.file(outName, fileBlob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipPrefix = options.locale === 'zh' ? 'DocVeil_表格还原导出' : 'DocVeil_Spreadsheet_Restored';
  return {
    blob: zipBlob,
    filename: `${zipPrefix}_${formatTimestamp()}.zip`,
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
