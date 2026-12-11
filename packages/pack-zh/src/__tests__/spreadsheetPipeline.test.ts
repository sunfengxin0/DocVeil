import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  overrideColumnHeaderCell,
  parseSpreadsheetBuffer,
  updateSheetHeaderRegion,
} from '@docveil/core/engine';
import { packZh } from '../index';

function readFixtureArrayBuffer(relPath: string): ArrayBuffer {
  const fullPath = path.resolve(process.cwd(), relPath);
  const buf = fs.readFileSync(fullPath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe('Spreadsheet Engine Seam 1a: Parsing, Header Region Detection & Dual-Signal Column Policy', () => {
  it('parses real fixture test/测试1.xlsx with 3-row merged header and flags ID card hidden in 招考数量 column', async () => {
    const buffer = readFixtureArrayBuffer('test/测试1.xlsx');
    const parsed = await parseSpreadsheetBuffer(buffer, '测试1.xlsx', packZh);

    expect(parsed.ext).toBe('xlsx');
    expect(parsed.sheets.length).toBeGreaterThanOrEqual(1);
    const sheet = parsed.sheets[0];

    // 3-row multi-level header: rows 0..2, data begins at row 3
    expect(sheet.headerRegion).toEqual({ startRow: 0, endRow: 2 });
    expect(sheet.rowCount).toBeGreaterThan(10);

    // Semantic headers resolved cleanly (newlines collapsed, duplicate leaf headers disambiguated)
    const headerNames = sheet.columns.map((c) => c.semanticHeader);
    expect(headerNames[0]).toBe('岗位代码');
    expect(headerNames[2]).toBe('用人单位名称');
    expect(headerNames[6]).toBe('招考数量');

    // Duplicate leaf headers under 职称 vs 职业资格 must be disambiguated with parent path
    const gradCols = headerNames.filter((h) => h.includes('高校毕业生'));
    expect(gradCols.length).toBe(2);
    expect(new Set(gradCols).size).toBe(2);

    // Dual-signal column policy: 用人单位名称 -> organization, 招考数量 -> strong-rule warning for cn_id_card
    const orgCol = sheet.columns.find((c) => c.semanticHeader === '用人单位名称');
    expect(orgCol?.policy).toBe('redact_column');
    expect(orgCol?.category).toBe('organization');

    const countCol = sheet.columns.find((c) => c.semanticHeader === '招考数量');
    expect(countCol?.warning).toBeDefined();
    expect(countCol?.warning?.category).toBe('cn_id_card');
    expect(countCol?.warning?.sampleValue).toBe('411322199409240011');
    // Recommended policy when benign header hides strong-rule sensitive items: content_scan
    expect(countCol?.policy).toBe('content_scan');
  });

  it('parses real fixture test/测试1.csv with 3-row header and detects hidden ID card warning', async () => {
    const buffer = readFixtureArrayBuffer('test/测试1.csv');
    const parsed = await parseSpreadsheetBuffer(buffer, '测试1.csv', packZh);

    expect(parsed.ext).toBe('csv');
    expect(parsed.sheets).toHaveLength(1);
    const sheet = parsed.sheets[0];

    expect(sheet.headerRegion).toEqual({ startRow: 0, endRow: 2 });
    const countCol = sheet.columns.find((c) => c.semanticHeader === '招考数量');
    expect(countCol?.warning?.category).toBe('cn_id_card');
    expect(countCol?.warning?.sampleValue).toBe('411322199409240011');
  });

  it('auto-detects GBK-encoded CSV bytes and decodes Chinese headers and values without mojibake', async () => {
    // GBK bytes for: "姓名,手机号\r\n张三,13800138000\r\n"
    // 姓=D0D5 名=C3FB 手机=CAD6BBFA 号=BAC5 张=D5C5 三=C8FD
    const gbkBytes = new Uint8Array([
      0xd0, 0xd5, 0xc3, 0xfb, 0x2c, // 姓名,
      0xca, 0xd6, 0xbb, 0xfa, 0xba, 0xc5, 0x0d, 0x0a, // 手机号\r\n
      0xd5, 0xc5, 0xc8, 0xfd, 0x2c, // 张三,
      0x31, 0x33, 0x38, 0x30, 0x30, 0x31, 0x33, 0x38, 0x30, 0x30, 0x30, 0x0d, 0x0a, // 13800138000\r\n
    ]);
    const parsed = await parseSpreadsheetBuffer(gbkBytes.buffer, 'gbk_staff.csv', packZh);

    expect(parsed.encoding).toBe('gbk');
    const sheet = parsed.sheets[0];
    expect(sheet.rows[0]).toEqual(['姓名', '手机号']);
    expect(sheet.rows[1]).toEqual(['张三', '13800138000']);
    expect(sheet.columns[0]).toMatchObject({
      semanticHeader: '姓名',
      policy: 'redact_column',
      category: 'person',
    });
    expect(sheet.columns[1]).toMatchObject({
      semanticHeader: '手机号',
      policy: 'redact_column',
      category: 'cn_mobile',
    });
  });

  it('recomputes semantic headers and column policies on manual header region change and single-column cell override', async () => {
    const buffer = readFixtureArrayBuffer('test/测试1.xlsx');
    const parsed = await parseSpreadsheetBuffer(buffer, '测试1.xlsx', packZh);
    const sheet = parsed.sheets[0];

    // Override column 2 semantic header to row 0 ("用人单位及招考岗位")
    const overridden = overrideColumnHeaderCell(sheet, 2, 0, packZh);
    expect(overridden.columns[2].headerCellOverrideRow).toBe(0);
    expect(overridden.columns[2].semanticHeader).toBe('用人单位及招考岗位');

    // Change header region to single row (0..0)
    const adjusted = updateSheetHeaderRegion(sheet, { startRow: 0, endRow: 0 }, packZh);
    expect(adjusted.headerRegion).toEqual({ startRow: 0, endRow: 0 });
    expect(adjusted.columns[0].semanticHeader).toBe('岗位代码');
  });
});
