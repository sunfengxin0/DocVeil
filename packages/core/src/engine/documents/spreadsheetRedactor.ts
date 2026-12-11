import { resolveConflicts } from '../merger';
import { colLettersToIndex } from './spreadsheetParser';
import {
  getPlaceholderPrefixFromPack,
  normalizeEntityKey,
  runRuleEngine,
  type RawDetection,
  type RuleEngineOptions,
} from '../rules';
import type { ExportGlossaryRow } from './exportBundle';
import type {
  CategoryId,
  ColumnTransformParam,
  MappingEntry,
  ParsedSpreadsheetFile,
  RulePack,
  SpreadsheetColumnConfig,
  SpreadsheetComment,
  SpreadsheetFormulaCell,
} from '../../types';

export interface SpreadsheetRedactionOptions {
  rulePack: RulePack;
  shufflePlaceholderOrder: boolean;
  /** Optional deterministic seed (primarily for testing) */
  shuffleSeed?: number;
  globalExportAsStaticValues: boolean;
  existingVaultEntries: MappingEntry[];
  existingCounters: Partial<Record<CategoryId, number>>;
  ruleOptions: RuleEngineOptions;
  /** Optional per-cell NER detections keyed by `${fileIndex}:${sheetIndex}:${row}:${col}` */
  nerDetectionsByCell?: Map<string, RawDetection[]>;
  /** Optional progress callback for large spreadsheets */
  onProgress?: (progress: { stage: 'scanning' | 'materializing'; percent: number }) => void;
}

export interface RedactedSpreadsheetFormula {
  row: number;
  col: number;
  ref: string;
  originalFormula: string;
  redactedFormula: string;
  redactedCachedValue: string;
  stripFormula: boolean;
  affectedByUpstream: boolean;
}

export interface RedactedSpreadsheetSheet {
  name: string;
  sheetIndex: number;
  sheetPath?: string;
  commentPath?: string;
  rows: string[][];
  comments: SpreadsheetComment[];
  formulas: RedactedSpreadsheetFormula[];
  affectedFormulaCount: number;
  exportAsStaticValues: boolean;
  formatPreservingCols: Record<number, boolean>;
}

export interface RedactedSpreadsheetFile {
  fileName: string;
  ext: 'xlsx' | 'csv';
  sheets: RedactedSpreadsheetSheet[];
}

export interface SpreadsheetBatchRedactionResult {
  redactedFiles: RedactedSpreadsheetFile[];
  glossaryRows: ExportGlossaryRow[];
  newEntriesCount: number;
  columnTransforms: ColumnTransformParam[];
  nextCounters: Partial<Record<CategoryId, number>>;
}

function createRng(seed?: number): () => number {
  if (seed === undefined) return () => Math.random();
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYatesShuffle<T>(arr: T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function parseNumericClean(raw: string): { num: number; decimals: number } | null {
  const trimmed = raw.trim().replace(/,/g, '');
  if (!trimmed || !/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  const dotIdx = trimmed.indexOf('.');
  const decimals = dotIdx >= 0 ? trimmed.length - dotIdx - 1 : 0;
  return { num, decimals };
}

function formatRoundedNumber(val: number, decimals: number): string {
  const factor = 10 ** decimals;
  const rounded = Math.round((val + Number.EPSILON) * factor) / factor;
  // Avoid "-0"
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return String(normalized);
}

const DATE_PARTS_RE = /^(\d{4})([-/.年])(\d{1,2})([-/.月])(\d{1,2})(日?)(\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;

function shiftDateString(raw: string, deltaDays: number): string | null {
  const trimmed = raw.trim();
  const m = DATE_PARTS_RE.exec(trimmed);
  if (m) {
    const year = parseInt(m[1], 10);
    const sep1 = m[2];
    const month = parseInt(m[3], 10);
    const sep2 = m[4];
    const day = parseInt(m[5], 10);
    const daySuffix = m[6] ?? '';
    const timePart = m[7] ?? '';

    const dt = new Date(Date.UTC(year, month - 1, day));
    if (Number.isNaN(dt.getTime())) return null;
    dt.setUTCDate(dt.getUTCDate() + deltaDays);

    const y = dt.getUTCFullYear();
    const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}${sep1}${mo}${sep2}${d}${daySuffix}${timePart}`;
  }

  // Excel serial date number (typically between 1 and 2958465)
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (Number.isFinite(serial) && serial >= 1 && serial <= 2958465) {
      const shifted = serial + deltaDays;
      return formatRoundedNumber(shifted, trimmed.includes('.') ? 6 : 0);
    }
  }
  return null;
}

export function applyColumnTransformValue(
  rawValue: string,
  param: ColumnTransformParam,
): string {
  const trimmed = rawValue.trim();
  if (!trimmed) return rawValue;

  if (param.kind === 'affine_number') {
    const parsed = parseNumericClean(trimmed);
    if (!parsed || param.a === undefined || param.b === undefined) return rawValue;
    const y = param.a * parsed.num + param.b;
    // Preserve high enough precision for exact round-trip inverse
    const outDecimals = Math.min(8, Math.max(param.decimals ?? parsed.decimals, 4));
    return formatRoundedNumber(y, outDecimals);
  }

  if (param.kind === 'date_shift' && param.deltaDays !== undefined) {
    return shiftDateString(trimmed, param.deltaDays) ?? rawValue;
  }

  return rawValue;
}

export function invertColumnTransformValue(
  transformedValue: string,
  param: ColumnTransformParam,
): string {
  const trimmed = transformedValue.trim();
  if (!trimmed) return transformedValue;

  if (param.kind === 'affine_number') {
    const parsed = parseNumericClean(trimmed);
    if (!parsed || param.a === undefined || param.b === undefined || param.a === 0) {
      return transformedValue;
    }
    const x = (parsed.num - param.b) / param.a;
    return formatRoundedNumber(x, param.decimals ?? 2);
  }

  if (param.kind === 'date_shift' && param.deltaDays !== undefined) {
    return shiftDateString(trimmed, -param.deltaDays) ?? transformedValue;
  }

  return transformedValue;
}

function getColumnKeyAndPrefix(
  col: SpreadsheetColumnConfig,
  rulePack: RulePack,
): { poolKey: string; prefix: string; category: CategoryId } {
  if (col.category === 'custom') {
    const prefix = (
      col.customPrefix ||
      col.semanticHeader ||
      rulePack.customPlaceholderPrefix
    ).trim();
    return { poolKey: `custom_prefix:${prefix}`, prefix, category: 'custom' };
  }
  const prefix =
    (col.customPrefix && col.customPrefix.trim()) ||
    getPlaceholderPrefixFromPack(col.category, rulePack);
  return { poolKey: `cat:${col.category}:${prefix}`, prefix, category: col.category };
}

function normalizeSpreadsheetKey(
  original: string,
  category: CategoryId,
  rulePack: RulePack,
  customPrefix?: string,
): string {
  if (category === 'custom' && customPrefix) {
    return `custom:${customPrefix}:${original.trim()}`;
  }
  return normalizeEntityKey(original, category, rulePack);
}

/**
 * Replaces double-quoted string literals inside an Excel formula <f> without touching
 * function names or cell references. Handles escaped "" inside Excel string literals.
 */
export function rewriteFormulaStringLiterals(
  formula: string,
  replacer: (literal: string) => string,
): string {
  if (!formula.includes('"')) return formula;
  return formula.replace(/"((?:[^"]|"")*)"/g, (full, inner: string) => {
    const unescaped = inner.replace(/""/g, '"');
    const replaced = replacer(unescaped);
    if (replaced === unescaped) return full;
    return `"${replaced.replace(/"/g, '""')}"`;
  });
}

export function extractFormulaStringLiterals(formula: string): string[] {
  if (!formula.includes('"')) return [];
  const literals: string[] = [];
  const re = /"((?:[^"]|"")*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(formula)) !== null) {
    literals.push(m[1].replace(/""/g, '"'));
  }
  return literals;
}

const FORMULA_REF_RE =
  /(?:'([^']+)'!|([A-Za-z0-9_\u4e00-\u9fa5]+)!)?(?:\$?([A-Z]{1,3})\$?\d+(?::\$?([A-Z]{1,3})\$?\d+)?|\$?([A-Z]{1,3}):\$?([A-Z]{1,3}))(?![A-Za-z0-9_(])/g;

function formulaReferencesRedactedColumn(
  formula: string,
  currentSheetName: string,
  redactedColsBySheet: Map<string, Set<number>>,
): boolean {
  if (!formula || redactedColsBySheet.size === 0) return false;
  const stripped = formula.replace(/"(?:[^"]|"")*"/g, '""');
  FORMULA_REF_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = FORMULA_REF_RE.exec(stripped)) !== null) {
    const sheetRef = (m[1] ?? m[2] ?? currentSheetName).replace(/''/g, "'");
    const redactedCols = redactedColsBySheet.get(sheetRef);
    if (!redactedCols || redactedCols.size === 0) continue;

    const startLetters = m[3] ?? m[5];
    const endLetters = m[4] ?? m[6] ?? startLetters;
    if (!startLetters) continue;
    const c1 = colLettersToIndex(startLetters);
    const c2 = colLettersToIndex(endLetters);
    const lo = Math.min(c1, c2);
    const hi = Math.max(c1, c2);
    for (let c = lo; c <= hi; c += 1) {
      if (redactedCols.has(c)) return true;
    }
  }
  return false;
}

function generateAffineParams(
  sampleNumbers: number[],
  maxDecimals: number,
  rng: () => number,
): { a: number; b: number; decimals: number } {
  // Choose positive scaling factor a away from 1 so ordering & linear trends are preserved
  const useLower = rng() < 0.5;
  const rawA = useLower ? 0.35 + rng() * 0.45 : 1.25 + rng() * 1.15;
  const a = Math.round(rawA * 10000) / 10000;

  // Estimate magnitude for b
  let scale = 100;
  if (sampleNumbers.length > 0) {
    const absVals = sampleNumbers.map(Math.abs).filter((n) => n > 0);
    if (absVals.length > 0) {
      absVals.sort((x, y) => x - y);
      scale = absVals[Math.floor(absVals.length / 2)];
    }
  }
  const rawB = (0.1 + rng() * 0.65) * scale;
  const b = Math.round(rawB * 100) / 100;
  return { a, b, decimals: Math.min(6, maxDecimals) };
}

function generateDateShiftDays(rng: () => number): number {
  const sign = rng() < 0.5 ? -1 : 1;
  const magnitude = 15 + Math.floor(rng() * 165); // 15..179 days
  return sign * magnitude;
}

export function redactSpreadsheetBatch(
  files: ParsedSpreadsheetFile[],
  options: SpreadsheetRedactionOptions,
): SpreadsheetBatchRedactionResult {
  const rng = createRng(options.shuffleSeed);
  const whitelistSet = new Set(
    options.ruleOptions.whitelist
      .map((w) => w.trim())
      .filter((w) => w.length > 0 && !w.startsWith('#')),
  );

  // Pre-seed lookup from existing Mapping Vault
  const existingByKey = new Map<string, MappingEntry>();
  const usedPlaceholders = new Set<string>();
  for (const entry of options.existingVaultEntries) {
    existingByKey.set(entry.normalizedKey, entry);
    usedPlaceholders.add(entry.placeholder);
  }

  // Track counters per category & per custom prefix pool
  const nextCounters: Partial<Record<CategoryId, number>> = { ...options.existingCounters };
  const customPoolCounters = new Map<string, number>();

  // Pending new unique items to allocate per pool (enables shuffle!)
  interface PendingItem {
    normalizedKey: string;
    original: string;
    category: CategoryId;
    prefix: string;
    poolKey: string;
  }
  const pendingByKey = new Map<string, PendingItem>();
  const pendingPools = new Map<string, PendingItem[]>();

  // Usage stats for Export Glossary
  const glossaryMap = new Map<
    string,
    {
      normalizedKey: string;
      original: string;
      category: CategoryId;
      count: number;
      sourceFiles: Set<string>;
    }
  >();

  const registerItem = (
    original: string,
    category: CategoryId,
    prefix: string,
    poolKey: string,
    customPrefix: string | undefined,
    fileName: string,
  ): string => {
    const normalizedKey = normalizeSpreadsheetKey(original, category, options.rulePack, customPrefix);

    const gExisting = glossaryMap.get(normalizedKey);
    if (gExisting) {
      gExisting.count += 1;
      gExisting.sourceFiles.add(fileName);
    } else {
      glossaryMap.set(normalizedKey, {
        normalizedKey,
        original,
        category,
        count: 1,
        sourceFiles: new Set([fileName]),
      });
    }

    if (!existingByKey.has(normalizedKey) && !pendingByKey.has(normalizedKey)) {
      const item: PendingItem = { normalizedKey, original, category, prefix, poolKey };
      pendingByKey.set(normalizedKey, item);
      let pool = pendingPools.get(poolKey);
      if (!pool) {
        pool = [];
        pendingPools.set(poolKey, pool);
      }
      pool.push(item);
    }
    return normalizedKey;
  };

  // Pre-compute shared Format-Preserving Transform params keyed by (semanticHeader, kind)
  const sharedTransformParams = new Map<string, ColumnTransformParam>();
  const columnTransforms: ColumnTransformParam[] = [];
  const sheetColTransformMap = new Map<string, ColumnTransformParam>();

  for (let fIdx = 0; fIdx < files.length; fIdx += 1) {
    const file = files[fIdx];
    for (let sIdx = 0; sIdx < file.sheets.length; sIdx += 1) {
      const sheet = file.sheets[sIdx];
      const dataStart = sheet.headerRegion.endRow >= 0 ? sheet.headerRegion.endRow + 1 : 0;

      for (const col of sheet.columns) {
        if (col.policy !== 'format_preserving') continue;
        const kind =
          col.transformKind ?? (col.detectedType === 'date' ? 'date_shift' : 'affine_number');
        const shareKey = `${col.semanticHeader}::${kind}`;
        let shared = sharedTransformParams.get(shareKey);

        if (!shared) {
          if (kind === 'affine_number') {
            const nums: number[] = [];
            let maxDec = 0;
            const limit = Math.min(sheet.rows.length, dataStart + 500);
            for (let r = dataStart; r < limit; r += 1) {
              const p = parseNumericClean(sheet.rows[r]?.[col.colIndex] ?? '');
              if (p) {
                nums.push(p.num);
                if (p.decimals > maxDec) maxDec = p.decimals;
              }
            }
            const { a, b, decimals } = generateAffineParams(nums, maxDec, rng);
            shared = {
              id: `tx-${fIdx}-${sIdx}-${col.colIndex}`,
              semanticHeader: col.semanticHeader,
              sheetName: sheet.name,
              colIndex: col.colIndex,
              kind: 'affine_number',
              a,
              b,
              decimals,
            };
          } else {
            shared = {
              id: `tx-${fIdx}-${sIdx}-${col.colIndex}`,
              semanticHeader: col.semanticHeader,
              sheetName: sheet.name,
              colIndex: col.colIndex,
              kind: 'date_shift',
              deltaDays: generateDateShiftDays(rng),
            };
          }
          sharedTransformParams.set(shareKey, shared);
        }

        const sheetParam: ColumnTransformParam = {
          ...shared,
          id: `tx-${fIdx}-${sIdx}-${col.colIndex}`,
          sheetName: sheet.name,
          colIndex: col.colIndex,
        };
        columnTransforms.push(sheetParam);
        sheetColTransformMap.set(`${fIdx}:${sIdx}:${col.colIndex}`, sheetParam);
      }
    }
  }

  // Pass 1: Collect all unique sensitive values across all files & sheets
  // Also cache content_scan detections per cell so we don't run regex twice!
  const contentScanCache = new Map<
    string,
    Array<{ start: number; end: number; normalizedKey: string }>
  >();

  let totalDataRows = 0;
  for (const file of files) {
    for (const sheet of file.sheets) {
      const ds = sheet.headerRegion.endRow >= 0 ? sheet.headerRegion.endRow + 1 : 0;
      totalDataRows += Math.max(0, sheet.rows.length - ds);
    }
  }
  const progressDenominator = Math.max(1, totalDataRows);
  let scannedRows = 0;
  options.onProgress?.({ stage: 'scanning', percent: 0 });

  for (let fIdx = 0; fIdx < files.length; fIdx += 1) {
    const file = files[fIdx];
    for (let sIdx = 0; sIdx < file.sheets.length; sIdx += 1) {
      const sheet = file.sheets[sIdx];
      const dataStart = sheet.headerRegion.endRow >= 0 ? sheet.headerRegion.endRow + 1 : 0;

      // Build column lookup arrays for fast inner loop
      const colConfigs = sheet.columns;
      const colMeta = colConfigs.map((col) => getColumnKeyAndPrefix(col, options.rulePack));

      for (let r = dataStart; r < sheet.rows.length; r += 1) {
        scannedRows += 1;
        if (scannedRows % 5000 === 0) {
          options.onProgress?.({
            stage: 'scanning',
            percent: Math.min(49, Math.round((scannedRows / progressDenominator) * 50)),
          });
        }
        const row = sheet.rows[r];
        if (!row) continue;
        for (let c = 0; c < colConfigs.length; c += 1) {
          const col = colConfigs[c];
          if (col.policy === 'keep' || col.policy === 'format_preserving') continue;
          const val = row[c];
          if (!val || !val.trim()) continue;

          if (col.policy === 'redact_column') {
            const meta = colMeta[c];
            registerItem(
              val.trim(),
              meta.category,
              meta.prefix,
              meta.poolKey,
              col.category === 'custom' ? meta.prefix : undefined,
              file.fileName,
            );
          } else if (col.policy === 'content_scan') {
            const ruleHits = runRuleEngine(val, options.ruleOptions, options.rulePack);
            const nerHits = options.nerDetectionsByCell?.get(`${fIdx}:${sIdx}:${r}:${c}`) ?? [];
            const rawHits = nerHits.length > 0 ? [...ruleHits, ...nerHits] : ruleHits;
            if (rawHits.length === 0) continue;
            const resolved = resolveConflicts(rawHits, whitelistSet);
            if (resolved.length === 0) continue;
            const cellSpans: Array<{ start: number; end: number; normalizedKey: string }> = [];
            for (const hit of resolved) {
              const prefix = getPlaceholderPrefixFromPack(hit.category, options.rulePack);
              const poolKey = `cat:${hit.category}:${prefix}`;
              const nk = registerItem(
                hit.original,
                hit.category,
                prefix,
                poolKey,
                undefined,
                file.fileName,
              );
              cellSpans.push({ start: hit.start, end: hit.end, normalizedKey: nk });
            }
            contentScanCache.set(`${fIdx}:${sIdx}:${r}:${c}`, cellSpans);
          }
        }
      }

      // Scan comments for rule hits
      for (const comment of sheet.comments) {
        const rawHits = runRuleEngine(comment.text, options.ruleOptions, options.rulePack);
        const resolved = resolveConflicts(rawHits, whitelistSet);
        for (const hit of resolved) {
          const prefix = getPlaceholderPrefixFromPack(hit.category, options.rulePack);
          const poolKey = `cat:${hit.category}:${prefix}`;
          registerItem(hit.original, hit.category, prefix, poolKey, undefined, file.fileName);
        }
      }

      // Scan formula <f> quoted string literals and <v> cached values (for keep/untyped cells)
      for (const fc of sheet.formulas) {
        for (const lit of extractFormulaStringLiterals(fc.formula)) {
          const rawHits = runRuleEngine(lit, options.ruleOptions, options.rulePack);
          const resolved = resolveConflicts(rawHits, whitelistSet);
          for (const hit of resolved) {
            const prefix = getPlaceholderPrefixFromPack(hit.category, options.rulePack);
            const poolKey = `cat:${hit.category}:${prefix}`;
            registerItem(hit.original, hit.category, prefix, poolKey, undefined, file.fileName);
          }
        }
        const colCfg = colConfigs[fc.col];
        if (fc.cachedValue && (!colCfg || colCfg.policy === 'keep')) {
          const rawHits = runRuleEngine(fc.cachedValue, options.ruleOptions, options.rulePack);
          const resolved = resolveConflicts(rawHits, whitelistSet);
          for (const hit of resolved) {
            const prefix = getPlaceholderPrefixFromPack(hit.category, options.rulePack);
            const poolKey = `cat:${hit.category}:${prefix}`;
            registerItem(hit.original, hit.category, prefix, poolKey, undefined, file.fileName);
          }
        }
      }
    }
  }
  options.onProgress?.({ stage: 'scanning', percent: 50 });

  // Allocate placeholders for every pending pool (with optional Fisher-Yates shuffle)
  const keyToPlaceholder = new Map<string, string>();
  for (const [key, entry] of existingByKey.entries()) {
    keyToPlaceholder.set(key, entry.placeholder);
  }

  for (const [poolKey, items] of pendingPools.entries()) {
    if (items.length === 0) continue;
    const sample = items[0];
    const isCustomPool = poolKey.startsWith('custom_prefix:');
    let baseCounter = isCustomPool
      ? (customPoolCounters.get(poolKey) ?? 0)
      : (nextCounters[sample.category] ?? 0);

    const indices: number[] = [];
    for (let i = 0; i < items.length; i += 1) {
      baseCounter += 1;
      while (usedPlaceholders.has(`[${sample.prefix}${baseCounter}]`)) {
        baseCounter += 1;
      }
      indices.push(baseCounter);
    }

    if (isCustomPool) {
      customPoolCounters.set(poolKey, baseCounter);
    } else {
      nextCounters[sample.category] = baseCounter;
    }

    const assignedIndices =
      options.shufflePlaceholderOrder && indices.length > 1
        ? fisherYatesShuffle(indices, rng)
        : indices;

    for (let i = 0; i < items.length; i += 1) {
      const placeholder = `[${items[i].prefix}${assignedIndices[i]}]`;
      keyToPlaceholder.set(items[i].normalizedKey, placeholder);
      usedPlaceholders.add(placeholder);
    }
  }

  // Build exact-original -> placeholder lookup for formula quoted literals and comments
  const originalToPlaceholder = new Map<string, string>();
  for (const [nk, placeholder] of keyToPlaceholder.entries()) {
    const orig =
      glossaryMap.get(nk)?.original ?? existingByKey.get(nk)?.original;
    if (orig && !originalToPlaceholder.has(orig)) {
      originalToPlaceholder.set(orig, placeholder);
    }
  }

  // Helper to replace text via rules + known originals (for comments and formula string literals)
  const redactFreeString = (text: string): string => {
    const direct = originalToPlaceholder.get(text.trim());
    if (direct) return direct;
    const rawHits = runRuleEngine(text, options.ruleOptions, options.rulePack);
    const resolved = resolveConflicts(rawHits, whitelistSet);
    if (resolved.length === 0) return text;
    let cursor = 0;
    let out = '';
    for (const hit of resolved) {
      if (hit.start < cursor) continue;
      const nk = normalizeEntityKey(hit.original, hit.category, options.rulePack);
      const ph = keyToPlaceholder.get(nk) ?? hit.original;
      out += text.slice(cursor, hit.start) + ph;
      cursor = hit.end;
    }
    return out + text.slice(cursor);
  };

  // Pass 2: Materialize redacted rows, comments, and formulas
  const redactedFiles: RedactedSpreadsheetFile[] = [];
  let materializedRows = 0;
  options.onProgress?.({ stage: 'materializing', percent: 50 });

  for (let fIdx = 0; fIdx < files.length; fIdx += 1) {
    const file = files[fIdx];
    const redactedColsBySheet = new Map<string, Set<number>>();
    for (const s of file.sheets) {
      const redactedCols = new Set<number>();
      for (const col of s.columns) {
        if (col.policy === 'redact_column') {
          redactedCols.add(col.colIndex);
        }
      }
      if (redactedCols.size > 0) {
        redactedColsBySheet.set(s.name, redactedCols);
      }
    }

    const redactedSheets: RedactedSpreadsheetSheet[] = [];

    for (let sIdx = 0; sIdx < file.sheets.length; sIdx += 1) {
      const sheet = file.sheets[sIdx];
      const dataStart = sheet.headerRegion.endRow >= 0 ? sheet.headerRegion.endRow + 1 : 0;
      const colConfigs = sheet.columns;
      const colMeta = colConfigs.map((col) => getColumnKeyAndPrefix(col, options.rulePack));

      const redactedRows: string[][] = new Array(sheet.rows.length);

      // Copy header rows verbatim
      for (let r = 0; r < Math.min(dataStart, sheet.rows.length); r += 1) {
        redactedRows[r] = [...(sheet.rows[r] ?? [])];
      }

      // Redact data rows
      for (let r = dataStart; r < sheet.rows.length; r += 1) {
        materializedRows += 1;
        if (materializedRows % 5000 === 0) {
          options.onProgress?.({
            stage: 'materializing',
            percent: Math.min(99, 50 + Math.round((materializedRows / progressDenominator) * 50)),
          });
        }
        const srcRow = sheet.rows[r] ?? [];
        const outRow = new Array<string>(srcRow.length);
        for (let c = 0; c < srcRow.length; c += 1) {
          const val = srcRow[c] ?? '';
          const col = colConfigs[c];
          if (!col || col.policy === 'keep' || !val) {
            outRow[c] = val;
            continue;
          }

          if (col.policy === 'redact_column') {
            const trimmed = val.trim();
            if (!trimmed) {
              outRow[c] = val;
            } else {
              const meta = colMeta[c];
              const nk = normalizeSpreadsheetKey(
                trimmed,
                meta.category,
                options.rulePack,
                col.category === 'custom' ? meta.prefix : undefined,
              );
              outRow[c] = keyToPlaceholder.get(nk) ?? val;
            }
          } else if (col.policy === 'format_preserving') {
            const tx = sheetColTransformMap.get(`${fIdx}:${sIdx}:${c}`);
            outRow[c] = tx ? applyColumnTransformValue(val, tx) : val;
          } else if (col.policy === 'content_scan') {
            const spans = contentScanCache.get(`${fIdx}:${sIdx}:${r}:${c}`);
            if (!spans || spans.length === 0) {
              outRow[c] = val;
            } else {
              let cursor = 0;
              let out = '';
              for (const sp of spans) {
                if (sp.start < cursor) continue;
                out += val.slice(cursor, sp.start) + (keyToPlaceholder.get(sp.normalizedKey) ?? val.slice(sp.start, sp.end));
                cursor = sp.end;
              }
              outRow[c] = out + val.slice(cursor);
            }
          } else {
            outRow[c] = val;
          }
        }
        redactedRows[r] = outRow;
      }

      // Redact comments
      const redactedComments: SpreadsheetComment[] = sheet.comments.map((cm) => ({
        ref: cm.ref,
        text: redactFreeString(cm.text),
      }));

      // Dual-channel formula handling: <f> quoted literals + <v> cached value
      const stripFormula = options.globalExportAsStaticValues || sheet.exportAsStaticValues;
      let affectedFormulaCount = 0;
      const redactedFormulas: RedactedSpreadsheetFormula[] = sheet.formulas.map(
        (fc: SpreadsheetFormulaCell) => {
          const redactedFormula = rewriteFormulaStringLiterals(fc.formula, redactFreeString);
          const cellVal = redactedRows[fc.row]?.[fc.col] ?? fc.cachedValue;
          const baseCachedValue =
            cellVal !== fc.cachedValue ? cellVal : redactFreeString(fc.cachedValue);

          const refsRedactedUpstream = formulaReferencesRedactedColumn(
            fc.formula,
            sheet.name,
            redactedColsBySheet,
          );
          const redactedCachedValue =
            refsRedactedUpstream && baseCachedValue === fc.cachedValue ? '' : baseCachedValue;

          const affectedByUpstream =
            redactedFormula !== fc.formula ||
            redactedCachedValue !== fc.cachedValue ||
            refsRedactedUpstream;
          if (affectedByUpstream) affectedFormulaCount += 1;

          // Keep preview row aligned with redacted cached value
          if (redactedRows[fc.row] && fc.col < redactedRows[fc.row].length) {
            redactedRows[fc.row][fc.col] = redactedCachedValue;
          }

          return {
            row: fc.row,
            col: fc.col,
            ref: fc.ref,
            originalFormula: fc.formula,
            redactedFormula,
            redactedCachedValue,
            stripFormula,
            affectedByUpstream,
          };
        },
      );

      const formatPreservingCols: Record<number, boolean> = {};
      for (const col of sheet.columns) {
        if (col.policy === 'format_preserving') {
          formatPreservingCols[col.colIndex] = true;
        }
      }

      redactedSheets.push({
        name: sheet.name,
        sheetIndex: sheet.sheetIndex,
        sheetPath: sheet.sheetPath,
        commentPath: sheet.commentPath,
        rows: redactedRows,
        comments: redactedComments,
        formulas: redactedFormulas,
        affectedFormulaCount,
        exportAsStaticValues: stripFormula,
        formatPreservingCols,
      });
    }

    redactedFiles.push({
      fileName: file.fileName,
      ext: file.ext,
      sheets: redactedSheets,
    });
  }
  options.onProgress?.({ stage: 'materializing', percent: 100 });

  // Build ExportGlossaryRow[]
  const glossaryRows: ExportGlossaryRow[] = [];
  for (const [nk, info] of glossaryMap.entries()) {
    const placeholder = keyToPlaceholder.get(nk);
    if (!placeholder) continue;
    glossaryRows.push({
      placeholder,
      original: info.original,
      normalizedKey: nk,
      category: info.category,
      count: info.count,
      sourceFiles: [...info.sourceFiles],
    });
  }

  glossaryRows.sort((a, b) => {
    if (a.category !== b.category) {
      return a.category < b.category ? -1 : 1;
    }
    if (a.placeholder.length !== b.placeholder.length) {
      return a.placeholder.length - b.placeholder.length;
    }
    return a.placeholder < b.placeholder ? -1 : a.placeholder > b.placeholder ? 1 : 0;
  });

  return {
    redactedFiles,
    glossaryRows,
    newEntriesCount: pendingByKey.size,
    columnTransforms,
    nextCounters,
  };
}
