import { parseCsvBuffer, parseXlsxBuffer } from './spreadsheetParser';
import { recalculateSheetColumns } from './spreadsheetPolicy';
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
} from './spreadsheetRedactor';
import { exportRedactedSpreadsheet } from './spreadsheetExport';
import {
  analyzeSpreadsheetRestore,
  exportRestoredSpreadsheet,
  resolveTransformBindings,
  restoreSpreadsheetPreviewRows,
  type SpreadsheetRestoreAnalysis,
  type SpreadsheetRestoreCategoryGroup,
  type SpreadsheetRestoreColumnSummary,
  type SpreadsheetRestoreOptions,
} from './spreadsheetRestore';
import {
  serializeRowsToBomCsv,
  shouldWriteAsExcelNumber,
} from './spreadsheetXmlUtils';
import type {
  HeaderRegion,
  ParsedSpreadsheetFile,
  ParsedSpreadsheetSheet,
  RulePack,
} from '../../types';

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
  rulePack?: RulePack | null,
): Promise<ParsedSpreadsheetFile> {
  const ext = fileName.split('.').pop()?.toLowerCase();
  if (ext === 'csv') {
    return parseCsvBuffer(buffer, fileName, rulePack);
  }
  if (ext === 'xlsx') {
    return parseXlsxBuffer(buffer, fileName, rulePack);
  }
  throw new Error(`Unsupported spreadsheet extension: ${fileName}`);
}

export function updateSheetHeaderRegion(
  sheet: ParsedSpreadsheetSheet,
  nextHeaderRegion: HeaderRegion,
  rulePack?: RulePack | null,
): ParsedSpreadsheetSheet {
  const clampedStart =
    nextHeaderRegion.startRow < 0
      ? -1
      : Math.min(nextHeaderRegion.startRow, Math.max(0, sheet.rowCount - 1));
  const clampedEnd =
    clampedStart < 0
      ? -1
      : Math.max(clampedStart, Math.min(nextHeaderRegion.endRow, Math.max(0, sheet.rowCount - 1)));
  return recalculateSheetColumns(
    sheet,
    { startRow: clampedStart, endRow: clampedEnd },
    {},
    rulePack,
  );
}

export function overrideColumnHeaderCell(
  sheet: ParsedSpreadsheetSheet,
  colIndex: number,
  headerRow: number,
  rulePack?: RulePack | null,
): ParsedSpreadsheetSheet {
  const overrides: Record<number, number> = {};
  for (const col of sheet.columns) {
    if (col.headerCellOverrideRow !== undefined) {
      overrides[col.colIndex] = col.headerCellOverrideRow;
    }
  }
  overrides[colIndex] = headerRow;
  return recalculateSheetColumns(sheet, sheet.headerRegion, overrides, rulePack);
}
