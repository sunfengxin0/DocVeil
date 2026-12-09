import type { EntityCategory, MappingEntry } from '@/types';

export interface MappingVaultSnapshot {
  entries: MappingEntry[];
  counters: Partial<Record<EntityCategory, number>>;
}

export interface MappingVaultBackend {
  loadState(): Promise<MappingVaultSnapshot>;
  upsertEntries(
    entries: MappingEntry[],
    counters: Partial<Record<EntityCategory, number>>,
  ): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  clearAll(): Promise<void>;
}

const DB_NAME = 'docveil_mapping_vault_v2';
const DB_VERSION = 1;
const STORE_ENTRIES = 'entries';
const STORE_META = 'meta';
const COUNTERS_KEY = 'counters';

export function createInMemoryVaultBackend(): MappingVaultBackend {
  const entries = new Map<string, MappingEntry>();
  let counters: Partial<Record<EntityCategory, number>> = {};

  return {
    async loadState(): Promise<MappingVaultSnapshot> {
      return {
        entries: [...entries.values()].map((e) => ({ ...e })),
        counters: { ...counters },
      };
    },
    async upsertEntries(
      dirtyEntries: MappingEntry[],
      nextCounters: Partial<Record<EntityCategory, number>>,
    ): Promise<void> {
      for (const entry of dirtyEntries) {
        entries.set(entry.id, { ...entry });
      }
      counters = { ...nextCounters };
    },
    async deleteEntry(id: string): Promise<void> {
      entries.delete(id);
    },
    async clearAll(): Promise<void> {
      entries.clear();
      counters = {};
    },
  };
}

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        const entryStore = db.createObjectStore(STORE_ENTRIES, { keyPath: 'id' });
        entryStore.createIndex('normalizedKey', 'normalizedKey', { unique: false });
        entryStore.createIndex('placeholder', 'placeholder', { unique: false });
        entryStore.createIndex('category', 'category', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export function createIndexedDbVaultBackend(): MappingVaultBackend {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const getDb = () => {
    if (!dbPromise) {
      dbPromise = openIndexedDb();
    }
    return dbPromise;
  };

  return {
    async loadState(): Promise<MappingVaultSnapshot> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_ENTRIES, STORE_META], 'readonly');
        const entriesReq = tx.objectStore(STORE_ENTRIES).getAll();
        const countersReq = tx.objectStore(STORE_META).get(COUNTERS_KEY);

        tx.oncomplete = () => {
          resolve({
            entries: (entriesReq.result as MappingEntry[]) ?? [],
            counters: (countersReq.result as Partial<Record<EntityCategory, number>>) ?? {},
          });
        };
        tx.onerror = () => reject(tx.error ?? new Error('Failed to read Mapping Vault'));
      });
    },

    async upsertEntries(
      dirtyEntries: MappingEntry[],
      nextCounters: Partial<Record<EntityCategory, number>>,
    ): Promise<void> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_ENTRIES, STORE_META], 'readwrite');
        const entryStore = tx.objectStore(STORE_ENTRIES);
        for (const entry of dirtyEntries) {
          entryStore.put(entry);
        }
        tx.objectStore(STORE_META).put(nextCounters, COUNTERS_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to upsert Mapping Vault entries'));
      });
    },

    async deleteEntry(id: string): Promise<void> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_ENTRIES], 'readwrite');
        tx.objectStore(STORE_ENTRIES).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to delete Mapping Vault entry'));
      });
    },

    async clearAll(): Promise<void> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_ENTRIES, STORE_META], 'readwrite');
        tx.objectStore(STORE_ENTRIES).clear();
        tx.objectStore(STORE_META).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to clear Mapping Vault'));
      });
    },
  };
}

export const defaultMappingVaultBackend: MappingVaultBackend =
  typeof indexedDB !== 'undefined' ? createIndexedDbVaultBackend() : createInMemoryVaultBackend();
