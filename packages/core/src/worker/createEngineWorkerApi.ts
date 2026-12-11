import {
  parseSpreadsheetBuffer,
  redactSpreadsheetBatch,
  resolveConflicts,
  runRuleEngine,
  type NerProgressCallback,
  type ParsedSpreadsheetFile,
  type RawDetection,
  type RuleEngineOptions,
  type RulePack,
  type SpreadsheetBatchRedactionResult,
  type SpreadsheetRedactionOptions,
} from '../engine';

export type WorkerSpreadsheetRedactionOptions = Omit<SpreadsheetRedactionOptions, 'rulePack'>;

export function createEngineWorkerApi(rulePack: RulePack) {
  const nerProvider = rulePack.createNerProvider();

  return {
    async initNerModel(modelBaseUrl: string, onProgress?: NerProgressCallback): Promise<boolean> {
      await nerProvider.init(modelBaseUrl || rulePack.defaultModelBaseUrl, onProgress);
      return nerProvider.isReady();
    },

    isNerReady(): boolean {
      return nerProvider.isReady();
    },

    async analyzeText(
      text: string,
      options: RuleEngineOptions,
      includeNer = true,
    ): Promise<RawDetection[]> {
      const ruleHits = runRuleEngine(text, options, rulePack);
      const nerHits =
        includeNer && nerProvider.isReady()
          ? await nerProvider.detect(text, {
              person: Boolean(options.enabledRules.person),
              organization: Boolean(options.enabledRules.organization),
              address: Boolean(options.enabledRules.address),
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
      const parsed = await parseSpreadsheetBuffer(buffer, fileName, rulePack);
      onProgress?.({ stage: 'parsing', percent: 100 });
      return parsed;
    },

    async redactSpreadsheets(
      files: ParsedSpreadsheetFile[],
      options: WorkerSpreadsheetRedactionOptions,
      onProgress?: (progress: { stage: 'parsing' | 'scanning' | 'materializing'; percent: number }) => void,
    ): Promise<SpreadsheetBatchRedactionResult> {
      let nerDetectionsByCell: Map<string, RawDetection[]> | undefined;

      if (nerProvider.isReady()) {
        const nerOptions = {
          person: Boolean(options.ruleOptions.enabledRules.person),
          organization: Boolean(options.ruleOptions.enabledRules.organization),
          address: Boolean(options.ruleOptions.enabledRules.address),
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
                const hits = await nerProvider.detect(val, nerOptions);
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
        rulePack,
        ...(nerDetectionsByCell ? { nerDetectionsByCell } : {}),
        ...(onProgress ? { onProgress } : {}),
      });
    },
  };
}

export type EngineWorkerApi = ReturnType<typeof createEngineWorkerApi>;
