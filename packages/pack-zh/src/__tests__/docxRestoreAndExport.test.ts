import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  analyzeDocxRestoreMatches,
  buildEffectiveRestoreEntries,
  buildRestoredDocxFilename,
  createRestoredDocxExportBundle,
  exportRestoredDocx,
  namingFromEditionMessages,
  parseDocx,
  scanRestoreTokens,
  type MappingEntry,
  type RestoreDocxItem,
} from '@docveil/core/engine';
import { packZh, zhMessages } from '../index';
import {
  installXmlDomShim,
  uninstallXmlDomShim,
} from '../../../core/src/__tests__/helpers/xmlDomShim';

async function buildRedactedDocxBuffer(): Promise<ArrayBuffer> {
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
    'word/header1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>页眉联系：[邮箱1]</w:t></w:r></w:p>
</w:hdr>`,
  );

  zip.file(
    'word/footer1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>页脚手机：【手机1】</w:t></w:r></w:p>
</w:ftr>`,
  );

  zip.file(
    'word/comments.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:comment w:id="1"><w:p><w:r><w:t>请核对 [人名1] 的签署权限</w:t></w:r></w:p></w:comment>
</w:comments>`,
  );

  zip.file(
    'word/footnotes.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:footnote w:id="1"><w:p><w:r><w:t>脚注地址：[网址1]</w:t></w:r></w:p></w:footnote>
</w:footnotes>`,
  );

  zip.file(
    'word/endnotes.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:endnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:endnote w:id="1"><w:p><w:r><w:t>尾注微信：[微信1]</w:t></w:r></w:p></w:endnote>
</w:endnotes>`,
  );

  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>AI 审阅后正式合同</dc:title>
  <dc:creator>王律师</dc:creator>
  <cp:lastModifiedBy>法务复核组</cp:lastModifiedBy>
  <dc:description>保留元数据测试</dc:description>
</cp:coreProperties>`,
  );

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml">
  <w:body>
    <w:p>
      <w:r><w:t>甲方代表：</w:t></w:r>
      <w:r><w:rPr><w:b/><w:color w:val="FF0000"/></w:rPr><w:t>[人名</w:t></w:r>
      <w:r><w:t>1]</w:t></w:r>
      <w:r><w:t xml:space="preserve"> 联系电话 </w:t></w:r>
      <w:r><w:t>【手</w:t></w:r>
      <w:r><w:t>机1】</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>保留空格测试：</w:t></w:r>
      <w:r><w:t>[空格词1]</w:t></w:r>
      <w:r><w:t> 跳过项：[跳过1] 模糊项不匹配：人名1 [ 人名1 ]</w:t></w:r>
    </w:p>
    <w:p>
      <w:ins w:id="10"><w:r><w:t>新增条款归属 [机构1]</w:t></w:r></w:ins>
      <w:del w:id="11"><w:r><w:delText>已删除条款 [人名1]</w:delText></w:r></w:del>
    </w:p>
    <w:p>
      <w:r>
        <mc:AlternateContent>
          <mc:Choice Requires="wps">
            <w:drawing><wps:txbx><w:txbxContent><w:p><w:r><w:t>文本框签约方：[机构1]</w:t></w:r></w:p></w:txbxContent></wps:txbx></w:drawing>
          </mc:Choice>
          <mc:Fallback>
            <w:pict><v:textbox><w:txbxContent><w:p><w:r><w:t>文本框签约方：[机构1]</w:t></w:r></w:p></w:txbxContent></v:textbox></w:pict>
          </mc:Fallback>
        </mc:AlternateContent>
      </w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:trPr><w:tblHeader/></w:trPr>
        <w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>签约方清单：[机构1]</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>[人名1]</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>表格邮箱：[邮箱1]</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p><w:r><w:t/></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>未匹配项：[人名99]</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

  zip.file('word/document.xml', documentXml);
  return zip.generateAsync({ type: 'arraybuffer' });
}

const vaultEntries: MappingEntry[] = [
  { id: 'v-1', original: '本地张三', normalizedKey: 'person:本地张三', placeholder: '[人名1]', category: 'person', createdAt: 1 },
  { id: 'v-2', original: '555-0100', normalizedKey: 'cn_mobile:5550100', placeholder: '[手机1]', category: 'cn_mobile', createdAt: 2 },
  { id: 'v-3', original: 'user@example.com', normalizedKey: 'email:user@example.com', placeholder: '[邮箱1]', category: 'email', createdAt: 3 },
  { id: 'v-4', original: '本地星辰科技', normalizedKey: 'organization:本地星辰科技', placeholder: '[机构1]', category: 'organization', createdAt: 4 },
  { id: 'v-5', original: 'https://example.org/doc', normalizedKey: 'network:https://example.org/doc', placeholder: '[网址1]', category: 'network', createdAt: 5 },
  { id: 'v-6', original: 'demo_handle', normalizedKey: 'wechat:demo_handle', placeholder: '[微信1]', category: 'wechat', createdAt: 6 },
  { id: 'v-7', original: '不应被还原', normalizedKey: 'custom:跳过', placeholder: '[跳过1]', category: 'custom', createdAt: 7 },
  { id: 'v-8', original: ' 带前后空格 ', normalizedKey: 'custom:空格词', placeholder: '[空格词1]', category: 'custom', createdAt: 8 },
];

const importedGlossaryEntries: MappingEntry[] = [
  { id: 'g-1', original: '词表张三', normalizedKey: 'person:词表张三', placeholder: '[人名1]', category: 'person', createdAt: 10 },
  { id: 'g-2', original: '词表星辰有限公司', normalizedKey: 'organization:词表星辰有限公司', placeholder: '[机构1]', category: 'organization', createdAt: 11 },
];

describe('OOXML restore writeback, three-layer priority, and restore export bundle', () => {
  beforeAll(() => {
    installXmlDomShim();
  });

  afterAll(() => {
    uninstallXmlDomShim();
  });

  it('restores split runs, all auxiliary parts, textbox fallbacks, preserves styles & core metadata, and respects priority & skip switches', async () => {
    const buffer = await buildRedactedDocxBuffer();
    const parsed = await parseDocx(buffer);

    const effective = buildEffectiveRestoreEntries(
      vaultEntries,
      importedGlossaryEntries,
      { '[人名1]': '行内张总' },
      packZh,
    );

    const matches = scanRestoreTokens(parsed.extractedText, effective, {
      fullwidthCompat: true,
      rulePack: packZh,
    });
    const analysis = analyzeDocxRestoreMatches(parsed, matches);

    expect(analysis.commentMatchCount).toBe(1);
    expect(analysis.grouped[0]).toMatchObject({ placeholder: '[人名99]', matched: false });
    expect(analysis.grouped.find((g) => g.placeholder === '[人名1]')).toMatchObject({
      original: '行内张总',
      matched: true,
      source: 'override',
    });
    expect(analysis.grouped.find((g) => g.placeholder === '[机构1]')).toMatchObject({
      original: '词表星辰有限公司',
      matched: true,
      source: 'imported_glossary',
    });
    expect(analysis.grouped.find((g) => g.placeholder === '[邮箱1]')).toMatchObject({
      original: 'user@example.com',
      matched: true,
      source: 'mapping_vault',
    });

    const restoredBlob = await exportRestoredDocx(buffer, parsed, {
      entries: effective,
      disabledPlaceholders: new Set(['[跳过1]']),
      fullwidthCompat: true,
      rulePack: packZh,
    });

    const outZip = await JSZip.loadAsync(await restoredBlob.arrayBuffer());
    const outDocXml = await outZip.file('word/document.xml')?.async('string');
    expect(outDocXml).toBeDefined();

    expect(outDocXml).toContain('<w:b/>');
    expect(outDocXml).toContain('w:val="FF0000"');
    expect(outDocXml).toContain('>行内张总</w:t>');
    expect(outDocXml).toContain('555-0100');
    expect(outDocXml).not.toContain('【手机1】');
    expect(outDocXml).toMatch(/xml:space="preserve"[^>]*> 带前后空格 <\/w:t>/);
    expect(outDocXml).toContain('[跳过1]');
    expect(outDocXml).toContain('模糊项不匹配：人名1 [ 人名1 ]');
    expect(outDocXml).toContain('[人名99]');
    expect(outDocXml).toContain('新增条款归属 词表星辰有限公司');
    expect(outDocXml).toContain('<w:delText>已删除条款 [人名1]</w:delText>');
    expect((outDocXml!.match(/文本框签约方：词表星辰有限公司/g) ?? []).length).toBe(2);
    expect(outDocXml).toContain('签约方清单：词表星辰有限公司');
    expect(outDocXml).toContain('表格邮箱：user@example.com');

    expect(await outZip.file('word/header1.xml')?.async('string')).toContain('页眉联系：user@example.com');
    expect(await outZip.file('word/footer1.xml')?.async('string')).toContain('页脚手机：555-0100');
    expect(await outZip.file('word/comments.xml')?.async('string')).toContain('请核对 行内张总 的签署权限');
    expect(await outZip.file('word/footnotes.xml')?.async('string')).toContain('脚注地址：https://example.org/doc');
    expect(await outZip.file('word/endnotes.xml')?.async('string')).toContain('尾注微信：demo_handle');

    const outCore = await outZip.file('docProps/core.xml')?.async('string');
    expect(outCore).toContain('AI 审阅后正式合同');
    expect(outCore).toContain('王律师');
    expect(outCore).toContain('法务复核组');
    expect(outCore).toContain('保留元数据测试');
  });

  it('respects fullwidthCompat=false by leaving 【】 tags untouched', async () => {
    const buffer = await buildRedactedDocxBuffer();
    const parsed = await parseDocx(buffer);
    const effective = buildEffectiveRestoreEntries(vaultEntries, null, {}, packZh);

    const restoredBlob = await exportRestoredDocx(buffer, parsed, {
      entries: effective,
      disabledPlaceholders: new Set(),
      fullwidthCompat: false,
      rulePack: packZh,
    });

    const outZip = await JSZip.loadAsync(await restoredBlob.arrayBuffer());
    expect(await outZip.file('word/footer1.xml')?.async('string')).toContain('【手机1】');
    expect(await outZip.file('word/header1.xml')?.async('string')).toContain('user@example.com');
  });

  it('generates smart filenames and packages single .docx or multi-doc .zip bundles', async () => {
    expect(buildRestoredDocxFilename('保密协议_已脱敏.docx', '_已还原')).toBe('保密协议_已还原.docx');
    expect(buildRestoredDocxFilename('contract_redacted.docx', '_已还原')).toBe('contract_已还原.docx');
    expect(buildRestoredDocxFilename('普通合同.docx', '_已还原')).toBe('普通合同_已还原.docx');
    expect(buildRestoredDocxFilename('contract_redacted.docx', '_restored')).toBe('contract_restored.docx');
    expect(buildRestoredDocxFilename('保密协议_已脱敏.docx', '_restored')).toBe('保密协议_restored.docx');

    const buffer1 = await buildRedactedDocxBuffer();
    const parsed1 = await parseDocx(buffer1);
    const item1: RestoreDocxItem = {
      id: 'r-1',
      name: '保密协议_已脱敏.docx',
      size: buffer1.byteLength,
      buffer: buffer1,
      status: 'ready',
      parsed: parsed1,
    };

    const effective = buildEffectiveRestoreEntries(vaultEntries, importedGlossaryEntries, {}, packZh);
    const naming = namingFromEditionMessages(zhMessages);

    const singleBundle = await createRestoredDocxExportBundle([item1], {
      entries: effective,
      disabledPlaceholders: new Set(),
      fullwidthCompat: true,
      rulePack: packZh,
      naming,
    });
    expect(singleBundle.filename).toBe('保密协议_已还原.docx');
    expect(singleBundle.exportedCount).toBe(1);

    const buffer2 = await buildRedactedDocxBuffer();
    const parsed2 = await parseDocx(buffer2);
    const item2: RestoreDocxItem = {
      id: 'r-2',
      name: '保密协议.docx',
      size: buffer2.byteLength,
      buffer: buffer2,
      status: 'ready',
      parsed: parsed2,
    };

    const zipBundle = await createRestoredDocxExportBundle([item1, item2], {
      entries: effective,
      disabledPlaceholders: new Set(),
      fullwidthCompat: true,
      rulePack: packZh,
      naming,
    });
    expect(zipBundle.filename).toMatch(/^隐墨_还原导出_\d{8}_\d{4}\.zip$/);
    expect(zipBundle.exportedCount).toBe(2);

    const archive = await JSZip.loadAsync(await zipBundle.blob.arrayBuffer());
    expect(archive.file('保密协议_已还原.docx')).not.toBeNull();
    expect(archive.file('保密协议_已还原_2.docx')).not.toBeNull();

    // Exported files must NEVER contain preview shading (<w:shd>)
    const exportedDocXml = await (
      await JSZip.loadAsync(await singleBundle.blob.arrayBuffer())
    )
      .file('word/document.xml')
      ?.async('string');
    expect(exportedDocXml).not.toContain('w:shd');
  });

  it('injects category-colored <w:shd> shading only in preview mode while preserving styles and keeping same-run multi-replacements accurate', async () => {
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>甲方 [人名1] 与 [机构1] 签约</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`,
    );
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    const parsed = await parseDocx(buffer);
    const effective = buildEffectiveRestoreEntries(
      vaultEntries,
      importedGlossaryEntries,
      { '[人名1]': '行内张总' },
      packZh,
    );

    const previewBlob = await exportRestoredDocx(buffer, parsed, {
      entries: effective,
      disabledPlaceholders: new Set(),
      fullwidthCompat: true,
      highlightRestored: true,
      rulePack: packZh,
    });
    const previewZip = await JSZip.loadAsync(await previewBlob.arrayBuffer());
    const previewXml = await previewZip.file('word/document.xml')?.async('string');
    expect(previewXml).toBeDefined();

    // Person -> indigo (INK_BLUE: DCE8F2), Organization -> violet (INK_BLUE: DCE8F2)
    expect(previewXml).toContain('w:fill="DCE8F2"');
    const fillMatches = previewXml!.match(/w:fill="DCE8F2"/g) ?? [];
    expect(fillMatches.length).toBeGreaterThanOrEqual(2);
    // Start Run bold style preserved on highlighted runs, surrounding text intact
    expect(previewXml).toContain('>行内张总</w:t>');
    expect(previewXml).toContain('>词表星辰有限公司</w:t>');
    expect(previewXml).toContain('>甲方 </w:t>');
    expect(previewXml).toContain('> 与 </w:t>');
    expect(previewXml).toContain('> 签约</w:t>');
    // Re-parsing preview doc yields exact clean restored text
    const reparsed = await parseDocx(await previewBlob.arrayBuffer());
    expect(reparsed.extractedText).toBe('甲方 行内张总 与 词表星辰有限公司 签约');

    // Non-preview export has zero <w:shd>
    const exportBlob = await exportRestoredDocx(buffer, parsed, {
      entries: effective,
      disabledPlaceholders: new Set(),
      fullwidthCompat: true,
      highlightRestored: false,
      rulePack: packZh,
    });
    const exportXml = await (await JSZip.loadAsync(await exportBlob.arrayBuffer()))
      .file('word/document.xml')
      ?.async('string');
    expect(exportXml).not.toContain('w:shd');
    expect(exportXml).toContain('甲方 行内张总 与 词表星辰有限公司 签约');
  });
});
