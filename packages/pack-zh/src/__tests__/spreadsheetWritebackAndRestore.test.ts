import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  exportRedactedSpreadsheet,
  exportRestoredSpreadsheet,
  parseSpreadsheetBuffer,
  redactSpreadsheetBatch,
  shouldWriteAsExcelNumber,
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

async function buildRichTestXlsx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  <Override PartName="/xl/comments1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:creator>机密作者张三</dc:creator>
  <cp:lastModifiedBy>机密修改人李四</cp:lastModifiedBy>
</cp:coreProperties>`,
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="主表" sheetId="1" r:id="rId1"/>
    <sheet name="隐藏明细" sheetId="2" state="hidden" r:id="rId2"/>
  </sheets>
</workbook>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`,
  );
  zip.file(
    'xl/worksheets/_rels/sheet1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments1.xml"/>
</Relationships>`,
  );
  // Shared strings: 0=姓名, 1=手机号, 2=金额, 3=公式判断, 4=张三, 5=李四, 6=编码
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="10" uniqueCount="7">
  <si><t>姓名</t></si>
  <si><t>手机号</t></si>
  <si><t>金额</t></si>
  <si><t>公式判断</t></si>
  <si><t>张三</t></si>
  <si><t>李四</t></si>
  <si><t>编码</t></si>
</sst>`,
  );
  zip.file(
    'xl/comments1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <commentList>
    <comment ref="A2"><text><t>联系张三手机13800138000</t></text></comment>
  </commentList>
</comments>`,
  );
  // Sheet1: row 1 header, row 2 normal, row 3 hidden row, col E (index 4) hidden col
  // D2 has formula =IF(A2="张三", C2*0.1, 0) with cached value 500
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="16"/>
    <col min="5" max="5" width="12" hidden="1"/>
  </cols>
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
      <c r="C1" t="s"><v>2</v></c>
      <c r="D1" t="s"><v>3</v></c>
      <c r="E1" t="s"><v>6</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s" s="1"><v>4</v></c>
      <c r="B2" t="inlineStr"><is><t>13800138000</t></is></c>
      <c r="C2"><v>5000</v></c>
      <c r="D2"><f>IF(A2="张三",C2*0.1,0)</f><v>500</v></c>
      <c r="E2" t="inlineStr"><is><t>00123</t></is></c>
    </row>
    <row r="3" hidden="1">
      <c r="A3" t="s"><v>5</v></c>
      <c r="B3" t="inlineStr"><is><t>13900139000</t></is></c>
      <c r="C3"><v>8000</v></c>
      <c r="D3" t="str"><f>IF(A3="李四","张三","无")</f><v>张三</v></c>
      <c r="E3" t="inlineStr"><is><t>00456</t></is></c>
    </row>
  </sheetData>
  <mergeCells count="1"><mergeCell ref="A1:A1"/></mergeCells>
</worksheet>`,
  );
  // Sheet2: hidden sheet with shared string 4 (张三)
  zip.file(
    'xl/worksheets/sheet2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c></row>
    <row r="2"><c r="A2" t="s"><v>4</v></c></row>
  </sheetData>
</worksheet>`,
  );

  const u8 = await zip.generateAsync({ type: 'uint8array' });
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

describe('Spreadsheet Engine Seam 1c: XLSX/CSV Lossless Writeback, Formulas, Hidden Areas, Metadata, Smart Types & Restore', () => {
  it('classifies Excel native numeric vs text writeback rules accurately', () => {
    expect(shouldWriteAsExcelNumber('5000', 'amount')).toBe(true);
    expect(shouldWriteAsExcelNumber('125000.5', 'amount')).toBe(true);
    expect(shouldWriteAsExcelNumber('0', 'custom')).toBe(true);
    expect(shouldWriteAsExcelNumber('0.75', 'amount')).toBe(true);
    // Leading zero codes, ID cards, mobile phones, >15 digits must stay text
    expect(shouldWriteAsExcelNumber('00123', 'custom')).toBe(false);
    expect(shouldWriteAsExcelNumber('411322199409240011', 'cn_id_card', packZh)).toBe(false);
    expect(shouldWriteAsExcelNumber('13800138000', 'cn_mobile', packZh)).toBe(false);
    expect(shouldWriteAsExcelNumber('6222021234567890123', 'bank_card')).toBe(false);
    expect(shouldWriteAsExcelNumber('1234567890123456', 'custom')).toBe(false);
  });

  it('redacts hidden sheet, hidden row, comments, formula <f> literals & <v> cache, clears core.xml metadata, and restores losslessly with smart types', async () => {
    const origBuf = await buildRichTestXlsx();
    const parsed = await parseSpreadsheetBuffer(origBuf, 'rich.xlsx', packZh);

    // Also redact hidden col E (编码) with custom prefix
    parsed.sheets[0].columns[4].policy = 'redact_column';
    parsed.sheets[0].columns[4].category = 'custom';
    parsed.sheets[0].columns[4].customPrefix = '编码';

    const batchRes = redactSpreadsheetBatch([parsed], {
      rulePack: packZh,
      shufflePlaceholderOrder: false,
      globalExportAsStaticValues: false,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
    });

    const redactedBlob = await exportRedactedSpreadsheet(origBuf, batchRes.redactedFiles[0]);
    const redactedBuf = await redactedBlob.arrayBuffer();
    const redactedZip = await JSZip.loadAsync(redactedBuf);

    // 1. Author metadata cleared
    const coreXml = await redactedZip.file('docProps/core.xml')!.async('string');
    expect(coreXml).not.toContain('机密作者张三');
    expect(coreXml).not.toContain('机密修改人李四');

    // 2. Comments redacted
    const commentsXml = await redactedZip.file('xl/comments1.xml')!.async('string');
    expect(commentsXml).not.toContain('13800138000');

    // 3. Sheet1 XML: formula <f> preserved with quoted literals redacted, <v> cached value redacted, style s="1" & mergeCells preserved
    const sheet1Xml = await redactedZip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet1Xml).toContain('<f>IF(A2="[人名1]",C2*0.1,0)</f>');
    expect(sheet1Xml).toContain('<f>IF(A3="[人名2]","[人名1]","无")</f>');
    expect(sheet1Xml).not.toContain('>张三<');
    expect(sheet1Xml).not.toContain('>李四<');
    expect(sheet1Xml).not.toContain('13800138000');
    expect(sheet1Xml).not.toContain('13900139000');
    expect(sheet1Xml).toContain('s="1"');
    expect(sheet1Xml).toContain('<mergeCells');

    // 4. Hidden sheet2 redacted too
    const sheet2Xml = await redactedZip.file('xl/worksheets/sheet2.xml')!.async('string');
    expect(sheet2Xml).toContain('[人名1]');

    // 5. Restore round-trip (with [人名2] skipped to verify partial restore & sharedStrings split safety!)
    const glossaryEntries = batchRes.glossaryRows.map((row, idx) => ({
      id: `g-${idx}`,
      original: row.original,
      normalizedKey: row.normalizedKey,
      placeholder: row.placeholder,
      category: row.category,
      createdAt: Date.now(),
    }));

    const restoredBlob = await exportRestoredSpreadsheet(redactedBuf, 'rich_已脱敏.xlsx', {
      entries: glossaryEntries,
      columnTransforms: batchRes.columnTransforms,
      disabledPlaceholders: { '[人名2]': true },
      disabledTransformIds: {},
      transformBindings: {},
      fullwidthCompat: true,
      rulePack: packZh,
    });
    const restoredBuf = await restoredBlob.arrayBuffer();
    const restoredParsed = await parseSpreadsheetBuffer(restoredBuf, 'rich_已还原.xlsx', packZh);
    const restoredZip = await JSZip.loadAsync(restoredBuf);
    const restoredSheet1Xml = await restoredZip.file('xl/worksheets/sheet1.xml')!.async('string');

    // A2 restored to 张三, A3 stayed [人名2] because it was skipped
    expect(restoredParsed.sheets[0].rows[1][0]).toBe('张三');
    expect(restoredParsed.sheets[0].rows[2][0]).toBe('[人名2]');

    // Formula <f> restored for [人名1], while skipped [人名2] remains [人名2]
    expect(restoredSheet1Xml).toContain('<f>IF(A2="张三",C2*0.1,0)</f>');
    expect(restoredSheet1Xml).toContain('<f>IF(A3="[人名2]","张三","无")</f>');

    // Smart type writeback: C2 (5000) restored as native Excel number (<v>5000</v> without t="inlineStr"),
    // while B2 (13800138000 mobile) & E2 (00123 leading zero) stay inlineStr text!
    expect(restoredSheet1Xml).toMatch(/<c r="C2"[^>]*><v>5000<\/v><\/c>/);
    expect(restoredSheet1Xml).toMatch(/<c r="B2"[^>]*t="inlineStr"[^>]*><is><t>13800138000<\/t><\/is><\/c>/);
    expect(restoredSheet1Xml).toMatch(/<c r="E2"[^>]*t="inlineStr"[^>]*><is><t>00123<\/t><\/is><\/c>/);

    // Hidden sheet2 restored too
    expect(restoredParsed.sheets[1].rows[1][0]).toBe('张三');
  });

  it('strips <f> formula nodes when exportAsStaticValues is enabled and writes UTF-8 BOM for CSV exports', async () => {
    const origBuf = await buildRichTestXlsx();
    const parsed = await parseSpreadsheetBuffer(origBuf, 'static.xlsx', packZh);
    const batchRes = redactSpreadsheetBatch([parsed], {
      rulePack: packZh,
      shufflePlaceholderOrder: false,
      globalExportAsStaticValues: true,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
    });

    const staticBlob = await exportRedactedSpreadsheet(origBuf, batchRes.redactedFiles[0]);
    const staticZip = await JSZip.loadAsync(await staticBlob.arrayBuffer());
    const sheet1Xml = await staticZip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet1Xml).not.toContain('<f>');
    expect(sheet1Xml).toContain('[人名1]');

    // CSV export must start with UTF-8 BOM (\uFEFF)
    const csvBuf = new TextEncoder().encode('姓名,手机号\r\n张三,13800138000\r\n').buffer;
    const csvParsed = await parseSpreadsheetBuffer(csvBuf, 'demo.csv', packZh);
    const csvBatch = redactSpreadsheetBatch([csvParsed], {
      rulePack: packZh,
      shufflePlaceholderOrder: false,
      globalExportAsStaticValues: false,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
    });
    const csvOutBlob = await exportRedactedSpreadsheet(csvBuf, csvBatch.redactedFiles[0]);
    const csvBytes = new Uint8Array(await csvOutBlob.arrayBuffer());
    expect(csvBytes[0]).toBe(0xef);
    expect(csvBytes[1]).toBe(0xbb);
    expect(csvBytes[2]).toBe(0xbf);
  });

  it('allocates placeholders for formula-only literals, clears upstream-invalidated <v>, preserves <f> attributes, and respects disabledColumns on restore', async () => {
    const zip = new JSZip();
    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    );
    zip.file(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    );
    zip.file(
      'xl/workbook.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    );
    zip.file(
      'xl/_rels/workbook.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
    );
    zip.file(
      'xl/worksheets/sheet1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>状态</t></is></c>
      <c r="B1" t="inlineStr"><is><t>金额</t></is></c>
      <c r="C1" t="inlineStr"><is><t>汇总</t></is></c>
      <c r="D1" t="inlineStr"><is><t>校验</t></is></c>
    </row>
    <row r="2">
      <c r="A2" t="inlineStr"><is><t>正常</t></is></c>
      <c r="B2"><v>5000</v></c>
      <c r="C2"><f>SUM(B2:B3)</f><v>13000</v></c>
      <c r="D2" t="str"><f t="shared" ref="D2:D3" si="0">IF(A2="13800138000","ok","no")</f><v>no</v></c>
    </row>
    <row r="3">
      <c r="A3" t="inlineStr"><is><t>正常</t></is></c>
      <c r="B3"><v>8000</v></c>
      <c r="C3"><v>0</v></c>
      <c r="D3" t="str"><f t="shared" si="0"/><v>no</v></c>
    </row>
  </sheetData>
</worksheet>`,
    );

    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const parsed = await parseSpreadsheetBuffer(buf, 'formula-edge.xlsx', packZh);
    // A, C, D stay 'keep'; B (金额) is redact_column
    expect(parsed.sheets[0].columns[1].policy).toBe('redact_column');
    expect(parsed.sheets[0].columns[2].policy).toBe('keep');
    expect(parsed.sheets[0].columns[3].policy).toBe('keep');

    const res = redactSpreadsheetBatch([parsed], {
      rulePack: packZh,
      shufflePlaceholderOrder: false,
      globalExportAsStaticValues: false,
      existingVaultEntries: [],
      existingCounters: {},
      ruleOptions: DEFAULT_RULE_OPTIONS,
    });

    const sheet = res.redactedFiles[0].sheets[0];
    // 1. Formula-only phone literal 13800138000 was scanned in Pass 1 and redacted
    expect(res.glossaryRows.some((r) => r.original === '13800138000')).toBe(true);
    const d2Formula = sheet.formulas.find((f) => f.ref === 'D2')!;
    expect(d2Formula.redactedFormula).toContain('[手机1]');
    expect(d2Formula.redactedFormula).not.toContain('13800138000');

    // 2. C2 =SUM(B2:B3) in keep column references redact_column B -> cached value 13000 cleared & counted
    const c2Formula = sheet.formulas.find((f) => f.ref === 'C2')!;
    expect(c2Formula.redactedCachedValue).toBe('');
    expect(c2Formula.affectedByUpstream).toBe(true);
    expect(sheet.affectedFormulaCount).toBeGreaterThanOrEqual(2);

    // 3. Exported XML preserves <f t="shared" ...> attributes and omits stale <v>13000</v>
    const redactedBlob = await exportRedactedSpreadsheet(buf, res.redactedFiles[0]);
    const redactedBuf = await redactedBlob.arrayBuffer();
    const rZip = await JSZip.loadAsync(redactedBuf);
    const rXml = await rZip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(rXml).toContain('<f t="shared" ref="D2:D3" si="0">IF(A2="[手机1]","ok","no")</f>');
    expect(rXml).toContain('<f t="shared" si="0"/>');
    expect(rXml).not.toContain('<v>13000</v>');

    // 4. Partial restore with disabledColumns on D (Sheet1::3) must leave D2's <f> un-restored
    const entries = res.glossaryRows.map((row, idx) => ({
      id: `g-${idx}`,
      original: row.original,
      normalizedKey: row.normalizedKey,
      placeholder: row.placeholder,
      category: row.category,
      createdAt: Date.now(),
    }));

    const disabledRestoreBlob = await exportRestoredSpreadsheet(redactedBuf, 'formula_已脱敏.xlsx', {
      entries,
      disabledColumns: { 'Sheet1::3': true },
      fullwidthCompat: true,
      rulePack: packZh,
    });
    const dZip = await JSZip.loadAsync(await disabledRestoreBlob.arrayBuffer());
    const dXml = await dZip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(dXml).toContain('<f t="shared" ref="D2:D3" si="0">IF(A2="[手机1]","ok","no")</f>');
  });
});
