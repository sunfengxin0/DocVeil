import JSZip from 'jszip';
import Papa from 'papaparse';
import {
  detectHeaderRegion,
  inferColumnPolicies,
} from './spreadsheetPolicy';
import type {
  ParsedSpreadsheetFile,
  ParsedSpreadsheetSheet,
  RulePack,
  SpreadsheetComment,
  SpreadsheetFormulaCell,
  SpreadsheetMergeRange,
} from '../../types';

const XML_ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

export function decodeXmlEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return String.fromCodePoint(parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith('#')) {
      return String.fromCodePoint(parseInt(entity.slice(1), 10));
    }
    return XML_ENTITY_MAP[entity] ?? `&${entity};`;
  });
}

export function encodeXmlEntities(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function colIndexToLetters(colIndex: number): string {
  let n = colIndex + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

export function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) return null;
  return {
    col: colLettersToIndex(m[1]),
    row: parseInt(m[2], 10) - 1,
  };
}

function getAttr(tagAttrs: string, name: string): string | undefined {
  const re = new RegExp(`(?:^|\\s)${name}="([^"]*)"`);
  const m = re.exec(tagAttrs);
  return m ? decodeXmlEntities(m[1]) : undefined;
}

/**
 * Decodes CSV bytes supporting UTF-8 BOM, strict UTF-8, and GBK / GB18030 fallback.
 */
export function decodeCsvBytes(buffer: ArrayBuffer): {
  text: string;
  encoding: 'utf-8' | 'utf-8-bom' | 'gbk';
} {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const text = new TextDecoder('utf-8').decode(bytes.subarray(3));
    return { text, encoding: 'utf-8-bom' };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text, encoding: 'utf-8' };
  } catch {
    const text = new TextDecoder('gb18030').decode(bytes);
    return { text, encoding: 'gbk' };
  }
}

export function parseCsvBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  rulePack?: RulePack | null,
): ParsedSpreadsheetFile {
  const { text, encoding } = decodeCsvBytes(buffer);
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: 'greedy',
  });

  const rows: string[][] = parsed.data.map((row) =>
    Array.isArray(row) ? row.map((cell) => (cell == null ? '' : String(cell))) : [],
  );
  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const headerRegion = detectHeaderRegion(rows, []);
  const columns = inferColumnPolicies(rows, [], headerRegion, colCount, {}, {}, rulePack);

  const sheet: ParsedSpreadsheetSheet = {
    name: fileName.replace(/\.csv$/i, '') || 'Sheet1',
    sheetIndex: 0,
    hidden: false,
    hiddenRows: [],
    hiddenCols: [],
    merges: [],
    rows,
    rowCount: rows.length,
    colCount,
    headerRegion,
    columns,
    formulas: [],
    comments: [],
    dateColumnsHint: {},
    exportAsStaticValues: false,
  };

  return {
    fileName,
    ext: 'csv',
    encoding,
    sheets: [sheet],
    totalRows: rows.length,
  };
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const siRe = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRe.exec(xml)) !== null) {
    const inner = siMatch[1];
    let combined = '';
    tRe.lastIndex = 0;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRe.exec(inner)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }
  return strings;
}

const BUILTIN_DATE_NUM_FMTS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function isDateFormatCode(code: string): boolean {
  const cleaned = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '');
  return /[ymd]/i.test(cleaned) && !/[#0]/.test(cleaned);
}

function parseDateStyleIndices(stylesXml: string | undefined): Set<number> {
  const dateStyleIndices = new Set<number>();
  if (!stylesXml) return dateStyleIndices;

  const customDateFmtIds = new Set<number>();
  const numFmtRe = /<numFmt\s([^>]*?)\/>/g;
  let m: RegExpExecArray | null;
  while ((m = numFmtRe.exec(stylesXml)) !== null) {
    const idStr = getAttr(m[1], 'numFmtId');
    const code = getAttr(m[1], 'formatCode');
    if (idStr && code && isDateFormatCode(code)) {
      customDateFmtIds.add(parseInt(idStr, 10));
    }
  }

  const cellXfsMatch = /<cellXfs(?:\s[^>]*)?>([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!cellXfsMatch) return dateStyleIndices;

  const xfRe = /<xf\s([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g;
  let idx = 0;
  while ((m = xfRe.exec(cellXfsMatch[1])) !== null) {
    const numFmtIdStr = getAttr(m[1], 'numFmtId');
    if (numFmtIdStr) {
      const id = parseInt(numFmtIdStr, 10);
      if (BUILTIN_DATE_NUM_FMTS.has(id) || customDateFmtIds.has(id)) {
        dateStyleIndices.add(idx);
      }
    }
    idx += 1;
  }

  return dateStyleIndices;
}

function parseCommentsXml(xml: string | undefined): SpreadsheetComment[] {
  if (!xml) return [];
  const comments: SpreadsheetComment[] = [];
  const commentRe = /<comment\s([^>]*)>([\s\S]*?)<\/comment>/g;
  const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  while ((m = commentRe.exec(xml)) !== null) {
    const ref = getAttr(m[1], 'ref') ?? '';
    let text = '';
    tRe.lastIndex = 0;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(m[2])) !== null) {
      text += decodeXmlEntities(tm[1]);
    }
    if (ref && text) {
      comments.push({ ref, text });
    }
  }
  return comments;
}

function resolveZipPath(baseDir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = [...baseDir.split('/').filter(Boolean), ...target.split('/')];
  const resolved: string[] = [];
  for (const part of parts) {
    if (part === '.' || part === '') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.join('/');
}

function parseRelsMap(relsXml: string | undefined): Map<string, { target: string; type: string }> {
  const map = new Map<string, { target: string; type: string }>();
  if (!relsXml) return map;
  const relRe = /<Relationship\s([^>]*?)\/>/g;
  let m: RegExpExecArray | null;
  while ((m = relRe.exec(relsXml)) !== null) {
    const id = getAttr(m[1], 'Id');
    const target = getAttr(m[1], 'Target');
    const type = getAttr(m[1], 'Type') ?? '';
    if (id && target) {
      map.set(id, { target, type });
    }
  }
  return map;
}

/**
 * Fast, zero-truncation OOXML (.xlsx) parser supporting 100,000+ rows,
 * multi-sheet, hidden sheets/rows/cols, merged cells, formulas, date styles, and comments.
 */
export async function parseXlsxBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  rulePack?: RulePack | null,
): Promise<ParsedSpreadsheetFile> {
  const zip = await JSZip.loadAsync(buffer);
  const workbookXml = await zip.file('xl/workbook.xml')?.async('string');
  if (!workbookXml) {
    throw new Error('Invalid .xlsx file: missing xl/workbook.xml');
  }

  const [workbookRelsXml, sharedStringsXml, stylesXml] = await Promise.all([
    zip.file('xl/_rels/workbook.xml.rels')?.async('string'),
    zip.file('xl/sharedStrings.xml')?.async('string'),
    zip.file('xl/styles.xml')?.async('string'),
  ]);

  const wbRels = parseRelsMap(workbookRelsXml);
  const sharedStrings = parseSharedStrings(sharedStringsXml);
  const dateStyleIndices = parseDateStyleIndices(stylesXml);

  // Extract sheet entries from xl/workbook.xml
  const sheetDefs: Array<{ name: string; rId: string; hidden: boolean }> = [];
  const sheetTagRe = /<sheet\s([^>]*?)\/>/g;
  let sm: RegExpExecArray | null;
  while ((sm = sheetTagRe.exec(workbookXml)) !== null) {
    const name = getAttr(sm[1], 'name') ?? `Sheet${sheetDefs.length + 1}`;
    const rId = getAttr(sm[1], 'r:id') ?? '';
    const state = getAttr(sm[1], 'state');
    sheetDefs.push({
      name,
      rId,
      hidden: state === 'hidden' || state === 'veryHidden',
    });
  }

  const sheets: ParsedSpreadsheetSheet[] = [];
  let totalRows = 0;

  for (let sheetIndex = 0; sheetIndex < sheetDefs.length; sheetIndex += 1) {
    const def = sheetDefs[sheetIndex];
    const rel = wbRels.get(def.rId);
    const sheetPath = rel
      ? resolveZipPath('xl', rel.target)
      : `xl/worksheets/sheet${sheetIndex + 1}.xml`;

    const sheetXml = await zip.file(sheetPath)?.async('string');
    if (!sheetXml) continue;

    // Resolve comments path via worksheet rels
    const sheetFileName = sheetPath.split('/').pop() ?? '';
    const sheetDir = sheetPath.slice(0, sheetPath.lastIndexOf('/'));
    const sheetRelsPath = `${sheetDir}/_rels/${sheetFileName}.rels`;
    const sheetRelsXml = await zip.file(sheetRelsPath)?.async('string');
    const sheetRels = parseRelsMap(sheetRelsXml);
    let commentPath: string | undefined;
    for (const info of sheetRels.values()) {
      if (info.type.includes('/comments') || info.target.includes('comments')) {
        commentPath = resolveZipPath(sheetDir, info.target);
        break;
      }
    }
    const commentsXml = commentPath ? await zip.file(commentPath)?.async('string') : undefined;
    const comments = parseCommentsXml(commentsXml);

    // Hidden columns
    const hiddenCols: number[] = [];
    const colRe = /<col\s([^>]*?)\/>/g;
    let cm: RegExpExecArray | null;
    while ((cm = colRe.exec(sheetXml)) !== null) {
      const hiddenAttr = getAttr(cm[1], 'hidden');
      if (hiddenAttr === '1' || hiddenAttr === 'true') {
        const min = parseInt(getAttr(cm[1], 'min') ?? '0', 10);
        const max = parseInt(getAttr(cm[1], 'max') ?? '0', 10);
        for (let c = min - 1; c < max; c += 1) {
          if (c >= 0) hiddenCols.push(c);
        }
      }
    }

    // Merge ranges
    const merges: SpreadsheetMergeRange[] = [];
    const mergeRe = /<mergeCell\s[^>]*ref="([A-Z]+\d+):([A-Z]+\d+)"[^>]*\/>/g;
    let mm: RegExpExecArray | null;
    while ((mm = mergeRe.exec(sheetXml)) !== null) {
      const start = parseCellRef(mm[1]);
      const end = parseCellRef(mm[2]);
      if (start && end) {
        merges.push({
          startRow: start.row,
          startCol: start.col,
          endRow: end.row,
          endCol: end.col,
        });
      }
    }

    // Parse rows and cells via fast streaming scan of <sheetData>...</sheetData>
    const rows: string[][] = [];
    const hiddenRows: number[] = [];
    const formulas: SpreadsheetFormulaCell[] = [];
    const dateColHits: Record<number, number> = {};
    let maxColCount = 0;

    const sheetDataStart = sheetXml.indexOf('<sheetData');
    const sheetDataEnd = sheetXml.indexOf('</sheetData>');
    if (sheetDataStart !== -1 && sheetDataEnd !== -1) {
      const sheetData = sheetXml.slice(sheetDataStart, sheetDataEnd);
      const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
      const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      const fTagRe = /<f(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/f>)/;
      const vTagRe = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/;
      const tTagRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;

      let rm: RegExpExecArray | null;
      let autoRowIdx = 0;
      while ((rm = rowRe.exec(sheetData)) !== null) {
        const rowAttrs = rm[1];
        const rowBody = rm[2];
        const rAttr = getAttr(rowAttrs, 'r');
        const rowIdx = rAttr ? parseInt(rAttr, 10) - 1 : autoRowIdx;
        autoRowIdx = rowIdx + 1;

        if (rowAttrs.includes('hidden="1"') || rowAttrs.includes('hidden="true"')) {
          hiddenRows.push(rowIdx);
        }

        while (rows.length <= rowIdx) {
          rows.push([]);
        }
        const rowArr = rows[rowIdx];

        cellRe.lastIndex = 0;
        let cellMatch: RegExpExecArray | null;
        let autoColIdx = 0;
        while ((cellMatch = cellRe.exec(rowBody)) !== null) {
          const cAttrs = cellMatch[1];
          const cBody = cellMatch[2] ?? '';
          const ref = getAttr(cAttrs, 'r');
          const parsedRef = ref ? parseCellRef(ref) : null;
          const colIdx = parsedRef ? parsedRef.col : autoColIdx;
          autoColIdx = colIdx + 1;

          if (colIdx + 1 > maxColCount) maxColCount = colIdx + 1;
          while (rowArr.length <= colIdx) rowArr.push('');

          if (!cBody) continue;

          const type = getAttr(cAttrs, 't');
          const styleAttr = getAttr(cAttrs, 's');
          const styleIdx = styleAttr ? parseInt(styleAttr, 10) : -1;

          let value = '';
          if (type === 's') {
            const vm = vTagRe.exec(cBody);
            if (vm) {
              const ssIdx = parseInt(vm[1], 10);
              value = sharedStrings[ssIdx] ?? '';
            }
          } else if (type === 'inlineStr') {
            tTagRe.lastIndex = 0;
            let tm: RegExpExecArray | null;
            while ((tm = tTagRe.exec(cBody)) !== null) {
              value += decodeXmlEntities(tm[1]);
            }
          } else {
            const vm = vTagRe.exec(cBody);
            if (vm) {
              value = decodeXmlEntities(vm[1]);
            }
          }

          const fm = fTagRe.exec(cBody);
          if (fm) {
            const formula = decodeXmlEntities(fm[1] ?? '');
            formulas.push({
              row: rowIdx,
              col: colIdx,
              ref: ref ?? `${colIndexToLetters(colIdx)}${rowIdx + 1}`,
              formula,
              cachedValue: value,
              cellType: type,
            });
          }

          if (styleIdx >= 0 && dateStyleIndices.has(styleIdx) && value !== '') {
            dateColHits[colIdx] = (dateColHits[colIdx] ?? 0) + 1;
          }

          rowArr[colIdx] = value;
        }
      }
    }

    // Pad rows to uniform colCount lazily only where needed (or keep compact)
    const dateColumnsHint: Record<number, boolean> = {};
    for (const [colStr, count] of Object.entries(dateColHits)) {
      if (count >= 1) dateColumnsHint[Number(colStr)] = true;
    }

    const headerRegion = detectHeaderRegion(rows, merges);
    const columns = inferColumnPolicies(
      rows,
      merges,
      headerRegion,
      maxColCount,
      dateColumnsHint,
      {},
      rulePack,
    );

    sheets.push({
      name: def.name,
      sheetIndex,
      sheetPath,
      commentPath,
      hidden: def.hidden,
      hiddenRows,
      hiddenCols,
      merges,
      rows,
      rowCount: rows.length,
      colCount: maxColCount,
      headerRegion,
      columns,
      formulas,
      comments,
      dateColumnsHint,
      exportAsStaticValues: false,
    });
    totalRows += rows.length;
  }

  return {
    fileName,
    ext: 'xlsx',
    sheets,
    totalRows,
  };
}
