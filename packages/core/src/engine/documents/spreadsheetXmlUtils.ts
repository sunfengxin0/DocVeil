import Papa from 'papaparse';
import type { CategoryId, RulePack, SpreadsheetComment } from '../../types';
import { compileRulePack } from '../rules/pack';

const DEFAULT_TEXT_ONLY_CATEGORIES = new Set<string>(['bank_card', 'passport', 'secret']);

/**
 * Determines whether a restored cell value should be written back as a native Excel number
 * (no leading zero unless "0" or "0.xxx", <= 15 significant digits, and not an identifier category).
 */
export function shouldWriteAsExcelNumber(
  value: string,
  category?: CategoryId,
  rulePack?: RulePack | null,
): boolean {
  if (category) {
    const textOnlySet = rulePack
      ? compileRulePack(rulePack).textOnlyCategories
      : DEFAULT_TEXT_ONLY_CATEGORIES;
    if (textOnlySet.has(category)) return false;
  }
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) return false;

  const unsigned = trimmed.replace(/^[+-]/, '');
  const [intPart, fracPart = ''] = unsigned.split('.');

  // Reject leading zero codes like "00123" or "012"
  if (intPart.length > 1 && intPart.startsWith('0')) return false;

  // Reject > 15 significant digits to prevent IEEE-754 precision loss / scientific notation
  const totalDigits = intPart.length + fracPart.length;
  if (totalDigits > 15) return false;

  return Number.isFinite(Number(trimmed));
}

export function encodeXmlTextContent(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildInlineStrBody(text: string): string {
  const preserve = /^\s|\s$/.test(text) ? ' xml:space="preserve"' : '';
  return `<is><t${preserve}>${encodeXmlTextContent(text)}</t></is>`;
}

export function stripTypeAttr(attrs: string): string {
  return attrs.replace(/\s+t="[^"]*"/g, '');
}

export function setTypeAttr(attrs: string, typeVal: string): string {
  const cleaned = stripTypeAttr(attrs);
  return `${cleaned} t="${typeVal}"`;
}

export function clearCoreMetadataXml(coreXml: string): string {
  return coreXml
    .replace(/<dc:creator(?:\s[^>]*)?>[\s\S]*?<\/dc:creator>/g, '<dc:creator></dc:creator>')
    .replace(
      /<cp:lastModifiedBy(?:\s[^>]*)?>[\s\S]*?<\/cp:lastModifiedBy>/g,
      '<cp:lastModifiedBy></cp:lastModifiedBy>',
    );
}

export function rewriteCommentsXml(
  commentsXml: string,
  comments: SpreadsheetComment[],
): string {
  const byRef = new Map(comments.map((c) => [c.ref, c.text]));
  return commentsXml.replace(
    /<comment(\s[^>]*)>([\s\S]*?)<\/comment>/g,
    (full, attrs: string, body: string) => {
      const refMatch = /\bref="([^"]+)"/.exec(attrs);
      if (!refMatch) return full;
      const nextText = byRef.get(refMatch[1]);
      if (nextText === undefined) return full;
      const escaped = encodeXmlTextContent(nextText);
      if (/<text[\s>]/.test(body)) {
        const nextBody = body.replace(
          /<text(?:\s[^>]*)?>[\s\S]*?<\/text>/,
          `<text><t xml:space="preserve">${escaped}</t></text>`,
        );
        return `<comment${attrs}>${nextBody}</comment>`;
      }
      return full;
    },
  );
}

export interface CellWriteDirective {
  value: string;
  asNumber: boolean;
  formula?: string;
  stripFormula?: boolean;
}

export function rewriteSheetXml(
  sheetXml: string,
  parseCellRefFn: (ref: string) => { row: number; col: number } | null,
  getDirective: (row: number, col: number, ref: string) => CellWriteDirective | null,
): string {
  const sheetDataStart = sheetXml.indexOf('<sheetData');
  const sheetDataEnd = sheetXml.indexOf('</sheetData>');
  if (sheetDataStart === -1 || sheetDataEnd === -1) return sheetXml;

  const before = sheetXml.slice(0, sheetDataStart);
  const sheetData = sheetXml.slice(sheetDataStart, sheetDataEnd);
  const after = sheetXml.slice(sheetDataEnd);

  const rewritten = sheetData.replace(
    /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
    (full, attrs: string, body: string | undefined) => {
      const refMatch = /\br="([A-Z]+\d+)"/.exec(attrs);
      if (!refMatch) return full;
      const ref = refMatch[1];
      const pos = parseCellRefFn(ref);
      if (!pos) return full;

      const directive = getDirective(pos.row, pos.col, ref);
      if (!directive) return full;

      const fMatch =
        body !== undefined
          ? /<f(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/f>)/.exec(body)
          : null;

      // Formula cell where we keep <f> structure & attributes (dual-channel: rewrite <f> + <v>)
      if (fMatch && !directive.stripFormula && directive.formula !== undefined) {
        const fAttrs = fMatch[1] ?? '';
        const keepSelfClosing = fMatch[0].endsWith('/>') && directive.formula === '';
        const nextF = keepSelfClosing
          ? `<f${fAttrs}/>`
          : `<f${fAttrs}>${encodeXmlTextContent(directive.formula)}</f>`;

        if (directive.value === '') {
          const nextAttrs = stripTypeAttr(attrs);
          return `<c${nextAttrs}>${nextF}</c>`;
        }

        const nextAttrs = directive.asNumber ? stripTypeAttr(attrs) : setTypeAttr(attrs, 'str');
        const nextV = `<v>${encodeXmlTextContent(directive.value)}</v>`;
        return `<c${nextAttrs}>${nextF}${nextV}</c>`;
      }

      // Value cell (or formula stripped to static value)
      if (directive.asNumber) {
        const nextAttrs = stripTypeAttr(attrs);
        return `<c${nextAttrs}><v>${encodeXmlTextContent(directive.value)}</v></c>`;
      }

      const nextAttrs = setTypeAttr(attrs, 'inlineStr');
      return `<c${nextAttrs}>${buildInlineStrBody(directive.value)}</c>`;
    },
  );

  return before + rewritten + after;
}

export function serializeRowsToBomCsv(rows: string[][]): Blob {
  const csvText = Papa.unparse(rows, { newline: '\r\n' });
  return new Blob(['\uFEFF', csvText], { type: 'text/csv;charset=utf-8' });
}
