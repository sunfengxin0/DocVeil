import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { EntityCategory, Locale, MappingEntry } from '@/types';
import { getPlaceholderPrefix } from '@/i18n/messages';

const STORAGE_KEY = 'docveil_mapping_vault_v1';

interface MappingState {
  entries: MappingEntry[];
  /** Monotonic per-category counters; never recycled on single-item delete */
  counters: Partial<Record<EntityCategory, number>>;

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

export const useMappingStore = create<MappingState>()(
  persist(
    (set, get) => ({
      entries: [],
      counters: {},

      commitEntries: (items, nextCounters) =>
        set((state) => {
          const existingByKey = new Map(state.entries.map((e) => [e.normalizedKey, e]));
          const existingPlaceholders = new Set(state.entries.map((e) => e.placeholder));
          const merged = [...state.entries];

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
          }

          const mergedCounters: Partial<Record<EntityCategory, number>> = { ...state.counters };
          for (const [cat, val] of Object.entries(nextCounters) as Array<
            [EntityCategory, number]
          >) {
            mergedCounters[cat] = Math.max(mergedCounters[cat] ?? 0, val);
          }

          return { entries: merged, counters: mergedCounters };
        }),

      deleteEntry: (id) =>
        set((state) => ({
          entries: state.entries.filter((e) => e.id !== id),
        })),

      clearAll: () => set({ entries: [], counters: {} }),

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
    }),
    {
      name: STORAGE_KEY,
    },
  ),
);

// Cross-tab storage synchronization for Option A
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      void useMappingStore.persist.rehydrate();
    }
  });
}
