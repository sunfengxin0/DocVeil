import JSZip from 'jszip';
import {
  parseCellRef,
  parseCsvBuffer,
  parseXlsxBuffer,
} from './spreadsheetParser';
import {
  invertColumnTransformValue,
  rewriteFormulaStringLiterals,
} from './spreadsheetRedactor';
import {
  rewriteCommentsXml,
  rewriteSheetXml,
  serializeRowsToBomCsv,
  shouldWriteAsExcelNumber,
} from './spreadsheetXmlUtils';
import {
  inferCategoryFromPlaceholder,
  type EffectiveRestoreEntry,
} from '../restore';
import { compileRulePack } from '../rules/pack';
import type {
  CategoryId,
  ColumnTransformParam,
  MappingEntry,
  ParsedSpreadsheetFile,
  RulePack,
  SpreadsheetComment,
} from '../../types';

export interface SpreadsheetRestoreOptions {
  entries: Array<MappingEntry | EffectiveRestoreEntry>;
  columnTransforms?: ColumnTransformParam[];
  disabledPlaceholders?: Record<string, boolean>;
  disabledCategories?: Record<string, boolean>;
  /** Disabled columns keyed by `${sheetName}::${colIndex}` */
  disabledColumns?: Record<string, boolean>;
  disabledTransformIds?: Record<string, boolean>;
  /** Manual rebinding for renamed columns: transformId -> { sheetName, colIndex } */
  transformBindings?: Record<string, { sheetName: string; colIndex: number }>;
  fullwidthCompat?: boolean;
  rulePack?: RulePack | null;
}

export interface SpreadsheetRestoreCategoryGroup {
  category: CategoryId;
  placeholderCount: number;
  occurrenceCount: number;
  placeholders: Array<{
    placeholder: string;
    original: string | null;
    matched: boolean;
    count: number;
  }>;
}

export interface SpreadsheetRestoreColumnSummary {
  sheetName: string;
  colIndex: number;
  semanticHeader: string;
  matchedCount: number;
  unmatchedCount: number;
  appliedTransform?: ColumnTransformParam;
}

export interface SpreadsheetRestoreAnalysis {
  categoryGroups: SpreadsheetRestoreCategoryGroup[];
  columnSummaries: SpreadsheetRestoreColumnSummary[];
  matchedTransformBindings: Record<string, { sheetName: string; colIndex: number } | null>;
  totalMatchedOccurrences: number;
  totalUnmatchedOccurrences: number;
}

const GENERIC_PLACEHOLDER_RE = /[\[【]([^\[\]【】\r\n]{1,40}?\d+)[\]】]/g;

function normalizePlaceholderToken(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('【') && trimmed.endsWith('】') && trimmed.length >= 2) {
    return `[${trimmed.slice(1, -1)}]`;
  }
  return trimmed;
}

function buildPlaceholderLookup(options: SpreadsheetRestoreOptions) {
  const map = new Map<string, { original: string; category: CategoryId }>();
  const disabledPh = options.disabledPlaceholders ?? {};
  const disabledCat = options.disabledCategories ?? {};

  for (const entry of options.entries) {
    const canonical = normalizePlaceholderToken(entry.placeholder);
    if (!canonical) continue;
    const category = entry.category ?? inferCategoryFromPlaceholder(canonical, options.rulePack);
    if (disabledPh[canonical] || disabledCat[category]) continue;
    map.set(canonical, { original: entry.original, category });
  }
  return map;
}

function replacePlaceholdersInText(
  text: string,
  lookup: Map<string, { original: string; category: CategoryId }>,
  fullwidthCompat: boolean,
): { text: string; changed: boolean; singleCategory?: CategoryId } {
  if (!text || (!text.includes('[') && (!fullwidthCompat || !text.includes('【')))) {
    return { text, changed: false };
  }

  // Fast path: exact full-cell match (99% of structured table cells!)
  const canonicalFull = fullwidthCompat ? normalizePlaceholderToken(text) : text.trim();
  const exact = lookup.get(canonicalFull);
  if (exact && (text === canonicalFull || (fullwidthCompat && text.trim() === text))) {
    return { text: exact.original, changed: true, singleCategory: exact.category };
  }

  // Embedded placeholders inside free-text cell
  let changed = false;
  let lastCategory: CategoryId | undefined;
  let replaceCount = 0;

  GENERIC_PLACEHOLDER_RE.lastIndex = 0;
  const out = text.replace(GENERIC_PLACEHOLDER_RE, (raw, inner: string) => {
    if (!fullwidthCompat && (raw.startsWith('【') || raw.endsWith('】'))) {
      return raw;
    }
    const canonical = `[${inner}]`;
    const hit = lookup.get(canonical);
    if (!hit) return raw;
    changed = true;
    replaceCount += 1;
    lastCategory = hit.category;
    return hit.original;
  });

  return {
    text: out,
    changed,
    singleCategory: replaceCount === 1 && out === lookup.get(canonicalFull)?.original ? lastCategory : undefined,
  };
}

export function resolveTransformBindings(
  parsed: ParsedSpreadsheetFile,
  transforms: ColumnTransformParam[],
  manualBindings: Record<string, { sheetName: string; colIndex: number }> = {},
): Record<string, { sheetName: string; colIndex: number } | null> {
  const result: Record<string, { sheetName: string; colIndex: number } | null> = {};

  for (const tx of transforms) {
    if (manualBindings[tx.id]) {
      result[tx.id] = manualBindings[tx.id];
      continue;
    }
    // Auto-match: exact sheetName + semanticHeader first, then any sheet with same semanticHeader
    let matched: { sheetName: string; colIndex: number } | null = null;
    for (const sheet of parsed.sheets) {
      if (tx.sheetName && sheet.name !== tx.sheetName) continue;
      const col = sheet.columns.find((c) => c.semanticHeader === tx.semanticHeader);
      if (col) {
        matched = { sheetName: sheet.name, colIndex: col.colIndex };
        break;
      }
    }
    if (!matched) {
      for (const sheet of parsed.sheets) {
        const col = sheet.columns.find((c) => c.semanticHeader === tx.semanticHeader);
        if (col) {
          matched = { sheetName: sheet.name, colIndex: col.colIndex };
          break;
        }
      }
    }
    result[tx.id] = matched;
  }

  return result;
}

function buildActiveTransformMap(
  parsed: ParsedSpreadsheetFile,
  options: SpreadsheetRestoreOptions,
  includeDisabledTransforms = false,
): {
  bindings: Record<string, { sheetName: string; colIndex: number } | null>;
  bySheetCol: Map<string, ColumnTransformParam>;
} {
  const transforms = options.columnTransforms ?? [];
  const disabledTransformIds = options.disabledTransformIds ?? {};
  const bindings = resolveTransformBindings(parsed, transforms, options.transformBindings);
  const bySheetCol = new Map<string, ColumnTransformParam>();

  for (const tx of transforms) {
    if (!includeDisabledTransforms && disabledTransformIds[tx.id]) continue;
    const binding = bindings[tx.id];
    if (binding) {
      bySheetCol.set(`${binding.sheetName}::${binding.colIndex}`, tx);
    }
  }

  return { bindings, bySheetCol };
}

/**
 * Analyzes a parsed redacted spreadsheet for the Restore page UI:
 * aggregates hits by category and by column, resolves auto-matched column transforms,
 * and surfaces unmatched placeholders without creating 100k individual DOM items.
 */
export function analyzeSpreadsheetRestore(
  parsed: ParsedSpreadsheetFile,
  options: SpreadsheetRestoreOptions,
): SpreadsheetRestoreAnalysis {
  const fullwidthCompat =
    options.fullwidthCompat ?? options.rulePack?.allowFullwidthBrackets ?? true;
  const builtinTagTestRe =
    options.rulePack && compileRulePack(options.rulePack).builtinTagPattern
      ? new RegExp(
          compileRulePack(options.rulePack).builtinTagPattern!.source,
          compileRulePack(options.rulePack).builtinTagPattern!.flags.replace('g', ''),
        )
      : null;
  const allEntriesMap = new Map<string, { original: string; category: CategoryId }>();
  for (const entry of options.entries) {
    const canonical = normalizePlaceholderToken(entry.placeholder);
    if (!canonical) continue;
    allEntriesMap.set(canonical, {
      original: entry.original,
      category: entry.category ?? inferCategoryFromPlaceholder(canonical, options.rulePack),
    });
  }

  const { bindings: matchedTransformBindings, bySheetCol: transformBySheetCol } =
    buildActiveTransformMap(parsed, options, true);

  const placeholderCounts = new Map<
    string,
    { original: string | null; category: CategoryId; matched: boolean; count: number }
  >();
  const columnSummaries: SpreadsheetRestoreColumnSummary[] = [];
  let totalMatchedOccurrences = 0;
  let totalUnmatchedOccurrences = 0;

  for (const sheet of parsed.sheets) {
    const dataStart = sheet.headerRegion.endRow >= 0 ? sheet.headerRegion.endRow + 1 : 0;
    const colMatched = new Array<number>(sheet.colCount).fill(0);
    const colUnmatched = new Array<number>(sheet.colCount).fill(0);

    for (let r = dataStart; r < sheet.rows.length; r += 1) {
      const row = sheet.rows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c += 1) {
        const val = row[c];
        if (!val || (!val.includes('[') && (!fullwidthCompat || !val.includes('【')))) continue;

        GENERIC_PLACEHOLDER_RE.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = GENERIC_PLACEHOLDER_RE.exec(val)) !== null) {
          const raw = m[0];
          if (!fullwidthCompat && (raw.startsWith('【') || raw.endsWith('】'))) continue;
          const canonical = `[${m[1]}]`;
          const hit = allEntriesMap.get(canonical);
          const matched = Boolean(hit);
          if (!matched && options.rulePack) {
            if (!builtinTagTestRe || !builtinTagTestRe.test(raw)) continue;
          }
          if (matched) {
            colMatched[c] += 1;
            totalMatchedOccurrences += 1;
          } else {
            colUnmatched[c] += 1;
            totalUnmatchedOccurrences += 1;
          }

          const existing = placeholderCounts.get(canonical);
          if (existing) {
            existing.count += 1;
          } else {
            placeholderCounts.set(canonical, {
              original: hit?.original ?? null,
              category: hit?.category ?? inferCategoryFromPlaceholder(canonical, options.rulePack),
              matched,
              count: 1,
            });
          }
        }
      }
    }

    for (let c = 0; c < sheet.columns.length; c += 1) {
      const col = sheet.columns[c];
      const appliedTransform = transformBySheetCol.get(`${sheet.name}::${col.colIndex}`);
      if (colMatched[c] > 0 || colUnmatched[c] > 0 || appliedTransform) {
        columnSummaries.push({
          sheetName: sheet.name,
          colIndex: col.colIndex,
          semanticHeader: col.semanticHeader,
          matchedCount: colMatched[c],
          unmatchedCount: colUnmatched[c],
          appliedTransform,
        });
      }
    }
  }

  const byCat = new Map<CategoryId, SpreadsheetRestoreCategoryGroup>();
  for (const [placeholder, info] of placeholderCounts.entries()) {
    let group = byCat.get(info.category);
    if (!group) {
      group = {
        category: info.category,
        placeholderCount: 0,
        occurrenceCount: 0,
        placeholders: [],
      };
      byCat.set(info.category, group);
    }
    group.placeholderCount += 1;
    group.occurrenceCount += info.count;
    group.placeholders.push({
      placeholder,
      original: info.original,
      matched: info.matched,
      count: info.count,
    });
  }

  const categoryGroups = [...byCat.values()].sort(
    (a, b) => b.occurrenceCount - a.occurrenceCount,
  );
  for (const g of categoryGroups) {
    g.placeholders.sort((a, b) => {
      if (a.matched !== b.matched) return a.matched ? 1 : -1;
      return b.count - a.count;
    });
  }

  return {
    categoryGroups,
    columnSummaries,
    matchedTransformBindings,
    totalMatchedOccurrences,
    totalUnmatchedOccurrences,
  };
}

/**
 * Computes restored preview rows for a parsed spreadsheet (used by both UI virtual table and CSV/XLSX export).
 */
export function restoreSpreadsheetPreviewRows(
  parsed: ParsedSpreadsheetFile,
  options: SpreadsheetRestoreOptions,
): Array<{
  sheetName: string;
  rows: string[][];
  cellCategories: Map<string, CategoryId>;
}> {
  const fullwidthCompat = options.fullwidthCompat ?? options.rulePack?.allowFullwidthBrackets ?? true;
  const lookup = buildPlaceholderLookup(options);
  const disabledColumns = options.disabledColumns ?? {};
  const { bySheetCol: activeTransformBySheetCol } = buildActiveTransformMap(parsed, options, false);

  return parsed.sheets.map((sheet) => {
    const dataStart = sheet.headerRegion.endRow >= 0 ? sheet.headerRegion.endRow + 1 : 0;
    const outRows: string[][] = new Array(sheet.rows.length);
    const cellCategories = new Map<string, CategoryId>();

    for (let r = 0; r < Math.min(dataStart, sheet.rows.length); r += 1) {
      outRows[r] = [...(sheet.rows[r] ?? [])];
    }

    for (let r = dataStart; r < sheet.rows.length; r += 1) {
      const srcRow = sheet.rows[r] ?? [];
      const outRow = new Array<string>(srcRow.length);
      for (let c = 0; c < srcRow.length; c += 1) {
        const val = srcRow[c] ?? '';
        const colKey = `${sheet.name}::${c}`;
        if (disabledColumns[colKey]) {
          outRow[c] = val;
          continue;
        }

        const tx = activeTransformBySheetCol.get(colKey);
        if (tx) {
          outRow[c] = invertColumnTransformValue(val, tx);
          if (tx.kind === 'affine_number') {
            cellCategories.set(`${r}:${c}`, 'amount');
          }
          continue;
        }

        const replaced = replacePlaceholdersInText(val, lookup, fullwidthCompat);
        outRow[c] = replaced.text;
        if (replaced.singleCategory) {
          cellCategories.set(`${r}:${c}`, replaced.singleCategory);
        }
      }
      outRows[r] = outRow;
    }

    return { sheetName: sheet.name, rows: outRows, cellCategories };
  });
}

/**
 * Exports a losslessly restored .xlsx or .csv file:
 * - Restores text placeholders & format-preserving columns
 * - Restores formula <f> quoted literals and <v> cached values (respecting disabledColumns)
 * - Restores comments
 * - Writes pure numbers (no leading 0, <= 15 digits, non-ID category) as native Excel numbers
 * - Keeps ID cards, mobile phones, bank cards, and leading-0 codes as inlineStr text
 * - Protects sharedStrings by writing modified cells as inlineStr/number without mutating sst
 */
export async function exportRestoredSpreadsheet(
  redactedBuffer: ArrayBuffer,
  fileName: string,
  options: SpreadsheetRestoreOptions,
): Promise<Blob> {
  const ext = fileName.split('.').pop()?.toLowerCase();
  const parsed =
    ext === 'csv'
      ? parseCsvBuffer(redactedBuffer, fileName, options.rulePack)
      : await parseXlsxBuffer(redactedBuffer, fileName, options.rulePack);

  const restoredSheets = restoreSpreadsheetPreviewRows(parsed, options);

  if (ext === 'csv') {
    return serializeRowsToBomCsv(restoredSheets[0]?.rows ?? []);
  }

  const fullwidthCompat = options.fullwidthCompat ?? options.rulePack?.allowFullwidthBrackets ?? true;
  const disabledColumns = options.disabledColumns ?? {};
  const lookup = buildPlaceholderLookup(options);
  const zip = await JSZip.loadAsync(redactedBuffer);

  for (let sIdx = 0; sIdx < parsed.sheets.length; sIdx += 1) {
    const oSheet = parsed.sheets[sIdx];
    const rSheet = restoredSheets[sIdx];
    if (!oSheet.sheetPath || !rSheet) continue;

    const sheetFile = zip.file(oSheet.sheetPath);
    if (!sheetFile) continue;
    const sheetXml = await sheetFile.async('string');

    const formulaByRef = new Map(oSheet.formulas.map((f) => [f.ref, f]));

    const updatedXml = rewriteSheetXml(sheetXml, parseCellRef, (row, col, ref) => {
      if (disabledColumns[`${oSheet.name}::${col}`]) {
        return null;
      }

      const fEntry = formulaByRef.get(ref);
      if (fEntry) {
        const nextFormula = rewriteFormulaStringLiterals(
          fEntry.formula,
          (lit) => replacePlaceholdersInText(lit, lookup, fullwidthCompat).text,
        );
        const nextCached = rSheet.rows[row]?.[col] ?? fEntry.cachedValue;
        const cat = rSheet.cellCategories.get(`${row}:${col}`);
        if (nextFormula === fEntry.formula && nextCached === fEntry.cachedValue) {
          return null;
        }
        return {
          value: nextCached,
          asNumber: shouldWriteAsExcelNumber(nextCached, cat, options.rulePack),
          formula: nextFormula,
          stripFormula: false,
        };
      }

      const origVal = oSheet.rows[row]?.[col] ?? '';
      const nextVal = rSheet.rows[row]?.[col] ?? '';
      if (nextVal === origVal) return null;

      const cat = rSheet.cellCategories.get(`${row}:${col}`);
      return {
        value: nextVal,
        asNumber: shouldWriteAsExcelNumber(nextVal, cat, options.rulePack),
      };
    });

    zip.file(oSheet.sheetPath, updatedXml);

    if (oSheet.commentPath && oSheet.comments.length > 0) {
      const commentFile = zip.file(oSheet.commentPath);
      if (commentFile) {
        const cXml = await commentFile.async('string');
        const restoredComments: SpreadsheetComment[] = oSheet.comments.map((cm) => ({
          ref: cm.ref,
          text: replacePlaceholdersInText(cm.text, lookup, fullwidthCompat).text,
        }));
        zip.file(oSheet.commentPath, rewriteCommentsXml(cXml, restoredComments));
      }
    }
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
