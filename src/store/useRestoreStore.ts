import { create } from 'zustand';
import { parseDocx } from '@/engine/documents/docxProcessor';
import { parseImportedGlossaryJson } from '@/engine/restore';
import type { ImportedGlossary, RestoreDocxItem, RestoreMode } from '@/types';

export const RESTORE_MAX_FILE_BYTES = 30 * 1024 * 1024;

export interface RestoreInputFile {
  name: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
  text: () => Promise<string>;
}

export type RestoreImportWarningCode =
  | 'legacy_doc'
  | 'oversized'
  | 'unsupported'
  | 'invalid_glossary';

export interface RestoreImportWarning {
  fileName: string;
  code: RestoreImportWarningCode;
  detail?: string;
}

export interface RestoreImportResult {
  addedDocxIds: string[];
  glossaryLoaded: boolean;
  warnings: RestoreImportWarning[];
}

interface RestoreState {
  mode: RestoreMode;
  inputText: string;
  fullwidthCompat: boolean;
  /** Preview-only toggle to highlight restored words with category-matched background tints */
  highlightRestored: boolean;
  docxBatch: RestoreDocxItem[];
  activeDocxId: string | null;
  importedGlossary: ImportedGlossary | null;
  /** Batch-wide skipped canonical placeholders (e.g. { '[人名1]': true }) */
  disabledPlaceholders: Record<string, boolean>;
  /** Session-only inline overrides (canonical placeholder -> original text). Never persisted. */
  inlineOverrides: Record<string, string>;

  setInputText: (text: string) => void;
  setFullwidthCompat: (enabled: boolean) => void;
  setHighlightRestored: (enabled: boolean) => void;
  addDocxFiles: (files: Array<{ name: string; size: number; buffer: ArrayBuffer }>) => string[];
  updateDocxItem: (id: string, patch: Partial<RestoreDocxItem>) => void;
  setActiveDocxId: (id: string) => void;
  removeDocxFile: (id: string) => void;
  returnToTextMode: () => void;

  setImportedGlossary: (glossary: ImportedGlossary | null) => void;
  clearImportedGlossary: () => void;
  togglePlaceholderDisabled: (placeholder: string) => void;
  setInlineOverride: (placeholder: string, value: string) => void;
  clearInlineOverride: (placeholder: string) => void;
  clearRestoreSession: () => void;
}

function deduplicateDocxName(name: string, existingNames: Set<string>): string {
  if (!existingNames.has(name)) return name;
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
  let n = 2;
  while (existingNames.has(`${base} (${n})${ext}`)) {
    n += 1;
  }
  return `${base} (${n})${ext}`;
}

export function selectActiveRestoreDocx(
  state: Pick<RestoreState, 'mode' | 'docxBatch' | 'activeDocxId'>,
): RestoreDocxItem | null {
  if (state.mode !== 'docx_batch') return null;
  return (
    state.docxBatch.find((item) => item.id === state.activeDocxId) ?? state.docxBatch[0] ?? null
  );
}

/**
 * Pure in-memory session store for the Restore page.
 * Strictly read-only with respect to localStorage / Mapping Vault (zero persistence middleware).
 */
export const useRestoreStore = create<RestoreState>((set) => ({
  mode: 'text',
  inputText: '',
  fullwidthCompat: true,
  highlightRestored: true,
  docxBatch: [],
  activeDocxId: null,
  importedGlossary: null,
  disabledPlaceholders: {},
  inlineOverrides: {},

  setInputText: (inputText) => set({ inputText }),
  setFullwidthCompat: (fullwidthCompat) => set({ fullwidthCompat }),
  setHighlightRestored: (highlightRestored) => set({ highlightRestored }),

  addDocxFiles: (files) => {
    const addedIds: string[] = [];
    set((state) => {
      const baseBatch = state.mode === 'docx_batch' ? state.docxBatch : [];
      const existingNames = new Set(baseBatch.map((item) => item.name));
      const newItems: RestoreDocxItem[] = files.map((file) => {
        const id = crypto.randomUUID();
        addedIds.push(id);
        const uniqueName = deduplicateDocxName(file.name, existingNames);
        existingNames.add(uniqueName);
        return {
          id,
          name: uniqueName,
          size: file.size,
          buffer: file.buffer,
          status: 'parsing',
          parsed: null,
        };
      });

      const nextBatch = [...baseBatch, ...newItems];
      const nextActiveId =
        state.mode === 'docx_batch' && state.activeDocxId
          ? state.activeDocxId
          : (newItems[0]?.id ?? null);

      return {
        mode: 'docx_batch',
        docxBatch: nextBatch,
        activeDocxId: nextActiveId,
      };
    });
    return addedIds;
  },

  updateDocxItem: (id, patch) =>
    set((state) => ({
      docxBatch: state.docxBatch.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })),

  setActiveDocxId: (activeDocxId) => set({ activeDocxId }),

  removeDocxFile: (id) =>
    set((state) => {
      const idx = state.docxBatch.findIndex((item) => item.id === id);
      if (idx === -1) return state;
      const nextBatch = state.docxBatch.filter((item) => item.id !== id);
      if (nextBatch.length === 0) {
        return {
          mode: 'text',
          docxBatch: [],
          activeDocxId: null,
        };
      }
      const nextActiveId =
        state.activeDocxId === id
          ? (nextBatch[Math.min(idx, nextBatch.length - 1)]?.id ?? nextBatch[0].id)
          : state.activeDocxId;
      return {
        docxBatch: nextBatch,
        activeDocxId: nextActiveId,
      };
    }),

  returnToTextMode: () =>
    set({
      mode: 'text',
      docxBatch: [],
      activeDocxId: null,
    }),

  setImportedGlossary: (importedGlossary) => set({ importedGlossary }),
  clearImportedGlossary: () => set({ importedGlossary: null }),

  togglePlaceholderDisabled: (placeholder) =>
    set((state) => {
      const next = { ...state.disabledPlaceholders };
      if (next[placeholder]) delete next[placeholder];
      else next[placeholder] = true;
      return { disabledPlaceholders: next };
    }),

  setInlineOverride: (placeholder, value) =>
    set((state) => {
      const next = { ...state.inlineOverrides };
      if (value.length === 0) {
        delete next[placeholder];
      } else {
        next[placeholder] = value;
      }
      return { inlineOverrides: next };
    }),

  clearInlineOverride: (placeholder) =>
    set((state) => {
      if (!(placeholder in state.inlineOverrides)) return state;
      const next = { ...state.inlineOverrides };
      delete next[placeholder];
      return { inlineOverrides: next };
    }),

  clearRestoreSession: () =>
    set({
      mode: 'text',
      inputText: '',
      fullwidthCompat: true,
      highlightRestored: true,
      docxBatch: [],
      activeDocxId: null,
      importedGlossary: null,
      disabledPlaceholders: {},
      inlineOverrides: {},
    }),
}));

/**
 * Auto-triages mixed .docx and .json files into the Restore session store,
 * parsing each .docx independently so single-file corruption never blocks the batch.
 * Strictly zero write side-effects to Mapping Vault / localStorage.
 */
export async function importRestoreFilesIntoStore(
  files: RestoreInputFile[],
): Promise<RestoreImportResult> {
  const warnings: RestoreImportWarning[] = [];
  const validDocxEntries: Array<{ name: string; size: number; buffer: ArrayBuffer }> = [];
  let loadedGlossary: ImportedGlossary | null = null;

  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (file.size > RESTORE_MAX_FILE_BYTES) {
      warnings.push({ fileName: file.name, code: 'oversized' });
      continue;
    }
    if (ext === 'doc') {
      warnings.push({ fileName: file.name, code: 'legacy_doc' });
      continue;
    }
    if (ext === 'json') {
      try {
        const raw = await file.text();
        loadedGlossary = parseImportedGlossaryJson(raw, file.name);
      } catch (err) {
        warnings.push({
          fileName: file.name,
          code: 'invalid_glossary',
          detail: err instanceof Error ? err.message : undefined,
        });
      }
      continue;
    }
    if (ext === 'docx') {
      const buffer = await file.arrayBuffer();
      validDocxEntries.push({ name: file.name, size: file.size, buffer });
      continue;
    }
    warnings.push({ fileName: file.name, code: 'unsupported' });
  }

  const store = useRestoreStore.getState();

  if (loadedGlossary) {
    store.setImportedGlossary(loadedGlossary);
  }

  let addedDocxIds: string[] = [];
  if (validDocxEntries.length > 0) {
    addedDocxIds = store.addDocxFiles(validDocxEntries);

    await Promise.all(
      addedDocxIds.map(async (id, idx) => {
        const entry = validDocxEntries[idx];
        try {
          const parsed = await parseDocx(entry.buffer);
          useRestoreStore.getState().updateDocxItem(id, {
            status: 'ready',
            parsed,
            errorMessage: undefined,
          });
        } catch (err) {
          useRestoreStore.getState().updateDocxItem(id, {
            status: 'error',
            parsed: null,
            errorMessage: err instanceof Error ? err.message : 'Failed to parse .docx file',
          });
        }
      }),
    );
  }

  return {
    addedDocxIds,
    glossaryLoaded: loadedGlossary !== null,
    warnings,
  };
}
