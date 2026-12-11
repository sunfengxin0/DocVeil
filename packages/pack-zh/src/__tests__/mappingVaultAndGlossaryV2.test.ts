import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildExportGlossaryV2,
  parseImportedGlossaryJson,
  serializeGlossaryV2Json,
  SPREADSHEET_VAULT_COMMIT_THRESHOLD,
  shouldPromptVaultCommit,
  type ColumnTransformParam,
  type MappingEntry,
} from '@docveil/core/engine';
import {
  createInMemoryVaultBackend,
  setMappingRulePackForTesting,
  setMappingVaultBackendForTesting,
  useMappingStore,
  useRestoreStore,
} from '@docveil/core/ui';
import { packZh } from '../index';

describe('IndexedDB Mapping Vault and Export Glossary v2 boundary', () => {
  beforeEach(async () => {
    setMappingRulePackForTesting(packZh);
    setMappingVaultBackendForTesting(createInMemoryVaultBackend());
    useMappingStore.getState().clearAll();
    useRestoreStore.getState().clearRestoreSession();
  });

  it('persists entries incrementally, preserves monotonic counters across reloads, and never recycles deleted counters', async () => {
    const backend = createInMemoryVaultBackend();
    setMappingVaultBackendForTesting(backend);

    await backend.upsertEntries(
      [
        {
          id: 'e1',
          original: '张三',
          normalizedKey: 'person:张三',
          placeholder: '[人名1]',
          category: 'person',
          createdAt: 1700000000000,
        },
        {
          id: 'e2',
          original: '李四',
          normalizedKey: 'person:李四',
          placeholder: '[人名2]',
          category: 'person',
          createdAt: 1700000000001,
        },
      ],
      { person: 2 },
    );

    // Incremental upsert of a single new entry must preserve existing entries without clearing
    await backend.upsertEntries(
      [
        {
          id: 'e3',
          original: '王五',
          normalizedKey: 'person:王五',
          placeholder: '[人名3]',
          category: 'person',
          createdAt: 1700000000002,
        },
      ],
      { person: 3 },
    );

    await useMappingStore.getState().hydrateFromVault();
    const loaded = useMappingStore.getState();
    expect(loaded.entries).toHaveLength(3);
    expect(loaded.counters.person).toBe(3);

    // Delete one entry and allocate a new one -> counter must advance to 4
    useMappingStore.getState().deleteEntry('e2');

    const draftMap = new Map<string, string>();
    const draftCounters: Partial<Record<'person', number>> = {};
    const nextPlaceholder = useMappingStore
      .getState()
      .allocateDraftPlaceholder('person:赵六', 'person', draftMap, draftCounters, packZh);

    expect(nextPlaceholder).toBe('[人名4]');
    expect(draftCounters.person).toBe(4);
  });

  it('prompts before committing to global Mapping Vault only when new spreadsheet entries exceed 1,000', () => {
    expect(SPREADSHEET_VAULT_COMMIT_THRESHOLD).toBe(1000);
    expect(shouldPromptVaultCommit(0)).toBe(false);
    expect(shouldPromptVaultCommit(1000)).toBe(false);
    expect(shouldPromptVaultCommit(1001)).toBe(true);
    expect(shouldPromptVaultCommit(50000)).toBe(true);
  });

  it('serializes and parses Export Glossary v2 with entries and columnTransforms, rejecting legacy v1 arrays', () => {
    const transforms: ColumnTransformParam[] = [
      {
        id: 'tx-1',
        semanticHeader: '年薪',
        sheetName: 'Sheet1',
        colIndex: 3,
        kind: 'affine_number',
        a: 1.37,
        b: 520,
        decimals: 2,
      },
      {
        id: 'tx-2',
        semanticHeader: '入职日期',
        sheetName: 'Sheet1',
        colIndex: 4,
        kind: 'date_shift',
        deltaDays: -42,
      },
    ];

    const v2 = buildExportGlossaryV2(
      [
        {
          placeholder: '[人名1]',
          original: '张三',
          normalizedKey: 'person:张三',
          category: 'person',
          count: 5,
          sourceFiles: ['employees.xlsx'],
        },
      ],
      transforms,
    );

    expect(v2.version).toBe(2);
    expect(v2.entries).toHaveLength(1);
    expect(v2.columnTransforms).toHaveLength(2);

    const rawV2 = serializeGlossaryV2Json(v2);
    const parsedV2 = parseImportedGlossaryJson(rawV2, '导出词表.json', packZh);
    expect(parsedV2.version).toBe(2);
    expect(parsedV2.entries).toHaveLength(1);
    expect(parsedV2.entries[0].placeholder).toBe('[人名1]');
    expect(parsedV2.entries[0].original).toBe('张三');
    expect(parsedV2.columnTransforms).toHaveLength(2);
    expect(parsedV2.columnTransforms?.[0]).toMatchObject({
      semanticHeader: '年薪',
      kind: 'affine_number',
      a: 1.37,
      b: 520,
      decimals: 2,
    });
    expect(parsedV2.columnTransforms?.[1]).toMatchObject({
      semanticHeader: '入职日期',
      kind: 'date_shift',
      deltaDays: -42,
    });

    // Legacy v1 array JSON is rejected (unreleased v2-only schema)
    const legacyEntries: MappingEntry[] = [
      {
        id: 'old-1',
        original: '星辰科技',
        normalizedKey: 'organization:星辰科技',
        placeholder: '[机构1]',
        category: 'organization',
        createdAt: 1700000000000,
      },
    ];
    expect(() =>
      parseImportedGlossaryJson(JSON.stringify(legacyEntries), 'legacy.json', packZh),
    ).toThrow();
  });

  it('supports v2 glossary with columnTransforms only (0 text entries) and keeps Mapping Vault strictly read-only during restore', () => {
    const vaultBefore: MappingEntry[] = [
      {
        id: 'v-1',
        original: '原有实体',
        normalizedKey: 'person:原有实体',
        placeholder: '[人名1]',
        category: 'person',
        createdAt: 1700000000000,
      },
    ];
    useMappingStore.setState({ entries: vaultBefore, counters: { person: 1 } });

    const transformOnlyV2 = serializeGlossaryV2Json({
      version: 2,
      entries: [],
      columnTransforms: [
        {
          id: 'tx-only',
          semanticHeader: '金额',
          sheetName: '财务表',
          colIndex: 2,
          kind: 'affine_number',
          a: 0.75,
          b: 100,
          decimals: 2,
        },
      ],
    });

    const parsed = parseImportedGlossaryJson(transformOnlyV2, 'transforms-only.json', packZh);
    useRestoreStore.getState().setImportedGlossary(parsed);

    expect(useRestoreStore.getState().importedGlossary?.columnTransforms).toHaveLength(1);
    // Global Mapping Vault must remain completely untouched
    expect(useMappingStore.getState().entries).toEqual(vaultBefore);
    expect(useMappingStore.getState().counters).toEqual({ person: 1 });
  });
});
