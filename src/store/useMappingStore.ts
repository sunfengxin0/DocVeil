import { create } from 'zustand';
import type { EntityCategory, Locale, MappingEntry } from '@/types';
import { getPlaceholderPrefix } from '@/i18n/messages';
import {
  defaultMappingVaultBackend,
  type MappingVaultBackend,
} from '@/store/mappingVaultDb';

const BROADCAST_CHANNEL = 'docveil_mapping_vault_sync';

let activeVaultBackend: MappingVaultBackend = defaultMappingVaultBackend;

export function setMappingVaultBackendForTesting(backend: MappingVaultBackend) {
  activeVaultBackend = backend;
}

function broadcastVaultUpdate() {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL);
      ch.postMessage({ type: 'vault_updated' });
      ch.close();
    } catch {
      // ignore BroadcastChannel failures in restricted contexts
    }
  }
}

interface MappingState {
  entries: MappingEntry[];
  /** Monotonic per-category counters; never recycled on single-item delete */
  counters: Partial<Record<EntityCategory, number>>;
  hydrated: boolean;

  hydrateFromVault: () => Promise<void>;
  /** Option A: commit active draft entries on Copy / Export */
  commitEntries: (
    items: Array<{
      original: string;
      normalizedKey: string;
      placeholder: string;
      category: EntityCategory;
    }>,
    nextCounters: Partial<Record<EntityCategory, number>>,
  ) => void;
  deleteEntry: (id: string) => void;
  clearAll: () => void;
  allocateDraftPlaceholder: (
    normalizedKey: string,
    category: EntityCategory,
    locale: Locale,
    draftMap: Map<string, string>,
    draftCounters: Partial<Record<EntityCategory, number>>,
  ) => string;
}

export const useMappingStore = create<MappingState>((set, get) => ({
  entries: [],
  counters: {},
  hydrated: false,

  hydrateFromVault: async () => {
    try {
      const snapshot = await activeVaultBackend.loadState();
      set({
        entries: snapshot.entries,
        counters: snapshot.counters,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  commitEntries: (items, nextCounters) => {
    let dirtyEntries: MappingEntry[] = [];
    let mergedCountersOut: Partial<Record<EntityCategory, number>> | null = null;

    set((state) => {
      const existingByKey = new Map(state.entries.map((e) => [e.normalizedKey, e]));
      const existingPlaceholders = new Set(state.entries.map((e) => e.placeholder));
      const merged = [...state.entries];
      const nextDirty: MappingEntry[] = [];

      for (const item of items) {
        const existing = existingByKey.get(item.normalizedKey);
        if (existing) {
          if (existing.placeholder === item.placeholder) continue;
          if (!existingPlaceholders.has(item.placeholder)) {
            const updated: MappingEntry = {
              ...existing,
              placeholder: item.placeholder,
            };
            const idx = merged.findIndex((e) => e.id === existing.id);
            if (idx !== -1) {
              merged[idx] = updated;
            }
            existingPlaceholders.delete(existing.placeholder);
            existingPlaceholders.add(item.placeholder);
            existingByKey.set(item.normalizedKey, updated);
            nextDirty.push(updated);
          }
          continue;
        }
        if (existingPlaceholders.has(item.placeholder)) continue;
        const entry: MappingEntry = {
          id: crypto.randomUUID(),
          original: item.original,
          normalizedKey: item.normalizedKey,
          placeholder: item.placeholder,
          category: item.category,
          createdAt: Date.now(),
        };
        merged.push(entry);
        existingByKey.set(item.normalizedKey, entry);
        existingPlaceholders.add(item.placeholder);
        nextDirty.push(entry);
      }

      const mergedCounters: Partial<Record<EntityCategory, number>> = { ...state.counters };
      for (const [cat, val] of Object.entries(nextCounters) as Array<[EntityCategory, number]>) {
        mergedCounters[cat] = Math.max(mergedCounters[cat] ?? 0, val);
      }

      dirtyEntries = nextDirty;
      mergedCountersOut = mergedCounters;
      return { entries: merged, counters: mergedCounters };
    });

    if (mergedCountersOut) {
      void activeVaultBackend
        .upsertEntries(dirtyEntries, mergedCountersOut)
        .then(() => broadcastVaultUpdate());
    }
  },

  deleteEntry: (id) => {
    set((state) => ({
      entries: state.entries.filter((e) => e.id !== id),
    }));
    void activeVaultBackend.deleteEntry(id).then(() => broadcastVaultUpdate());
  },

  clearAll: () => {
    set({ entries: [], counters: {} });
    void activeVaultBackend.clearAll().then(() => broadcastVaultUpdate());
  },

  allocateDraftPlaceholder: (normalizedKey, category, locale, draftMap, draftCounters) => {
    const persisted = get().entries.find((e) => e.normalizedKey === normalizedKey);
    if (persisted) return persisted.placeholder;

    const existingDraft = draftMap.get(normalizedKey);
    if (existingDraft) return existingDraft;

    const baseCount = Math.max(get().counters[category] ?? 0, draftCounters[category] ?? 0);
    const nextNum = baseCount + 1;
    draftCounters[category] = nextNum;

    const prefix = getPlaceholderPrefix(category, locale);
    const placeholder = `[${prefix}${nextNum}]`;
    draftMap.set(normalizedKey, placeholder);
    return placeholder;
  },
}));

// Hydrate from IndexedDB on startup & listen for cross-tab updates
if (typeof window !== 'undefined' && typeof indexedDB !== 'undefined') {
  void useMappingStore.getState().hydrateFromVault();

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL);
      ch.onmessage = () => {
        void useMappingStore.getState().hydrateFromVault();
      };
    } catch {
      // ignore BroadcastChannel failures
    }
  }
}
