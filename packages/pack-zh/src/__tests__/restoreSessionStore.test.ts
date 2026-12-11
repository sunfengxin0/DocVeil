import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import {
  buildEffectiveRestoreEntries,
  scanRestoreTokens,
  type MappingEntry,
} from '@docveil/core/engine';
import {
  importRestoreFilesIntoStore,
  initRestoreStoreForEdition,
  selectActiveRestoreDocx,
  setMappingRulePackForTesting,
  useMappingStore,
  useRestoreStore,
  type RestoreInputFile,
} from '@docveil/core/ui';
import { packZh, zhEditionConfig } from '../index';
import {
  installXmlDomShim,
  uninstallXmlDomShim,
} from '../../../core/src/__tests__/helpers/xmlDomShim';

async function makeMinimalDocxBuffer(text: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: 'arraybuffer' });
}

function makeMemoryFile(
  name: string,
  payload: ArrayBuffer | string,
  sizeOverride?: number,
): RestoreInputFile {
  const isText = typeof payload === 'string';
  const buf = isText ? new TextEncoder().encode(payload).buffer : payload;
  return {
    name,
    size: sizeOverride ?? buf.byteLength,
    arrayBuffer: async () => buf.slice(0),
    text: async () => (isText ? payload : new TextDecoder().decode(buf)),
  };
}

describe('Restore session store, file triage, priority, and read-only mapping vault zero side-effects', () => {
  const origStorage = (globalThis as unknown as { localStorage?: Storage }).localStorage;
  let storageMap: Map<string, string>;
  let setItemSpy: ReturnType<typeof vi.fn>;
  let removeItemSpy: ReturnType<typeof vi.fn>;
  let clearSpy: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    installXmlDomShim();
    storageMap = new Map<string, string>();
    setItemSpy = vi.fn((key: string, val: string) => {
      storageMap.set(key, val);
    });
    removeItemSpy = vi.fn((key: string) => {
      storageMap.delete(key);
    });
    clearSpy = vi.fn(() => {
      storageMap.clear();
    });

    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      get length() {
        return storageMap.size;
      },
      clear: clearSpy as unknown as () => void,
      getItem: (key: string) => storageMap.get(key) ?? null,
      key: (idx: number) => [...storageMap.keys()][idx] ?? null,
      removeItem: removeItemSpy as unknown as (key: string) => void,
      setItem: setItemSpy as unknown as (key: string, val: string) => void,
    };
  });

  afterAll(() => {
    uninstallXmlDomShim();
    (globalThis as unknown as { localStorage?: Storage }).localStorage = origStorage;
  });

  beforeEach(() => {
    setMappingRulePackForTesting(packZh);
    initRestoreStoreForEdition(zhEditionConfig);
    useRestoreStore.getState().clearRestoreSession();
    useMappingStore.getState().clearAll();
    useMappingStore.getState().commitEntries(
      [
        {
          original: '本地张三',
          normalizedKey: 'person:本地张三',
          placeholder: '[人名1]',
          category: 'person',
        },
        {
          original: '本地星辰科技',
          normalizedKey: 'organization:本地星辰科技',
          placeholder: '[机构1]',
          category: 'organization',
        },
      ],
      { person: 1, organization: 1 },
    );

    // Reset spies AFTER seeding local mapping vault so any write during restore triggers failure
    setItemSpy.mockClear();
    removeItemSpy.mockClear();
    clearSpy.mockClear();
  });

  it('auto-triages .docx and .json files, deduplicates names, isolates errors, and falls back to text mode on removal', async () => {
    const doc1Buf = await makeMinimalDocxBuffer('甲方：[人名1]，机构：[机构1]');
    const doc2Buf = await makeMinimalDocxBuffer('附件联系人：[人名1]');
    const corruptBuf = new TextEncoder().encode('not-a-valid-zip').buffer;
    const glossaryJson = JSON.stringify({
      version: 2,
      entries: [
        {
          id: 'imp-1',
          original: '词表张三',
          normalizedKey: 'person:词表张三',
          placeholder: '[人名1]',
          category: 'person',
          createdAt: 100,
        },
      ] satisfies MappingEntry[],
      columnTransforms: [],
    });

    const result1 = await importRestoreFilesIntoStore([
      makeMemoryFile('合同.docx', doc1Buf),
      makeMemoryFile('导出词表.json', glossaryJson),
      makeMemoryFile('旧版.doc', new ArrayBuffer(16)),
      makeMemoryFile('超大文件.docx', new ArrayBuffer(16), 31 * 1024 * 1024),
      makeMemoryFile('损坏.docx', corruptBuf),
      makeMemoryFile('无效词表.json', '{not valid json'),
    ]);

    expect(result1.addedDocxIds).toHaveLength(2); // 合同.docx (ready) + 损坏.docx (error)
    expect(result1.glossaryLoaded).toBe(true);
    expect(result1.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(['legacy_doc', 'oversized', 'invalid_glossary']),
    );

    const stateAfterFirst = useRestoreStore.getState();
    expect(stateAfterFirst.mode).toBe('docx_batch');
    expect(stateAfterFirst.importedGlossary?.fileName).toBe('导出词表.json');
    expect(stateAfterFirst.importedGlossary?.entries).toHaveLength(1);
    expect(stateAfterFirst.docxBatch).toHaveLength(2);
    expect(stateAfterFirst.docxBatch[0]).toMatchObject({ name: '合同.docx', status: 'ready' });
    expect(stateAfterFirst.docxBatch[1]).toMatchObject({ name: '损坏.docx', status: 'error' });

    // Append duplicate filename -> auto-deduplicated as 合同 (2).docx
    const result2 = await importRestoreFilesIntoStore([makeMemoryFile('合同.docx', doc2Buf)]);
    expect(result2.addedDocxIds).toHaveLength(1);
    expect(useRestoreStore.getState().docxBatch.map((d) => d.name)).toEqual([
      '合同.docx',
      '损坏.docx',
      '合同 (2).docx',
    ]);

    // Remove all documents -> reverts cleanly to text mode
    const allIds = useRestoreStore.getState().docxBatch.map((d) => d.id);
    for (const id of allIds) {
      useRestoreStore.getState().removeDocxFile(id);
    }
    expect(useRestoreStore.getState().mode).toBe('text');
    expect(useRestoreStore.getState().activeDocxId).toBeNull();
    expect(selectActiveRestoreDocx(useRestoreStore.getState())).toBeNull();

    // Zero localStorage / mapping vault writes
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
    expect(clearSpy).not.toHaveBeenCalled();
    expect(useMappingStore.getState().entries.map((e) => e.original)).toEqual([
      '本地张三',
      '本地星辰科技',
    ]);
  });

  it('enforces inline override > imported glossary > vault priority, syncs skip/override across batch, and keeps vault strictly read-only', async () => {
    const doc1Buf = await makeMinimalDocxBuffer('主合同：[人名1]，签约方：[机构1]，未匹配：[人名9]');
    const doc2Buf = await makeMinimalDocxBuffer('补充协议：[人名1]，未匹配：[人名9]');
    const glossaryJson = JSON.stringify({
      version: 2,
      entries: [
        {
          id: 'imp-1',
          original: '词表张三',
          normalizedKey: 'person:词表张三',
          placeholder: '[人名1]',
          category: 'person',
          createdAt: 100,
        },
      ] satisfies MappingEntry[],
      columnTransforms: [],
    });

    await importRestoreFilesIntoStore([
      makeMemoryFile('主合同.docx', doc1Buf),
      makeMemoryFile('补充协议.docx', doc2Buf),
      makeMemoryFile('词表.json', glossaryJson),
    ]);

    const vaultBefore = JSON.stringify(useMappingStore.getState().entries);
    const countersBefore = JSON.stringify(useMappingStore.getState().counters);

    // 1. Imported glossary overrides vault for [人名1], while [机构1] falls back to vault
    const effective1 = buildEffectiveRestoreEntries(
      useMappingStore.getState().entries,
      useRestoreStore.getState().importedGlossary?.entries,
      useRestoreStore.getState().inlineOverrides,
      packZh,
    );
    expect(effective1.find((e) => e.placeholder === '[人名1]')?.original).toBe('词表张三');
    expect(effective1.find((e) => e.placeholder === '[机构1]')?.original).toBe('本地星辰科技');

    // 2. Inline override wins over imported glossary AND fills unmatched [人名9] across BOTH docs
    useRestoreStore.getState().setInlineOverride('[人名1]', '行内临时张三');
    useRestoreStore.getState().setInlineOverride('[人名9]', '补充王五');
    useRestoreStore.getState().togglePlaceholderDisabled('[机构1]');

    const state = useRestoreStore.getState();
    const effective2 = buildEffectiveRestoreEntries(
      useMappingStore.getState().entries,
      state.importedGlossary?.entries,
      state.inlineOverrides,
      packZh,
    );

    for (const doc of state.docxBatch) {
      const matches = scanRestoreTokens(doc.parsed!.extractedText, effective2, {
        fullwidthCompat: state.fullwidthCompat,
        rulePack: packZh,
      });
      expect(matches.find((m) => m.canonicalPlaceholder === '[人名1]')?.original).toBe('行内临时张三');
      expect(matches.find((m) => m.canonicalPlaceholder === '[人名9]')?.original).toBe('补充王五');
    }
    expect(state.disabledPlaceholders['[机构1]']).toBe(true);

    // 3. Clearing inline override reverts [人名1] back to imported glossary; unloading imported glossary reverts to vault
    useRestoreStore.getState().clearInlineOverride('[人名1]');
    const effective3 = buildEffectiveRestoreEntries(
      useMappingStore.getState().entries,
      useRestoreStore.getState().importedGlossary?.entries,
      useRestoreStore.getState().inlineOverrides,
      packZh,
    );
    expect(effective3.find((e) => e.placeholder === '[人名1]')?.original).toBe('词表张三');

    useRestoreStore.getState().clearImportedGlossary();
    const effective4 = buildEffectiveRestoreEntries(
      useMappingStore.getState().entries,
      useRestoreStore.getState().importedGlossary?.entries,
      useRestoreStore.getState().inlineOverrides,
      packZh,
    );
    expect(effective4.find((e) => e.placeholder === '[人名1]')?.original).toBe('本地张三');

    // Strict zero-side-effect verification on mapping vault and localStorage
    expect(JSON.stringify(useMappingStore.getState().entries)).toBe(vaultBefore);
    expect(JSON.stringify(useMappingStore.getState().counters)).toBe(countersBefore);
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
    expect(clearSpy).not.toHaveBeenCalled();
  });
});
