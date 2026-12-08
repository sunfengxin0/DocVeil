import JSZip from 'jszip';
import {
  exportRedactedDocx,
  exportRestoredDocx,
  type DocxRestoreOptions,
} from '@/engine/documents/docxProcessor';
import { RULE_DEFINITIONS } from '@/i18n/messages';
import type {
  DocxBatchItem,
  EntityCategory,
  Locale,
  MappingEntry,
  RestoreDocxItem,
} from '@/types';

export interface ExportGlossaryRow {
  placeholder: string;
  original: string;
  normalizedKey: string;
  category: EntityCategory;
  count: number;
  sourceFiles: string[];
}

function getCategoryDisplay(category: EntityCategory, locale: Locale): string {
  if (category === 'custom') return locale === 'zh' ? '自定义敏感词' : 'Custom Term';
  const found = RULE_DEFINITIONS.find((r) => r.key === category);
  return found ? (locale === 'zh' ? found.zhLabel : found.enLabel) : category;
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
  const base = originalName.replace(/\.docx$/i, '');
  const suffix = locale === 'zh' ? '_已脱敏' : '_redacted';
  return `${base}${suffix}.docx`;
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

/**
 * Serializes the Export Glossary into DocVeil's MappingEntry[] JSON format
 * (directly importable into the Restore page / Mapping Vault).
 */
export function serializeGlossaryJson(rows: ExportGlossaryRow[]): string {
  const now = Date.now();
  const entries: MappingEntry[] = rows.map((row, idx) => ({
    id: `export-${now}-${idx}`,
    original: row.original,
    normalizedKey: row.normalizedKey,
    placeholder: row.placeholder,
    category: row.category,
    createdAt: now,
  }));
  return JSON.stringify(entries, null, 2);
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
        getCategoryDisplay(row.category, locale),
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
export async function createDocxExportBundle(
  items: DocxBatchItem[],
  options: { includeGlossary: boolean; locale: Locale },
): Promise<ExportBundleResult> {
  const readyItems = items.filter((item) => item.parsed !== null && item.status !== 'error');
  if (readyItems.length === 0) {
    throw new Error('No ready .docx documents to export');
  }

  const glossaryRows = buildExportGlossary(readyItems);

  // Single file without glossary -> direct .docx download
  if (readyItems.length === 1 && !options.includeGlossary) {
    const single = readyItems[0];
    const blob = await exportRedactedDocx(single.buffer, single.parsed!, single.spans);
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
    const docxBlob = await exportRedactedDocx(item.buffer, item.parsed!, item.spans);
    let outName = buildRedactedDocxFilename(item.name, options.locale);
    if (usedNames.has(outName)) {
      const base = outName.replace(/\.docx$/i, '');
      let n = 2;
      while (usedNames.has(`${base}_${n}.docx`)) n += 1;
      outName = `${base}_${n}.docx`;
    }
    usedNames.add(outName);
    zip.file(outName, docxBlob);
  }

  if (options.includeGlossary) {
    const jsonName = options.locale === 'zh' ? '导出词表.json' : 'export-glossary.json';
    const csvName = options.locale === 'zh' ? '导出词表.csv' : 'export-glossary.csv';
    zip.file(jsonName, serializeGlossaryJson(glossaryRows));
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
  const cleanedBase = originalName
    .replace(/\.docx$/i, '')
    .replace(/(?:_已脱敏|_redacted)$/i, '');
  const suffix = locale === 'zh' ? '_已还原' : '_restored';
  return `${cleanedBase}${suffix}.docx`;
}

export interface RestoredExportBundleResult {
  blob: Blob;
  filename: string;
  exportedCount: number;
}

/**
 * Generates either a single restored .docx (1 ready doc) or a single .zip archive
 * (2+ ready docs) with smart suffix replacement and archive name deduplication.
 */
export async function createRestoredDocxExportBundle(
  items: RestoreDocxItem[],
  options: DocxRestoreOptions & { locale: Locale },
): Promise<RestoredExportBundleResult> {
  const readyItems = items.filter((item) => item.parsed !== null && item.status !== 'error');
  if (readyItems.length === 0) {
    throw new Error('No ready .docx documents to export');
  }

  if (readyItems.length === 1) {
    const single = readyItems[0];
    const blob = await exportRestoredDocx(single.buffer, single.parsed!, options);
    return {
      blob,
      filename: buildRestoredDocxFilename(single.name, options.locale),
      exportedCount: 1,
    };
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of readyItems) {
    const docxBlob = await exportRestoredDocx(item.buffer, item.parsed!, options);
    let outName = buildRestoredDocxFilename(item.name, options.locale);
    if (usedNames.has(outName)) {
      const base = outName.replace(/\.docx$/i, '');
      let n = 2;
      while (usedNames.has(`${base}_${n}.docx`)) n += 1;
      outName = `${base}_${n}.docx`;
    }
    usedNames.add(outName);
    zip.file(outName, docxBlob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipPrefix = options.locale === 'zh' ? 'DocVeil_还原导出' : 'DocVeil_Restored';
  return {
    blob: zipBlob,
    filename: `${zipPrefix}_${formatTimestamp()}.zip`,
    exportedCount: readyItems.length,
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
