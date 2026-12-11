import { create } from 'zustand';
import { getPlaceholderPrefixFromPack } from '../../engine/rules/pack';
import type { CategoryId, EditionConfig, MappingEntry, RulePack } from '../../types';
import {
  createIndexedDbVaultBackend,
  createInMemoryVaultBackend,
  type MappingVaultBackend,
} from './mappingVaultDb';

let activeBroadcastChannel = 'mapping_vault_sync';
let activeVaultBackend: MappingVaultBackend = createInMemoryVaultBackend();
let activeRulePack: RulePack | null = null;
let broadcastListenerBound = false;

export function setMappingVaultBackendForTesting(backend: MappingVaultBackend) {
  activeVaultBackend = backend;
}

export function setMappingRulePackForTesting(rulePack: RulePack) {
  activeRulePack = rulePack;
}

function broadcastVaultUpdate() {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(activeBroadcastChannel);
      ch.postMessage({ type: 'vault_updated' });
      ch.close();
    } catch {
      // ignore BroadcastChannel failures in restricted contexts
    }
  }
}

export function initMappingStoreForEdition(config: EditionConfig): void {
  activeRulePack = config.rulePack;
  activeBroadcastChannel = `${config.storagePrefix}_mapping_vault_sync`;

  if (typeof window !== 'undefined' && typeof indexedDB !== 'undefined') {
    activeVaultBackend = createIndexedDbVaultBackend(`${config.storagePrefix}_vault`);
    void useMappingStore.getState().hydrateFromVault();

    if (!broadcastListenerBound && typeof BroadcastChannel !== 'undefined') {
      broadcastListenerBound = true;
      try {
        const ch = new BroadcastChannel(activeBroadcastChannel);
        ch.onmessage = () => {
          void useMappingStore.getState().hydrateFromVault();
        };
      } catch {
        // ignore BroadcastChannel failures
      }
    }
  }
}

interface MappingState {
  entries: MappingEntry[];
  /** Monotonic per-category counters; never recycled on single-item delete */
  counters: Partial<Record<CategoryId, number>>;
  hydrated: boolean;

  hydrateFromVault: () => Promise<void>;
  /** Option A: commit active draft entries on Copy / Export */
  commitEntries: (
    items: Array<{
      original: string;
      normalizedKey: string;
      placeholder: string;
      category: CategoryId;
    }>,
    nextCounters: Partial<Record<CategoryId, number>>,
  ) => void;
  deleteEntry: (id: string) => void;
  clearAll: () => void;
  allocateDraftPlaceholder: (
    normalizedKey: string,
    category: CategoryId,
    draftMap: Map<string, string>,
    draftCounters: Partial<Record<CategoryId, number>>,
    rulePackOverride?: RulePack | null,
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
    let mergedCountersOut: Partial<Record<CategoryId, number>> | null = null;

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

      const mergedCounters: Partial<Record<CategoryId, number>> = { ...state.counters };
      for (const [cat, val] of Object.entries(nextCounters) as Array<[CategoryId, number]>) {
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

  allocateDraftPlaceholder: (
    normalizedKey,
    category,
    draftMap,
    draftCounters,
    rulePackOverride,
  ) => {
    const persisted = get().entries.find((e) => e.normalizedKey === normalizedKey);
    if (persisted) return persisted.placeholder;

    const existingDraft = draftMap.get(normalizedKey);
    if (existingDraft) return existingDraft;

    const baseCount = Math.max(get().counters[category] ?? 0, draftCounters[category] ?? 0);
    const nextNum = baseCount + 1;
    draftCounters[category] = nextNum;

    const pack = rulePackOverride ?? activeRulePack;
    const prefix = pack ? getPlaceholderPrefixFromPack(category, pack) : `${category.toUpperCase()}_`;
    const placeholder = `[${prefix}${nextNum}]`;
    draftMap.set(normalizedKey, placeholder);
    return placeholder;
  },
}));
