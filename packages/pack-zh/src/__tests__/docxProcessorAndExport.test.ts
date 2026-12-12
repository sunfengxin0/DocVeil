import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  createDocxExportBundle,
  exportRedactedDocx,
  namingFromEditionMessages,
  parseDocx,
  resolveConflicts,
  runRuleEngine,
  scanRestoreTokens,
  toRedactionSpans,
  type CategoryId,
  type DocxBatchItem,
  type MappingEntry,
} from '@docveil/core/engine';
import { packZh, zhMessages } from '../index';
import {
  installXmlDomShim,
  uninstallXmlDomShim,
} from '../../../core/src/__tests__/helpers/xmlDomShim';

const allRulesEnabled = (): Record<CategoryId, boolean> => {
  const map = { custom: true } as Record<CategoryId, boolean>;
  for (const cat of packZh.categories) {
    map[cat.id] = true;
  }
  return map;
};

async function buildSampleDocxBuffer(options?: {
  corruptBodyXml?: boolean;
  missingBodyTag?: boolean;
}): Promise<ArrayBuffer> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="TitleHeading"><w:name w:val="Heading 1"/></w:style>
</w:styles>`,
  );

  zip.file(
    'word/numbering.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="10">
    <w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>
    <w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="10"/></w:num>
</w:numbering>`,
  );

  zip.file(
    'word/header1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>页眉联系邮箱：header@example.com</w:t></w:r></w:p>
</w:hdr>`,
  );

  zip.file(
    'word/footer1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>页脚电话：138-0013-8000</w:t></w:r></w:p>
</w:ftr>`,
  );

  zip.file(
    'word/comments.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:comment w:id="1"><w:p><w:r><w:t>批注邮箱：comment@example.com</w:t></w:r></w:p></w:comment>
</w:comments>`,
  );

  zip.file(
    'word/footnotes.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:footnote w:id="1"><w:p><w:r><w:t>脚注网址：https://secret.example.org/doc</w:t></w:r></w:p></w:footnote>
</w:footnotes>`,
  );

  zip.file(
    'word/endnotes.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:endnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:endnote w:id="1"><w:p><w:r><w:t>尾注微信：alice_wx01</w:t></w:r></w:p></w:endnote>
</w:endnotes>`,
  );

  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>绝密合同标题</dc:title>
  <dc:creator>张三</dc:creator>
  <cp:lastModifiedBy>李四</cp:lastModifiedBy>
  <dc:description>内部审阅</dc:description>
</cp:coreProperties>`,
  );

  zip.file('word/media/logo.png', new Uint8Array([137, 80, 78, 71]));

  let documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="TitleHeading"/></w:pPr>
      <w:r><w:t>保密协议</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
      <w:r><w:t>一级有序列表</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr></w:pPr>
      <w:r><w:t>二级无序列表</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>联系人手机：</w:t></w:r>
      <w:r><w:rPr><w:b/></w:rPr><w:t>138</w:t></w:r>
      <w:r><w:rPr><w:b/></w:rPr><w:t>-0013-8000</w:t></w:r>
      <w:r><w:t xml:space="preserve"> 与</w:t></w:r>
      <w:ins w:id="2"><w:r><w:t>新增邮箱：ins@example.com</w:t></w:r></w:ins>
      <w:del w:id="3"><w:r><w:delText>已删除旧邮箱：old@example.com</w:delText></w:r></w:del>
    </w:p>
    <w:p>
      <w:r>
        <mc:AlternateContent>
          <mc:Choice Requires="wps">
            <w:drawing><wps:txbx><w:txbxContent><w:p><w:r><w:t>文本框机构：星辰科技有限公司</w:t></w:r></w:p></w:txbxContent></wps:txbx></w:drawing>
          </mc:Choice>
          <mc:Fallback>
            <w:pict><v:textbox><w:txbxContent><w:p><w:r><w:t>文本框机构：星辰科技有限公司</w:t></w:r></w:p></w:txbxContent></v:textbox></w:pict>
          </mc:Fallback>
        </mc:AlternateContent>
      </w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:trPr><w:tblHeader/></w:trPr>
        <w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>合并表头</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>跨行项目</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>表格手机：13912345678</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p><w:r><w:t/></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>第二行</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:t>无表头属性首行</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>普通行</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

  if (options?.corruptBodyXml) {
    documentXml = '<w:document><w:body><w:p></w:document>';
  } else if (options?.missingBodyTag) {
    documentXml = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>';
  }

  zip.file('word/document.xml', documentXml);
  return zip.generateAsync({ type: 'arraybuffer' });
}

function buildSpansForDoc(parsedText: string) {
  const raw = runRuleEngine(
    parsedText,
    {
      enabledRules: allRulesEnabled(),
      whitelist: [],
      // Organization is NER-only in pack-zh except English suffix regex; pass customTerms to simulate a textbox entity hit
      customTerms: ['星辰科技有限公司'],
    },
    packZh,
  );
  const resolved = resolveConflicts(raw, new Set());
  const counters: Partial<Record<CategoryId, number>> = {};
  const map = new Map<string, string>();
  return toRedactionSpans(
    resolved,
    (key, cat) => {
      const existing = map.get(key);
      if (existing) return existing;
      const next = (counters[cat] ?? 0) + 1;
      counters[cat] = next;
      const tag = `[${cat.toUpperCase()}_${next}]`;
      map.set(key, tag);
      return tag;
    },
    packZh,
  );
}

describe('OOXML parser, lossless writeback, and export bundle', () => {
  beforeAll(() => {
    installXmlDomShim();
  });

  afterAll(() => {
    uninstallXmlDomShim();
  });

  it('parses structure, multi-level lists, tables, track changes, deduplicated textboxes, and auxiliary parts', async () => {
    const buffer = await buildSampleDocxBuffer();
    const parsed = await parseDocx(buffer);

    expect(parsed.hasImages).toBe(true);
    expect(parsed.headerSegmentIds).toHaveLength(1);
    expect(parsed.footerSegmentIds).toHaveLength(1);
    expect(parsed.commentSegmentIds).toHaveLength(1);
    expect(parsed.footnoteSegmentIds).toHaveLength(1);
    expect(parsed.endnoteSegmentIds).toHaveLength(1);

    // Non-body segments must use undefined blockIndex (never -1)
    const headerSeg = parsed.segments.find((s) => s.id === parsed.headerSegmentIds[0]);
    expect(headerSeg?.blockIndex).toBeUndefined();

    // Heading & multi-level list fidelity
    const titleSeg = parsed.segments.find((s) => s.text === '保密协议');
    expect(titleSeg?.style.headingLevel).toBe(1);
    const lvl0 = parsed.segments.find((s) => s.text === '一级有序列表');
    const lvl1 = parsed.segments.find((s) => s.text === '二级无序列表');
    expect(lvl0?.style.listOrdered).toBe(true);
    expect(lvl0?.style.listLevel).toBe(0);
    expect(lvl1?.style.listOrdered).toBe(false);
    expect(lvl1?.style.listLevel).toBe(1);

    // <w:ins> kept, <w:del> skipped
    expect(parsed.extractedText).toContain('ins@example.com');
    expect(parsed.extractedText).not.toContain('old@example.com');

    // <mc:Fallback> must NOT duplicate textbox extraction
    const tbMatches = parsed.extractedText.match(/文本框机构：星辰科技有限公司/g) ?? [];
    expect(tbMatches).toHaveLength(1);

    // Merged table cells & strict tblHeader handling
    const tables = parsed.bodyBlocks.filter((b) => b.type === 'table');
    expect(tables).toHaveLength(2);
    expect(tables[0].rows[0].cells[0]).toMatchObject({ colSpan: 2, isHeader: true });
    expect(tables[0].rows[1].cells[0]).toMatchObject({ rowSpan: 2 });
    expect(tables[1].rows[0].cells[0].isHeader).toBe(false);
  });

  it('rejects malformed XML and missing w:body with explicit errors', async () => {
    const corrupt = await buildSampleDocxBuffer({ corruptBodyXml: true });
    await expect(parseDocx(corrupt)).rejects.toThrow(/Malformed XML/i);

    const missingBody = await buildSampleDocxBuffer({ missingBodyTag: true });
    await expect(parseDocx(missingBody)).rejects.toThrow(/missing w:body/i);
  });

  it('does not flag DrawingML/VML shapes or textboxes as images when no blip/imagedata/media exists', async () => {
    const buildXmlOnlyDocx = async (bodyInnerXml: string) => {
      const zip = new JSZip();
      zip.file(
        'word/document.xml',
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
  xmlns:v="urn:schemas-microsoft-com:vml">
  <w:body>${bodyInnerXml}</w:body>
</w:document>`,
      );
      return zip.generateAsync({ type: 'arraybuffer' });
    };

    const shapeTextboxDocx = await buildXmlOnlyDocx(`
      <w:p>
        <w:r>
          <w:drawing>
            <wp:inline>
              <a:graphic>
                <a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
                  <wps:wsp><wps:txbx><w:txbxContent><w:p><w:r><w:t>纯文本框内容</w:t></w:r></w:p></w:txbxContent></wps:txbx></wps:wsp>
                </a:graphicData>
              </a:graphic>
            </wp:inline>
          </w:drawing>
        </w:r>
      </w:p>
      <w:p>
        <w:r><w:pict><v:textbox><w:txbxContent><w:p><w:r><w:t>VML文本框</w:t></w:r></w:p></w:txbxContent></v:textbox></w:pict></w:r>
      </w:p>
    `);
    const parsedTextboxOnly = await parseDocx(shapeTextboxDocx);
    expect(parsedTextboxOnly.hasImages).toBe(false);

    const blipImageDocx = await buildXmlOnlyDocx(`
      <w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData><a:blip/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
    `);
    expect((await parseDocx(blipImageDocx)).hasImages).toBe(true);

    const vmlImageDocx = await buildXmlOnlyDocx(`
      <w:p><w:r><w:pict><v:shape><v:imagedata/></v:shape></w:pict></w:r></w:p>
    `);
    expect((await parseDocx(vmlImageDocx)).hasImages).toBe(true);
  });

  it('writes back split runs losslessly, preserves styles, clears core metadata, and packages glossary zip', async () => {
    const buffer = await buildSampleDocxBuffer();
    const parsed = await parseDocx(buffer);
    const spans = buildSpansForDoc(parsed.extractedText);

    const redactedBlob = await exportRedactedDocx(buffer, parsed, spans);
    const outZip = await JSZip.loadAsync(await redactedBlob.arrayBuffer());

    const outDocXml = await outZip.file('word/document.xml')?.async('string');
    expect(outDocXml).toBeDefined();
    expect(outDocXml).toContain('<w:b/>');
    expect(outDocXml).not.toContain('138-0013-8000');
    expect(outDocXml).not.toContain('ins@example.com');
    expect(outDocXml).not.toContain('星辰科技有限公司');
    expect(outDocXml).not.toContain('13912345678');
    // <w:del> old text must remain untouched
    expect(outDocXml).toContain('old@example.com');

    // Header/footer/comments/footnotes/endnotes redacted
    expect(await outZip.file('word/header1.xml')?.async('string')).not.toContain('header@example.com');
    expect(await outZip.file('word/footer1.xml')?.async('string')).not.toContain('138-0013-8000');
    expect(await outZip.file('word/comments.xml')?.async('string')).not.toContain('comment@example.com');
    expect(await outZip.file('word/footnotes.xml')?.async('string')).not.toContain('https://secret.example.org/doc');
    expect(await outZip.file('word/endnotes.xml')?.async('string')).not.toContain('alice_wx01');

    // Metadata cleared
    const outCore = await outZip.file('docProps/core.xml')?.async('string');
    expect(outCore).not.toContain('张三');
    expect(outCore).not.toContain('李四');
    expect(outCore).not.toContain('绝密合同标题');

    // Bundle export: single file without glossary -> direct .docx
    const batchItem: DocxBatchItem = {
      id: 'doc-1',
      name: '保密协议.docx',
      size: buffer.byteLength,
      buffer,
      status: 'ready',
      parsed,
      spans,
      manualMarks: [],
      disabledOccurrences: {},
    };
    const naming = namingFromEditionMessages(zhMessages);
    const directBundle = await createDocxExportBundle([batchItem], {
      includeGlossary: false,
      rulePack: packZh,
      naming,
    });
    expect(directBundle.filename).toBe('保密协议_已脱敏.docx');
    expect(directBundle.glossaryCount).toBe(0);

    // Bundle export: multi-doc with glossary -> .zip with .json + UTF-8 BOM 5-col .csv
    const secondBuffer = await buildSampleDocxBuffer();
    const secondParsed = await parseDocx(secondBuffer);
    const secondItem: DocxBatchItem = {
      ...batchItem,
      id: 'doc-2',
      name: '附件.docx',
      buffer: secondBuffer,
      parsed: secondParsed,
      spans: buildSpansForDoc(secondParsed.extractedText),
    };
    const zipBundle = await createDocxExportBundle([batchItem, secondItem], {
      includeGlossary: true,
      rulePack: packZh,
      naming,
    });
    expect(zipBundle.filename).toMatch(/^隐墨_脱敏导出_\d{8}_\d{4}\.zip$/);

    const archive = await JSZip.loadAsync(await zipBundle.blob.arrayBuffer());
    expect(archive.file('保密协议_已脱敏.docx')).not.toBeNull();
    expect(archive.file('附件_已脱敏.docx')).not.toBeNull();

    const glossaryJsonText = await archive.file('导出词表.json')?.async('string');
    expect(glossaryJsonText).toBeDefined();
    const glossaryV2 = JSON.parse(glossaryJsonText!) as {
      version: number;
      entries: MappingEntry[];
    };
    expect(glossaryV2.version).toBe(2);
    const entries = glossaryV2.entries;
    expect(entries.length).toBeGreaterThan(0);

    // Must be directly compatible with restore scanner
    const firstPhoneEntry = entries.find((e) => e.original === '138-0013-8000');
    expect(firstPhoneEntry).toBeDefined();
    const restoreMatches = scanRestoreTokens(
      `请回拨 ${firstPhoneEntry!.placeholder}`,
      entries,
      { fullwidthCompat: true, rulePack: packZh },
    );
    expect(restoreMatches).toHaveLength(1);
    expect(restoreMatches[0]).toMatchObject({ matched: true, original: '138-0013-8000' });

    const csvText = await archive.file('导出词表.csv')?.async('string');
    expect(csvText).toBeDefined();
    expect(csvText!.startsWith('\uFEFF')).toBe(true);
    const csvLines = csvText!.slice(1).split('\r\n');
    expect(csvLines[0]).toBe('代号,原文,类别,出现次数,来源文档');
    expect(csvLines.some((line: string) => line.includes('保密协议.docx; 附件.docx'))).toBe(true);
  });
});
