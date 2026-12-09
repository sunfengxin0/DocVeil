import JSZip from 'jszip';
import { parseCellRef, parseXlsxBuffer } from '@/engine/documents/spreadsheetParser';
import type {
  RedactedSpreadsheetFile,
  RedactedSpreadsheetFormula,
} from '@/engine/documents/spreadsheetRedactor';
import {
  clearCoreMetadataXml,
  rewriteCommentsXml,
  rewriteSheetXml,
  serializeRowsToBomCsv,
  shouldWriteAsExcelNumber,
} from '@/engine/documents/spreadsheetXmlUtils';

/**
 * Exports a redacted spreadsheet (.xlsx or .csv).
 * - .xlsx: preserves styles, column widths, merges, formula attributes, clears docProps/core.xml metadata,
 *   updates hidden sheets/rows/cols and comments, handles formulas dual-channel or strips <f>,
 *   and writes modified text cells as inlineStr to protect sharedStrings from collateral mutation.
 * - .csv: exports UTF-8 with BOM (\uFEFF) so Windows Excel opens cleanly.
 */
export async function exportRedactedSpreadsheet(
  originalBuffer: ArrayBuffer,
  redactedFile: RedactedSpreadsheetFile,
): Promise<Blob> {
  if (redactedFile.ext === 'csv') {
    const sheet = redactedFile.sheets[0];
    return serializeRowsToBomCsv(sheet?.rows ?? []);
  }

  const zip = await JSZip.loadAsync(originalBuffer);

  const coreFile = zip.file('docProps/core.xml');
  if (coreFile) {
    const coreXml = await coreFile.async('string');
    zip.file('docProps/core.xml', clearCoreMetadataXml(coreXml));
  }

  const origParsed = await parseXlsxBuffer(originalBuffer, redactedFile.fileName);

  for (let sIdx = 0; sIdx < redactedFile.sheets.length; sIdx += 1) {
    const rSheet = redactedFile.sheets[sIdx];
    const oSheet = origParsed.sheets[sIdx];
    if (!rSheet.sheetPath) continue;

    const sheetFile = zip.file(rSheet.sheetPath);
    if (!sheetFile) continue;
    const sheetXml = await sheetFile.async('string');

    const formulaByRef = new Map<string, RedactedSpreadsheetFormula>();
    for (const f of rSheet.formulas) {
      formulaByRef.set(f.ref, f);
    }

    const updatedXml = rewriteSheetXml(sheetXml, parseCellRef, (row, col, ref) => {
      const fEntry = formulaByRef.get(ref);
      if (fEntry) {
        const isNum = shouldWriteAsExcelNumber(fEntry.redactedCachedValue);
        return {
          value: fEntry.redactedCachedValue,
          asNumber: isNum,
          formula: fEntry.redactedFormula,
          stripFormula: fEntry.stripFormula,
        };
      }

      const origVal = oSheet?.rows[row]?.[col] ?? '';
      const nextVal = rSheet.rows[row]?.[col] ?? '';
      if (nextVal === origVal) return null;

      const isFormatPreservingNum =
        Boolean(rSheet.formatPreservingCols?.[col]) && shouldWriteAsExcelNumber(nextVal);
      return {
        value: nextVal,
        asNumber: isFormatPreservingNum,
      };
    });

    zip.file(rSheet.sheetPath, updatedXml);

    if (rSheet.commentPath && rSheet.comments.length > 0) {
      const commentFile = zip.file(rSheet.commentPath);
      if (commentFile) {
        const cXml = await commentFile.async('string');
        zip.file(rSheet.commentPath, rewriteCommentsXml(cXml, rSheet.comments));
      }
    }
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
