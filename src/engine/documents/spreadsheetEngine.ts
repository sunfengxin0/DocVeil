import { parseCsvBuffer, parseXlsxBuffer } from '@/engine/documents/spreadsheetParser';
import { recalculateSheetColumns } from '@/engine/documents/spreadsheetPolicy';
import {
  applyColumnTransformValue,
  invertColumnTransformValue,
  redactSpreadsheetBatch,
  rewriteFormulaStringLiterals,
  type RedactedSpreadsheetFile,
  type RedactedSpreadsheetFormula,
  type RedactedSpreadsheetSheet,
  type SpreadsheetBatchRedactionResult,
  type SpreadsheetRedactionOptions,
} from '@/engine/documents/spreadsheetRedactor';
import { exportRedactedSpreadsheet } from '@/engine/documents/spreadsheetExport';
import {
  analyzeSpreadsheetRestore,
  exportRestoredSpreadsheet,
  resolveTransformBindings,
  restoreSpreadsheetPreviewRows,
  type SpreadsheetRestoreAnalysis,
  type SpreadsheetRestoreCategoryGroup,
  type SpreadsheetRestoreColumnSummary,
  type SpreadsheetRestoreOptions,
} from '@/engine/documents/spreadsheetRestore';
import {
  serializeRowsToBomCsv,
  shouldWriteAsExcelNumber,
} from '@/engine/documents/spreadsheetXmlUtils';
import type { HeaderRegion, ParsedSpreadsheetFile, ParsedSpreadsheetSheet } from '@/types';

export {
  analyzeSpreadsheetRestore,
  applyColumnTransformValue,
  exportRedactedSpreadsheet,
  exportRestoredSpreadsheet,
  invertColumnTransformValue,
  redactSpreadsheetBatch,
  resolveTransformBindings,
  restoreSpreadsheetPreviewRows,
  rewriteFormulaStringLiterals,
  serializeRowsToBomCsv,
  shouldWriteAsExcelNumber,
  type RedactedSpreadsheetFile,
  type RedactedSpreadsheetFormula,
  type RedactedSpreadsheetSheet,
  type SpreadsheetBatchRedactionResult,
  type SpreadsheetRedactionOptions,
  type SpreadsheetRestoreAnalysis,
  type SpreadsheetRestoreCategoryGroup,
  type SpreadsheetRestoreColumnSummary,
  type SpreadsheetRestoreOptions,
};

export async function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ParsedSpreadsheetFile> {
  const ext = fileName.split('.').pop()?.toLowerCase();
  if (ext === 'csv') {
    return parseCsvBuffer(buffer, fileName);
  }
  if (ext === 'xlsx') {
    return parseXlsxBuffer(buffer, fileName);
  }
  throw new Error(`Unsupported spreadsheet extension: ${fileName}`);
}

export function updateSheetHeaderRegion(
  sheet: ParsedSpreadsheetSheet,
  nextHeaderRegion: HeaderRegion,
): ParsedSpreadsheetSheet {
  const clampedStart =
    nextHeaderRegion.startRow < 0
      ? -1
      : Math.min(nextHeaderRegion.startRow, Math.max(0, sheet.rowCount - 1));
  const clampedEnd =
    clampedStart < 0
      ? -1
      : Math.max(clampedStart, Math.min(nextHeaderRegion.endRow, Math.max(0, sheet.rowCount - 1)));
  return recalculateSheetColumns(sheet, { startRow: clampedStart, endRow: clampedEnd });
}

export function overrideColumnHeaderCell(
  sheet: ParsedSpreadsheetSheet,
  colIndex: number,
  headerRow: number,
): ParsedSpreadsheetSheet {
  const overrides: Record<number, number> = {};
  for (const col of sheet.columns) {
    if (col.headerCellOverrideRow !== undefined) {
      overrides[col.colIndex] = col.headerCellOverrideRow;
    }
  }
  overrides[colIndex] = headerRow;
  return recalculateSheetColumns(sheet, sheet.headerRegion, overrides);
}
