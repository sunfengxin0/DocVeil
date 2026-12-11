import { describe, expect, it, beforeEach } from 'vitest';
import JSZip from 'jszip';
import {
  createDocxExportBundle,
  createRestoredDocxExportBundle,
  decodeTextBytes,
  exportRedactedTextDocument,
  exportRestoredTextDocument,
  getDocumentFileKind,
  namingFromEditionMessages,
  parseTextDocument,
  resolveConflicts,
  runRuleEngine,
  toRedactionSpans,
  type CategoryId,
  type DocxBatchItem,
  type MarkdownInlineNode,
  type RestoreDocxItem,
} from '@docveil/core/engine';
import {
  importRestoreFilesIntoStore,
  initRestoreStoreForEdition,
  useRestoreStore,
} from '@docveil/core/ui';
import { packZh, zhEditionConfig, zhMessages } from '../index';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function allRulesEnabled(): Record<CategoryId, boolean> {
  const map = { custom: true } as Record<CategoryId, boolean>;
  for (const cat of packZh.categories) {
    map[cat.id] = true;
  }
  return map;
}

function buildSpansForText(text: string, customTerms: string[]) {
  const raw = runRuleEngine(
    text,
    {
      enabledRules: allRulesEnabled(),
      whitelist: [],
      customTerms,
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
      const tag = cat === 'custom' ? `[敏感词${next}]` : `[${cat.toUpperCase()}_${next}]`;
      map.set(key, tag);
      return tag;
    },
    packZh,
  );
}

describe('Text & Markdown Document Processor', () => {
  it('detects file kinds for .docx, .md, .markdown, and .txt', () => {
    expect(getDocumentFileKind('contract.docx')).toBe('docx');
    expect(getDocumentFileKind('README.MD')).toBe('md');
    expect(getDocumentFileKind('notes.markdown')).toBe('md');
    expect(getDocumentFileKind('log.txt')).toBe('txt');
    expect(getDocumentFileKind('sheet.xlsx')).toBeNull();
  });

  it('decodes UTF-8, UTF-8 BOM, and GBK bytes and preserves UTF-8 BOM + CRLF on writeback', async () => {
    const raw = '项目代号：星辰计划\r\n状态：已确认\r\n';
    const utf8Bytes = new TextEncoder().encode(raw);
    const bomBytes = new Uint8Array(3 + utf8Bytes.length);
    bomBytes.set([0xef, 0xbb, 0xbf], 0);
    bomBytes.set(utf8Bytes, 3);

    const parsedBom = parseTextDocument(toArrayBuffer(bomBytes), 'txt');
    expect(parsedBom.encoding).toBe('utf-8-bom');
    expect(parsedBom.lineEnding).toBe('\r\n');
    expect(parsedBom.rawText).toBe(raw);

    const spans = buildSpansForText(parsedBom.rawText, ['星辰计划']);
    const redactedBlob = exportRedactedTextDocument(parsedBom, spans);
    const redactedBytes = new Uint8Array(await redactedBlob.arrayBuffer());
    expect(redactedBytes[0]).toBe(0xef);
    expect(redactedBytes[1]).toBe(0xbb);
    expect(redactedBytes[2]).toBe(0xbf);
    const redactedText = new TextDecoder('utf-8').decode(redactedBytes.subarray(3));
    expect(redactedText).toContain('[敏感词1]');
    expect(redactedText).toContain('\r\n');

    const parsedRedacted = parseTextDocument(toArrayBuffer(redactedBytes), 'txt');
    const restoredBlob = exportRestoredTextDocument(parsedRedacted, {
      entries: [
        {
          id: 'e1',
          original: '星辰计划',
          normalizedKey: 'custom:星辰计划',
          placeholder: '[敏感词1]',
          category: 'custom',
          createdAt: 0,
        },
      ],
      disabledPlaceholders: new Set(),
      fullwidthCompat: true,
    });
    const restoredBytes = new Uint8Array(await restoredBlob.arrayBuffer());
    expect(restoredBytes[0]).toBe(0xef);
    expect(restoredBytes[1]).toBe(0xbb);
    expect(restoredBytes[2]).toBe(0xbf);
    expect(new TextDecoder('utf-8').decode(restoredBytes.subarray(3))).toBe(raw);

    // GBK decoding ("测试" in GBK is 0xB2 0xE2 0xCA 0xD4)
    const gbkBytes = new Uint8Array([0xb2, 0xe2, 0xca, 0xd4]);
    const decodedGbk = decodeTextBytes(toArrayBuffer(gbkBytes));
    expect(decodedGbk.encoding).toBe('gbk');
    expect(decodedGbk.text).toBe('测试');
  });

  it('parses Markdown blocks, Frontmatter, GFM table/task list, code, links, images, and raw HTML safely with exact offsets', () => {
    const inlineDataUri = ['data', ':image/png;base64,AAAA'].join('');
    const rawHtmlLine = ['<', 'section>raw-block<', '/section>'].join('');
    const md = [
      '---',
      'project: 星辰计划',
      '---',
      '',
      '# 项目报告',
      '',
      '查看 **星辰计划** 或参考 `内部编号-01`。',
      '',
      '- [x] 已核对 星辰计划',
      '- [ ] 待确认',
      '',
      '| 模块 | 代号 |',
      '| :--- | ---: |',
      '| 核心 | 星辰计划 |',
      '',
      '```ts',
      'const code = "星辰计划";',
      '```',
      '',
      '链接：[文档](https://example.invalid/docs/star-plan)',
      '',
      '![本地架构图](./assets/arch.png)',
      '![远程图](https://example.invalid/photo.png)',
      `![内联图](${inlineDataUri})`,
      '',
      rawHtmlLine,
    ].join('\n');

    const parsed = parseTextDocument(toArrayBuffer(new TextEncoder().encode(md)), 'md');

    expect(parsed.kind).toBe('md');
    expect(parsed.hasImages).toBe(true);
    expect(parsed.frontmatter).not.toBeNull();
    expect(
      parsed.rawText.slice(parsed.frontmatter!.contentStart, parsed.frontmatter!.contentEnd),
    ).toBe('project: 星辰计划');

    const heading = parsed.blocks.find((b) => b.type === 'heading');
    expect(heading?.type).toBe('heading');
    if (heading?.type === 'heading') {
      expect(heading.level).toBe(1);
      const t = heading.children[0];
      expect(t.type).toBe('text');
      if (t.type === 'text') {
        expect(parsed.rawText.slice(t.start, t.end)).toBe('项目报告');
      }
    }

    const list = parsed.blocks.find((b) => b.type === 'list');
    expect(list?.type).toBe('list');
    if (list?.type === 'list') {
      expect(list.items[0].checked).toBe(true);
      expect(list.items[1].checked).toBe(false);
    }

    const table = parsed.blocks.find((b) => b.type === 'table');
    expect(table?.type).toBe('table');
    if (table?.type === 'table') {
      expect(table.headers.length).toBe(2);
      expect(table.headers[0].align).toBe('left');
      expect(table.headers[1].align).toBe('right');
      expect(table.rows.length).toBe(1);
      const cellNode = table.rows[0][1].children[0];
      expect(cellNode.type).toBe('text');
      if (cellNode.type === 'text') {
        expect(parsed.rawText.slice(cellNode.start, cellNode.end)).toBe('星辰计划');
      }
    }

    const codeBlock = parsed.blocks.find((b) => b.type === 'code_block');
    expect(codeBlock?.type).toBe('code_block');
    if (codeBlock?.type === 'code_block') {
      expect(codeBlock.language).toBe('ts');
      expect(parsed.rawText.slice(codeBlock.start, codeBlock.end)).toBe(
        'const code = "星辰计划";',
      );
    }

    const allInlines: MarkdownInlineNode[] = [];
    for (const b of parsed.blocks) {
      if (b.type === 'paragraph') allInlines.push(...b.children);
    }

    const link = allInlines.find((n) => n.type === 'link');
    expect(link?.type).toBe('link');
    if (link?.type === 'link') {
      expect(parsed.rawText.slice(link.hrefStart, link.hrefEnd)).toBe(
        'https://example.invalid/docs/star-plan',
      );
    }

    const images = allInlines.filter((n) => n.type === 'image');
    expect(images.length).toBe(3);
    if (images[0].type === 'image' && images[1].type === 'image' && images[2].type === 'image') {
      expect(images[0].imageKind).toBe('local');
      expect(parsed.rawText.slice(images[0].altStart, images[0].altEnd)).toBe('本地架构图');
      expect(parsed.rawText.slice(images[0].srcStart, images[0].srcEnd)).toBe('./assets/arch.png');

      expect(images[1].imageKind).toBe('remote');
      expect(images[2].imageKind).toBe('data');
    }

    const rawHtmlNode = allInlines.find(
      (n) => n.type === 'text' && n.text.includes(rawHtmlLine),
    );
    expect(rawHtmlNode).toBeDefined();
  });

  it('losslessly redacts Markdown preserving original syntax across Frontmatter, bold, code, and link href', async () => {
    const md = [
      '---',
      'project: 星辰计划',
      '---',
      '',
      '查看 **星辰计划**',
      '',
      '```js',
      'open("星辰计划")',
      '```',
      '',
      '[入口](https://example.invalid/星辰计划)',
    ].join('\n');

    const parsed = parseTextDocument(toArrayBuffer(new TextEncoder().encode(md)), 'md');
    const spans = buildSpansForText(parsed.rawText, ['星辰计划']);
    expect(spans.length).toBe(4);

    const blob = exportRedactedTextDocument(parsed, spans);
    const out = await blob.text();

    expect(out).toBe(
      [
        '---',
        'project: [敏感词1]',
        '---',
        '',
        '查看 **[敏感词1]**',
        '',
        '```js',
        'open("[敏感词1]")',
        '```',
        '',
        '[入口](https://example.invalid/[敏感词1])',
      ].join('\n'),
    );
  });
});

describe('Mixed Document Batch Export & Restore Bundles', () => {
  const naming = namingFromEditionMessages(zhMessages);

  beforeEach(() => {
    initRestoreStoreForEdition(zhEditionConfig);
    useRestoreStore.getState().returnToTextMode();
    useRestoreStore.getState().clearImportedGlossary();
  });

  it('exports single .md directly and mixed .md + .txt batch as .zip with glossary', async () => {
    const mdBuf = toArrayBuffer(new TextEncoder().encode('# 标题\n代号：星辰计划'));
    const txtBuf = toArrayBuffer(new TextEncoder().encode('备注：海王星项目'));
    const mdParsed = parseTextDocument(mdBuf, 'md');
    const txtParsed = parseTextDocument(txtBuf, 'txt');

    const mdSpans = buildSpansForText(mdParsed.rawText, ['星辰计划']);
    const txtSpans = buildSpansForText(txtParsed.rawText, ['海王星项目']);

    const mdItem: DocxBatchItem = {
      id: 'd1',
      name: 'notes.md',
      kind: 'md',
      size: mdBuf.byteLength,
      buffer: mdBuf,
      parsed: null,
      textParsed: mdParsed,
      spans: mdSpans,
      manualMarks: [],
      disabledOccurrences: {},
      status: 'ready',
    };
    const txtItem: DocxBatchItem = {
      id: 'd2',
      name: 'contact.txt',
      kind: 'txt',
      size: txtBuf.byteLength,
      buffer: txtBuf,
      parsed: null,
      textParsed: txtParsed,
      spans: txtSpans,
      manualMarks: [],
      disabledOccurrences: {},
      status: 'ready',
    };

    const singleRes = await createDocxExportBundle([mdItem], {
      includeGlossary: false,
      rulePack: packZh,
      naming,
    });
    expect(singleRes.filename).toBe('notes_已脱敏.md');
    expect(singleRes.glossaryCount).toBe(0);
    expect(await singleRes.blob.text()).toBe('# 标题\n代号：[敏感词1]');

    const batchRes = await createDocxExportBundle([mdItem, txtItem], {
      includeGlossary: true,
      rulePack: packZh,
      naming,
    });
    expect(batchRes.filename.endsWith('.zip')).toBe(true);
    const zip = await JSZip.loadAsync(await batchRes.blob.arrayBuffer());
    expect(await zip.file('notes_已脱敏.md')?.async('string')).toBe('# 标题\n代号：[敏感词1]');
    expect(await zip.file('contact_已脱敏.txt')?.async('string')).toBe('备注：[敏感词1]');
    expect(zip.file('导出词表.json')).not.toBeNull();
    expect(zip.file('导出词表.csv')).not.toBeNull();
  });

  it('imports .md and .txt files into RestoreStore and exports restored files', async () => {
    const mdFile = new File(['# 回复\n请参考 [敏感词1]'], 'reply.md', { type: 'text/markdown' });
    const txtFile = new File(['同步 [敏感词2]'], 'reply.txt', { type: 'text/plain' });

    const importRes = await importRestoreFilesIntoStore([mdFile, txtFile]);
    expect(importRes.warnings).toHaveLength(0);
    expect(importRes.addedDocxIds).toHaveLength(2);

    const state = useRestoreStore.getState();
    expect(state.mode).toBe('docx_batch');
    expect(state.docxBatch).toHaveLength(2);
    expect(state.docxBatch[0].kind).toBe('md');
    expect(state.docxBatch[1].kind).toBe('txt');
    expect(state.docxBatch[0].status).toBe('ready');
    expect(state.docxBatch[1].status).toBe('ready');

    const entries = [
      {
        id: 'm1',
        original: '星辰计划',
        normalizedKey: 'custom:星辰计划',
        placeholder: '[敏感词1]',
        category: 'custom' as const,
        createdAt: 0,
      },
      {
        id: 'm2',
        original: '海王星项目',
        normalizedKey: 'custom:海王星项目',
        placeholder: '[敏感词2]',
        category: 'custom' as const,
        createdAt: 0,
      },
    ];

    const singleRestore = await createRestoredDocxExportBundle(
      [state.docxBatch[0] as RestoreDocxItem],
      {
        entries,
        disabledPlaceholders: new Set(),
        fullwidthCompat: true,
        rulePack: packZh,
        naming,
      },
    );
    expect(singleRestore.filename).toBe('reply_已还原.md');
    expect(await singleRestore.blob.text()).toBe('# 回复\n请参考 星辰计划');

    const zipRestore = await createRestoredDocxExportBundle(state.docxBatch, {
      entries,
      disabledPlaceholders: new Set(),
      fullwidthCompat: true,
      rulePack: packZh,
      naming,
    });
    expect(zipRestore.filename.endsWith('.zip')).toBe(true);
    const zip = await JSZip.loadAsync(await zipRestore.blob.arrayBuffer());
    expect(await zip.file('reply_已还原.md')?.async('string')).toBe('# 回复\n请参考 星辰计划');
    expect(await zip.file('reply_已还原.txt')?.async('string')).toBe('同步 海王星项目');
  });
});
