import * as Comlink from 'comlink';
import { runRuleEngine, type RawDetection, type RuleEngineOptions } from '@/engine/rules';
import { LocalNerClient, type NerProgressCallback } from '@/engine/ner/nerClient';
import { resolveConflicts } from '@/engine/merger';
import {
  parseSpreadsheetBuffer,
  redactSpreadsheetBatch,
  type SpreadsheetBatchRedactionResult,
  type SpreadsheetRedactionOptions,
} from '@/engine/documents/spreadsheetEngine';
import type { ParsedSpreadsheetFile } from '@/types';

const nerClient = new LocalNerClient();

const workerApi = {
  async initNerModel(modelBaseUrl: string, onProgress?: NerProgressCallback): Promise<boolean> {
    await nerClient.init(modelBaseUrl, onProgress);
    return nerClient.isReady();
  },

  isNerReady(): boolean {
    return nerClient.isReady();
  },

  async analyzeText(
    text: string,
    options: RuleEngineOptions,
    includeNer = true,
  ): Promise<RawDetection[]> {
    const ruleHits = runRuleEngine(text, options);
    const nerHits =
      includeNer && nerClient.isReady()
        ? await nerClient.detect(text, {
            person: options.enabledRules.person,
            organization: options.enabledRules.organization,
            address: options.enabledRules.address,
          })
        : [];

    const whitelistSet = new Set(
      options.whitelist.map((w) => w.trim()).filter((w) => w.length > 0 && !w.startsWith('#')),
    );
    return resolveConflicts([...ruleHits, ...nerHits], whitelistSet);
  },

  async parseSpreadsheet(
    buffer: ArrayBuffer,
    fileName: string,
    onProgress?: (progress: { stage: 'parsing' | 'scanning' | 'materializing'; percent: number }) => void,
  ): Promise<ParsedSpreadsheetFile> {
    onProgress?.({ stage: 'parsing', percent: 15 });
    const parsed = await parseSpreadsheetBuffer(buffer, fileName);
    onProgress?.({ stage: 'parsing', percent: 100 });
    return parsed;
  },

  async redactSpreadsheets(
    files: ParsedSpreadsheetFile[],
    options: SpreadsheetRedactionOptions,
    onProgress?: (progress: { stage: 'parsing' | 'scanning' | 'materializing'; percent: number }) => void,
  ): Promise<SpreadsheetBatchRedactionResult> {
    let nerDetectionsByCell: Map<string, RawDetection[]> | undefined;

    if (nerClient.isReady()) {
      const nerOptions = {
        person: options.ruleOptions.enabledRules.person,
        organization: options.ruleOptions.enabledRules.organization,
        address: options.ruleOptions.enabledRules.address,
      };
      for (let fIdx = 0; fIdx < files.length; fIdx += 1) {
        const file = files[fIdx];
        for (let sIdx = 0; sIdx < file.sheets.length; sIdx += 1) {
          const sheet = file.sheets[sIdx];
          const nerCols = sheet.columns.filter(
            (col) => col.policy === 'content_scan' && col.enableNer,
          );
          if (nerCols.length === 0) continue;

          const dataStart = sheet.headerRegion.endRow >= 0 ? sheet.headerRegion.endRow + 1 : 0;
          for (let r = dataStart; r < sheet.rows.length; r += 1) {
            const row = sheet.rows[r];
            if (!row) continue;
            for (const col of nerCols) {
              const val = row[col.colIndex];
              if (!val || !val.trim()) continue;
              const hits = await nerClient.detect(val, nerOptions);
              if (hits.length > 0) {
                if (!nerDetectionsByCell) nerDetectionsByCell = new Map();
                nerDetectionsByCell.set(`${fIdx}:${sIdx}:${r}:${col.colIndex}`, hits);
              }
            }
          }
        }
      }
    }

    return redactSpreadsheetBatch(files, {
      ...options,
      ...(nerDetectionsByCell ? { nerDetectionsByCell } : {}),
      ...(onProgress ? { onProgress } : {}),
    });
  },
};

export type EngineWorkerApi = typeof workerApi;

Comlink.expose(workerApi);
