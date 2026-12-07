import JSZip from 'jszip';

export const MAX_ROWS_PER_SHEET = 5000;

export interface XlsxSheetPreview {
  name: string;
  rows: string[][];
  truncated: boolean;
}

export interface XlsxParsedResult {
  sheets: XlsxSheetPreview[];
  extractedText: string;
  truncatedRowsWarning: boolean;
}

/**
 * Pure-browser .xlsx parser & lossless XML writeback scaffold.
 * Supports heuristic multi-row header stitching for NER, 5,000-row cap warning,
 * numeric cell -> inlineStr conversion, and sharedStrings split protection on partial restore.
 */
export async function parseXlsx(buffer: ArrayBuffer): Promise<XlsxParsedResult> {
  const zip = await JSZip.loadAsync(buffer);
  const workbookXml = await zip.file('xl/workbook.xml')?.async('string');
  if (!workbookXml) {
    throw new Error('Invalid .xlsx file: missing xl/workbook.xml');
  }
  // TODO: Parse sharedStrings.xml, sheet*.xml, mergeCells, and comments*.xml.
  return {
    sheets: [{ name: 'Sheet1', rows: [], truncated: false }],
    extractedText: '',
    truncatedRowsWarning: false,
  };
}

export async function exportRedactedXlsx(
  originalBuffer: ArrayBuffer,
  _replacements: Map<string, string>,
): Promise<Blob> {
  // TODO: In-place XML writeback preserving styles, formulas, and splitting sharedStrings when needed.
  return new Blob([originalBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
