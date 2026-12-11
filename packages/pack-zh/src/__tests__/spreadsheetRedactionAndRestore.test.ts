import { describe, expect, it } from 'vitest';
import {
  invertColumnTransformValue,
  parseSpreadsheetBuffer,
  redactSpreadsheetBatch,
  type RuleEngineOptions,
} from '@docveil/core/engine';
import { packZh } from '../index';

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

describe('Spreadsheet Engine Seam 1b: Batch Redaction, Shared Placeholders, Shuffle, Format-Preserving & Content Scan', () => {
  it('shares placeholders across columns, sheets, and files, supports custom header prefix, and shuffles order when enabled', async () => {
    const csv1 = new TextEncoder().encode(
      '工号,姓名,备注\r\nE001,张三,联系人张三的手机号13800138000\r\nE002,李四,无\r\nE003,王五,无\r\nE004,赵六,无\r\n',
    );
    const csv2 = new TextEncoder().encode('收款人,工号\r\n张三,E001\r\n李四,E002\r\n');
    const f1 = await parseSpreadsheetBuffer(csv1.buffer, 'staff.csv', packZh);
    const f2 = await parseSpreadsheetBuffer(csv2.buffer, 'payroll.csv', packZh);

    f1.sheets[0].columns[0].policy = 'redact_column';
    f1.sheets[0].columns[0].category = 'custom';
    f1.sheets[0].columns[0].customPrefix = '工号';
    f2.sheets[0].columns[1].policy = 'redact_column';
    f2.sheets[0].columns[1].category = 'custom';
    f2.sheets[0].columns[1].customPrefix = '工号';

    const res = redactSpreadsheetBatch([f1, f2], {
      rulePack: packZh,
      shufflePlaceholderOrder: true,
      shuffleSeed: 42,
      globalExportAsStaticValues: false,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
    });

    const r1 = res.redactedFiles[0].sheets[0].rows;
    const r2 = res.redactedFiles[1].sheets[0].rows;

    // Header rows untouched
    expect(r1[0]).toEqual(['工号', '姓名', '备注']);
    expect(r2[0]).toEqual(['收款人', '工号']);

    // Cross-file shared placeholder
    const zhangPlaceholder = r1[1][1];
    expect(zhangPlaceholder).toMatch(/^\[人名\d+\]$/);
    expect(r2[1][0]).toBe(zhangPlaceholder);

    // Custom header prefix shared across files
    const e001Placeholder = r1[1][0];
    expect(e001Placeholder).toMatch(/^\[工号\d+\]$/);
    expect(r2[1][1]).toBe(e001Placeholder);

    // Content scan on 备注 redacted mobile number while preserving surrounding prose
    expect(r1[1][2]).not.toContain('13800138000');
    expect(r1[1][2]).toMatch(/\[手机\d+\]/);

    // Shuffled placeholder order
    const assignedNames = [r1[1][1], r1[2][1], r1[3][1], r1[4][1]];
    expect(new Set(assignedNames).size).toBe(4);
    expect(assignedNames).not.toEqual(['[人名1]', '[人名2]', '[人名3]', '[人名4]']);
  });

  it('applies format-preserving affine number and date shift transforms, shares params across batch, and restores accurately after row reordering/deletion', async () => {
    const csv1 = new TextEncoder().encode(
      '姓名,年薪,入职日期\r\n张三,125000.50,2023-05-10\r\n李四,240000.75,2024-01-20\r\n王五,98000.00,2022-11-01\r\n',
    );
    const csv2 = new TextEncoder().encode('姓名,年薪,入职日期\r\n张三,125000.50,2023-05-10\r\n');
    const f1 = await parseSpreadsheetBuffer(csv1.buffer, 'q1.csv', packZh);
    const f2 = await parseSpreadsheetBuffer(csv2.buffer, 'q2.csv', packZh);

    for (const f of [f1, f2]) {
      f.sheets[0].columns[1].policy = 'format_preserving';
      f.sheets[0].columns[1].transformKind = 'affine_number';
      f.sheets[0].columns[2].policy = 'format_preserving';
      f.sheets[0].columns[2].transformKind = 'date_shift';
    }

    const res = redactSpreadsheetBatch([f1, f2], {
      rulePack: packZh,
      shufflePlaceholderOrder: false,
      shuffleSeed: 7,
      globalExportAsStaticValues: false,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
    });

    const rows1 = res.redactedFiles[0].sheets[0].rows;
    const rows2 = res.redactedFiles[1].sheets[0].rows;

    const tSalary1 = Number(rows1[1][1]);
    const tSalary2 = Number(rows1[2][1]);
    const tSalary3 = Number(rows1[3][1]);
    expect(Number.isFinite(tSalary1)).toBe(true);
    expect(tSalary1).not.toBe(125000.5);
    expect(rows2[1][1]).toBe(rows1[1][1]);
    expect(tSalary3).toBeLessThan(tSalary1);
    expect(tSalary1).toBeLessThan(tSalary2);

    expect(rows1[1][2]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(rows1[1][2]).not.toBe('2023-05-10');
    expect(rows2[1][2]).toBe(rows1[1][2]);

    const salaryTx = res.columnTransforms.find((t) => t.semanticHeader === '年薪')!;
    const dateTx = res.columnTransforms.find((t) => t.semanticHeader === '入职日期')!;
    expect(salaryTx).toBeDefined();
    expect(dateTx).toBeDefined();

    expect(invertColumnTransformValue(rows1[2][1], salaryTx)).toBe('240000.75');
    expect(invertColumnTransformValue(rows1[1][1], salaryTx)).toBe('125000.5');
    expect(invertColumnTransformValue(rows1[2][2], dateTx)).toBe('2024-01-20');
    expect(invertColumnTransformValue(rows1[3][2], dateTx)).toBe('2022-11-01');
  });

  it('merges optional NER detections for content_scan columns and reports progress', async () => {
    const csv = new TextEncoder().encode(
      '编号,备注\r\n1,今天与张伟在杭州阿里园区沟通方案\r\n',
    );
    const f = await parseSpreadsheetBuffer(csv.buffer, 'notes.csv', packZh);
    f.sheets[0].columns[1].policy = 'content_scan';
    f.sheets[0].columns[1].enableNer = true;

    const nerDetectionsByCell = new Map([
      [
        '0:0:1:1',
        [
          {
            original: '张伟',
            category: 'person' as const,
            start: 3,
            end: 5,
            source: 'ner' as const,
          },
        ],
      ],
    ]);
    const progressEvents: Array<{ stage: string; percent: number }> = [];

    const res = redactSpreadsheetBatch([f], {
      rulePack: packZh,
      shufflePlaceholderOrder: false,
      globalExportAsStaticValues: false,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
      nerDetectionsByCell,
      onProgress: (p) => progressEvents.push(p),
    });

    expect(res.redactedFiles[0].sheets[0].rows[1][1]).toBe(
      '今天与[人名1]在杭州阿里园区沟通方案',
    );
    expect(progressEvents.some((p) => p.stage === 'scanning')).toBe(true);
    expect(progressEvents[progressEvents.length - 1]).toEqual({
      stage: 'materializing',
      percent: 100,
    });
  });
});
