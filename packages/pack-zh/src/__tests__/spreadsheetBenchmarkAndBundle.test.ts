import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  createRestoredSpreadsheetExportBundle,
  createSpreadsheetExportBundle,
  exportRedactedSpreadsheet,
  exportRestoredSpreadsheet,
  namingFromEditionMessages,
  parseImportedGlossaryJson,
  parseSpreadsheetBuffer,
  redactSpreadsheetBatch,
  type RuleEngineOptions,
} from '@docveil/core/engine';
import { packZh, zhMessages } from '../index';

const DEFAULT_RULE_OPTIONS: RuleEngineOptions = {
  enabledRules: {
    person: true,
    organization: true,
    address: true,
    email: true,
    bank_card: true,
    passport: true,
    network: true,
    secret: true,
    amount: true,
    cn_mobile: true,
    cn_id_card: true,
    cn_uscc: true,
    wechat: true,
    qq: true,
    cn_plate: true,
    cn_landline: true,
    cn_postcode: true,
    cn_ethnicity: false,
    intl_phone: true,
    us_ssn: true,
    iban: true,
    tax_id: true,
    custom: true,
  },
  whitelist: [],
  customTerms: [],
};

describe('Spreadsheet Engine Seam 1d: 100,000-Row Full Benchmark, Export/Restore Bundles & Column Rebinding', () => {
  it('processes 100,000 synthetic rows end-to-end without truncation and restores first, middle, and last rows accurately', async () => {
    const TOTAL_DATA_ROWS = 100_000;
    const lines = new Array<string>(TOTAL_DATA_ROWS + 1);
    lines[0] = '姓名,手机号,年薪';
    for (let i = 1; i <= TOTAL_DATA_ROWS; i += 1) {
      const mobile = `138${String(10000000 + i).slice(-8)}`;
      const salary = (50000 + (i % 1000) * 125.5).toFixed(2);
      lines[i] = `员工_${i},${mobile},${salary}`;
    }
    const csvBuf = new TextEncoder().encode(lines.join('\r\n')).buffer;

    const startMs = performance.now();
    const parsed = await parseSpreadsheetBuffer(csvBuf, '100k_staff.csv', packZh);
    expect(parsed.totalRows).toBe(TOTAL_DATA_ROWS + 1);
    expect(parsed.sheets[0].rows.length).toBe(TOTAL_DATA_ROWS + 1);

    // Enable format-preserving affine transform on 年薪
    parsed.sheets[0].columns[2].policy = 'format_preserving';
    parsed.sheets[0].columns[2].transformKind = 'affine_number';

    const batchRes = redactSpreadsheetBatch([parsed], {
      rulePack: packZh,
      shufflePlaceholderOrder: true,
      shuffleSeed: 99,
      globalExportAsStaticValues: false,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
    });

    const redactedSheet = batchRes.redactedFiles[0].sheets[0];
    expect(redactedSheet.rows.length).toBe(TOTAL_DATA_ROWS + 1);
    // Verify row 1, row 50,000, and row 100,000 are ALL redacted (zero 5,000-row truncation!)
    expect(redactedSheet.rows[1][0]).toMatch(/^\[人名\d+\]$/);
    expect(redactedSheet.rows[50_000][0]).toMatch(/^\[人名\d+\]$/);
    expect(redactedSheet.rows[100_000][0]).toMatch(/^\[人名\d+\]$/);
    expect(redactedSheet.rows[100_000][1]).toMatch(/^\[手机\d+\]$/);
    expect(batchRes.newEntriesCount).toBeGreaterThan(100_000);

    const redactedBlob = await exportRedactedSpreadsheet(csvBuf, batchRes.redactedFiles[0]);
    const redactedBuf = await redactedBlob.arrayBuffer();

    const entries = batchRes.glossaryRows.map((row, idx) => ({
      id: `b-${idx}`,
      original: row.original,
      normalizedKey: row.normalizedKey,
      placeholder: row.placeholder,
      category: row.category,
      createdAt: Date.now(),
    }));

    const restoredBlob = await exportRestoredSpreadsheet(redactedBuf, '100k_staff_已脱敏.csv', {
      entries,
      columnTransforms: batchRes.columnTransforms,
      fullwidthCompat: true,
      rulePack: packZh,
    });
    const restoredParsed = await parseSpreadsheetBuffer(
      await restoredBlob.arrayBuffer(),
      '100k_staff_已还原.csv',
      packZh,
    );
    const elapsedMs = performance.now() - startMs;

    expect(restoredParsed.sheets[0].rows.length).toBe(TOTAL_DATA_ROWS + 1);
    expect(restoredParsed.sheets[0].rows[1][0]).toBe('员工_1');
    expect(restoredParsed.sheets[0].rows[50_000][0]).toBe('员工_50000');
    expect(restoredParsed.sheets[0].rows[100_000][0]).toBe('员工_100000');
    expect(restoredParsed.sheets[0].rows[100_000][1]).toBe('13810100000');
    expect(Number(restoredParsed.sheets[0].rows[100_000][2])).toBeCloseTo(50000, 2);
    // Sanity performance budget (< 15s even on slower CI machines)
    expect(elapsedMs).toBeLessThan(15_000);
  });

  it('packages spreadsheet export bundle with v2 glossary and supports manual column rebinding on restore', async () => {
    const csvBuf = new TextEncoder().encode(
      '姓名,年薪\r\n张三,150000.25\r\n李四,200000.50\r\n',
    ).buffer;
    const parsed = await parseSpreadsheetBuffer(csvBuf, 'salary.csv', packZh);
    parsed.sheets[0].columns[1].policy = 'format_preserving';
    parsed.sheets[0].columns[1].transformKind = 'affine_number';

    const batchRes = redactSpreadsheetBatch([parsed], {
      rulePack: packZh,
      shufflePlaceholderOrder: false,
      shuffleSeed: 12,
      globalExportAsStaticValues: false,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
    });

    const naming = namingFromEditionMessages(zhMessages);

    // 1. Export bundle with glossary -> zip containing redacted CSV + v2 导出词表.json + 导出词表.csv
    const bundle = await createSpreadsheetExportBundle(
      [{ buffer: csvBuf, redactedFile: batchRes.redactedFiles[0] }],
      batchRes.glossaryRows,
      batchRes.columnTransforms,
      { includeGlossary: true, rulePack: packZh, naming },
    );
    expect(bundle.filename).toMatch(/\.zip$/);
    const zip = await JSZip.loadAsync(await bundle.blob.arrayBuffer());
    const v2Raw = await zip.file('导出词表.json')!.async('string');
    const imported = parseImportedGlossaryJson(v2Raw, '导出词表.json', packZh);
    expect(imported.version).toBe(2);
    expect(imported.columnTransforms).toHaveLength(1);

    // 2. Simulate AI renaming "年薪" -> "Annual_Income" in the redacted CSV
    const redactedCsvText = await zip.file('salary_已脱敏.csv')!.async('string');
    const aiRenamedCsv = redactedCsvText.replace('年薪', 'Annual_Income');
    const aiBuf = new TextEncoder().encode(aiRenamedCsv).buffer;

    // 3. Restore bundle with manual column rebinding
    const tx = imported.columnTransforms![0];
    const restoreBundle = await createRestoredSpreadsheetExportBundle(
      [{ name: 'salary_已脱敏.csv', buffer: aiBuf }],
      {
        entries: imported.entries,
        columnTransforms: imported.columnTransforms,
        transformBindings: {
          [tx.id]: { sheetName: 'salary_已脱敏', colIndex: 1 },
        },
        rulePack: packZh,
        naming,
      },
    );
    expect(restoreBundle.filename).toBe('salary_已还原.csv');
    const restoredParsed = await parseSpreadsheetBuffer(
      await restoreBundle.blob.arrayBuffer(),
      restoreBundle.filename,
      packZh,
    );
    expect(restoredParsed.sheets[0].rows[1]).toEqual(['张三', '150000.25']);
    expect(restoredParsed.sheets[0].rows[2]).toEqual(['李四', '200000.5']);
  });
});
