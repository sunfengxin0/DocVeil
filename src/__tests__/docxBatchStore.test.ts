import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { selectActiveDocx, useAppStore } from '@/store/useAppStore';
import { useMappingStore } from '@/store/useMappingStore';
import { expandManualMarks } from '@/engine/documents/manualMarks';
import type { DocxBatchItem, DocxParsedDocument, RedactionSpan } from '@/types';

function makeDummyBuffer(): ArrayBuffer {
  return new ArrayBuffer(8);
}

function makeSpan(overrides: Partial<RedactionSpan>): RedactionSpan {
  return {
    id: 'span-1',
    start: 0,
    end: 2,
    original: '张三',
    normalizedKey: 'person:张三',
    category: 'person',
    source: 'rule',
    placeholder: '[人名1]',
    enabled: true,
    ...overrides,
  };
}

describe('Multi-document .docx batch store, vault sync, and manual mark disambiguation', () => {
  const origStorage = (globalThis as unknown as { localStorage?: Storage }).localStorage;

  beforeAll(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key) => store.get(key) ?? null,
      key: (idx) => [...store.keys()][idx] ?? null,
      removeItem: (key) => {
        store.delete(key);
      },
      setItem: (key, val) => {
        store.set(key, val);
      },
    };
  });

  afterAll(() => {
    (globalThis as unknown as { localStorage?: Storage }).localStorage = origStorage;
  });

  beforeEach(() => {
    useAppStore.getState().clearWorkbench();
    useMappingStore.getState().clearAll();
  });

  it('appends .docx files with deduplicated filenames and falls back cleanly on removal', () => {
    const store = useAppStore.getState();
    const firstIds = store.addDocxFiles([
      { name: '合同.docx', size: 100, buffer: makeDummyBuffer() },
      { name: '附件.docx', size: 120, buffer: makeDummyBuffer() },
    ]);
    expect(firstIds).toHaveLength(2);
    expect(useAppStore.getState().inputMode).toBe('docx_batch');
    expect(useAppStore.getState().activeDocxId).toBe(firstIds[0]);

    const secondIds = useAppStore.getState().addDocxFiles([
      { name: '合同.docx', size: 110, buffer: makeDummyBuffer() },
    ]);
    expect(useAppStore.getState().docxBatch.map((d) => d.name)).toEqual([
      '合同.docx',
      '附件.docx',
      '合同 (2).docx',
    ]);

    // Remove active first item -> falls back to next item
    useAppStore.getState().removeDocxFile(firstIds[0]);
    expect(useAppStore.getState().activeDocxId).toBe(firstIds[1]);

    // Remove remaining files -> reverts to text mode
    useAppStore.getState().removeDocxFile(firstIds[1]);
    useAppStore.getState().removeDocxFile(secondIds[0]);
    expect(useAppStore.getState().inputMode).toBe('text');
    expect(useAppStore.getState().activeDocxId).toBeNull();
  });

  it('scopes toggle/term/category switches to active doc while syncing custom placeholders across batch', () => {
    const [id1, id2] = useAppStore.getState().addDocxFiles([
      { name: 'a.docx', size: 10, buffer: makeDummyBuffer() },
      { name: 'b.docx', size: 10, buffer: makeDummyBuffer() },
    ]);

    useAppStore.getState().updateDocxItem(id1, {
      status: 'ready',
      spans: [
        makeSpan({ id: 'a-1', start: 0, end: 2, original: '张三', normalizedKey: 'person:张三', placeholder: '[人名1]' }),
        makeSpan({ id: 'a-2', start: 10, end: 12, original: '张三', normalizedKey: 'person:张三', placeholder: '[人名1]' }),
      ],
    });
    useAppStore.getState().updateDocxItem(id2, {
      status: 'ready',
      spans: [
        makeSpan({ id: 'b-1', start: 0, end: 2, original: '张三', normalizedKey: 'person:张三', placeholder: '[人名1]' }),
      ],
    });

    useAppStore.getState().setActiveDocxId(id1);
    useAppStore.getState().toggleSpanEnabled('a-1');

    const batchAfterToggle = useAppStore.getState().docxBatch;
    expect(batchAfterToggle[0].spans[0].enabled).toBe(false);
    expect(batchAfterToggle[0].spans[1].enabled).toBe(true);
    expect(batchAfterToggle[1].spans[0].enabled).toBe(true);

    // setAllSameTermEnabled only affects active doc (id1)
    useAppStore.getState().setAllSameTermEnabled('person:张三', false);
    const batchAfterSameTerm = useAppStore.getState().docxBatch;
    expect(batchAfterSameTerm[0].spans.every((s) => !s.enabled)).toBe(true);
    expect(batchAfterSameTerm[1].spans[0].enabled).toBe(true);

    // setCustomPlaceholder propagates to all docs in batch
    useAppStore.getState().setCustomPlaceholder('person:张三', '[甲方代表]');
    const batchAfterRename = useAppStore.getState().docxBatch;
    expect(batchAfterRename[0].spans[0].placeholder).toBe('[甲方代表]');
    expect(batchAfterRename[1].spans[0].placeholder).toBe('[甲方代表]');

    const active = selectActiveDocx(useAppStore.getState());
    expect(active?.id).toBe(id1);
  });

  it('updates existing vault entry when placeholder is renamed and re-exported without collision', () => {
    const vault = useMappingStore.getState();
    vault.commitEntries(
      [
        { original: '张三', normalizedKey: 'person:张三', placeholder: '[人名1]', category: 'person' },
        { original: '李四', normalizedKey: 'person:李四', placeholder: '[人名2]', category: 'person' },
      ],
      { person: 2 },
    );

    // Rename 张三 -> [甲方代表] (unused): must update existing entry
    useMappingStore.getState().commitEntries(
      [{ original: '张三', normalizedKey: 'person:张三', placeholder: '[甲方代表]', category: 'person' }],
      { person: 2 },
    );
    const entries = useMappingStore.getState().entries;
    expect(entries.find((e) => e.normalizedKey === 'person:张三')?.placeholder).toBe('[甲方代表]');
    expect(entries).toHaveLength(2);

    // Attempt to rename 李四 -> [甲方代表] (already used by 张三): must not overwrite collision
    useMappingStore.getState().commitEntries(
      [{ original: '李四', normalizedKey: 'person:李四', placeholder: '[甲方代表]', category: 'person' }],
      { person: 2 },
    );
    expect(useMappingStore.getState().entries.find((e) => e.normalizedKey === 'person:李四')?.placeholder).toBe('[人名2]');
  });

  it('disambiguates repeated terms in the same block and resolves header/footer marks', () => {
    const parsed: DocxParsedDocument = {
      extractedText: '页眉甲方张三\n正文甲方张三与乙方张三共同签署',
      paragraphCount: 2,
      hasImages: false,
      segments: [
        {
          id: 'word/header1.xml::0',
          partPath: 'word/header1.xml',
          section: 'header',
          pIndexInPart: 0,
          blockIndex: undefined,
          text: '页眉甲方张三',
          start: 0,
          end: 6,
          style: {},
          runs: [],
        },
        {
          id: 'word/document.xml::0',
          partPath: 'word/document.xml',
          section: 'body',
          pIndexInPart: 0,
          blockIndex: 0,
          text: '正文甲方张三与乙方张三共同签署',
          start: 7,
          end: 22,
          style: {},
          runs: [],
        },
      ],
      bodyBlocks: [{ type: 'paragraph', blockIndex: 0, segmentId: 'word/document.xml::0' }],
      headerSegmentIds: ['word/header1.xml::0'],
      footerSegmentIds: [],
      commentSegmentIds: [],
      footnoteSegmentIds: [],
      endnoteSegmentIds: [],
    };

    const item: DocxBatchItem = {
      id: 'd1',
      name: 'test.docx',
      size: 100,
      buffer: makeDummyBuffer(),
      status: 'ready',
      parsed,
      spans: [],
      manualMarks: [],
      disabledOccurrences: {},
    };

    // Single-occurrence mark targeting second 张三 ("与乙方" before it) in block 0
    const bodyDetections = expandManualMarks(
      parsed.extractedText,
      [
        {
          id: 'm1',
          text: '张三',
          category: 'person',
          applyAll: false,
          blockIndex: 0,
          occurrenceInBlock: 1,
          contextBefore: '与乙方',
          contextAfter: '共同签署',
          sectionHint: 'body',
        },
      ],
      item,
    );
    expect(bodyDetections).toHaveLength(1);
    expect(parsed.extractedText.slice(bodyDetections[0].start - 2, bodyDetections[0].end + 2)).toBe('乙方张三共同');

    // Single-occurrence mark inside header (blockIndex is undefined)
    const headerDetections = expandManualMarks(
      parsed.extractedText,
      [
        {
          id: 'm2',
          text: '张三',
          category: 'person',
          applyAll: false,
          sectionHint: 'header',
          contextBefore: '页眉甲方',
        },
      ],
      item,
    );
    expect(headerDetections).toHaveLength(1);
    expect(headerDetections[0].start).toBe(4);
    expect(headerDetections[0].end).toBe(6);
  });
});
