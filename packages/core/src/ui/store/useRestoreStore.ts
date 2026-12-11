import { create } from 'zustand';
import { parseDocx } from '../../engine/documents/docxProcessor';
import {
  getDocumentFileKind,
  parseTextDocument,
} from '../../engine/documents/textDocumentProcessor';
import { parseSpreadsheetBuffer } from '../../engine/documents/spreadsheetEngine';
import { parseImportedGlossaryJson } from '../../engine/restore';
import type {
  EditionConfig,
  ImportedGlossary,
  ParsedSpreadsheetFile,
  RestoreDocxItem,
  RestoreMode,
  RulePack,
} from '../../types';

let defaultFullwidthCompat = true;
let activeRestoreRulePack: RulePack | null = null;

export function initRestoreStoreForEdition(config: EditionConfig): void {
  activeRestoreRulePack = config.rulePack;
  defaultFullwidthCompat = config.rulePack.allowFullwidthBrackets;
  useRestoreStore.setState({ fullwidthCompat: defaultFullwidthCompat });
}

export const RESTORE_MAX_FILE_BYTES = 30 * 1024 * 1024;
export const RESTORE_MAX_SPREADSHEET_BYTES = 100 * 1024 * 1024;

export interface RestoreInputFile {
  name: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
  text: () => Promise<string>;
}

export interface RestoreSpreadsheetItem {
  id: string;
  name: string;
  size: number;
  buffer: ArrayBuffer;
  status: 'parsing' | 'ready' | 'error';
  errorMessage?: string;
  parsed: ParsedSpreadsheetFile | null;
  activeSheetIndex: number;
}

export type RestoreImportWarningCode =
  | 'legacy_doc'
  | 'legacy_spreadsheet'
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
  addedSpreadsheetIds: string[];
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
  spreadsheetBatch: RestoreSpreadsheetItem[];
  activeSpreadsheetId: string | null;
  importedGlossary: ImportedGlossary | null;
  /** Batch-wide skipped canonical placeholders (e.g. { '[人名1]': true }) */
  disabledPlaceholders: Record<string, boolean>;
  /** Batch-wide skipped entity categories for large spreadsheets */
  disabledCategories: Record<string, boolean>;
  /** Skipped spreadsheet columns keyed by `${sheetName}::${colIndex}` */
  disabledColumns: Record<string, boolean>;
  /** Disabled format-preserving transform IDs */
  disabledTransformIds: Record<string, boolean>;
  /** Manual column rebindings for renamed transform columns */
  transformBindings: Record<string, { sheetName: string; colIndex: number }>;
  /** Session-only inline overrides (canonical placeholder -> original text). Never persisted. */
  inlineOverrides: Record<string, string>;

  setInputText: (text: string) => void;
  setFullwidthCompat: (enabled: boolean) => void;
  setHighlightRestored: (enabled: boolean) => void;
  addDocxFiles: (files: Array<{ name: string; size: number; buffer: ArrayBuffer }>) => string[];
  updateDocxItem: (id: string, patch: Partial<RestoreDocxItem>) => void;
  setActiveDocxId: (id: string) => void;
  removeDocxFile: (id: string) => void;
  addSpreadsheetFiles: (files: Array<{ name: string; size: number; buffer: ArrayBuffer }>) => string[];
  updateSpreadsheetItem: (id: string, patch: Partial<RestoreSpreadsheetItem>) => void;
  setActiveSpreadsheetId: (id: string) => void;
  setSpreadsheetSheetIndex: (id: string, sheetIndex: number) => void;
  removeSpreadsheetFile: (id: string) => void;
  returnToTextMode: () => void;

  setImportedGlossary: (glossary: ImportedGlossary | null) => void;
  clearImportedGlossary: () => void;
  togglePlaceholderDisabled: (placeholder: string) => void;
  toggleCategoryDisabled: (category: string) => void;
  toggleColumnDisabled: (colKey: string) => void;
  toggleTransformDisabled: (transformId: string) => void;
  setTransformBinding: (transformId: string, binding: { sheetName: string; colIndex: number }) => void;
  setInlineOverride: (placeholder: string, value: string) => void;
  clearInlineOverride: (placeholder: string) => void;
  clearRestoreSession: () => void;
}

function deduplicateName(name: string, existingNames: Set<string>): string {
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

export function selectActiveRestoreSpreadsheet(
  state: Pick<RestoreState, 'mode' | 'spreadsheetBatch' | 'activeSpreadsheetId'>,
): RestoreSpreadsheetItem | null {
  if (state.mode !== 'spreadsheet_batch') return null;
  return (
    state.spreadsheetBatch.find((item) => item.id === state.activeSpreadsheetId) ??
    state.spreadsheetBatch[0] ??
    null
  );
}

/**
 * Pure in-memory session store for the Restore page.
 * Strictly read-only with respect to IndexedDB / Mapping Vault (zero persistence middleware).
 */
export const useRestoreStore = create<RestoreState>((set) => ({
  mode: 'text',
  inputText: '',
  fullwidthCompat: true,
  highlightRestored: true,
  docxBatch: [],
  activeDocxId: null,
  spreadsheetBatch: [],
  activeSpreadsheetId: null,
  importedGlossary: null,
  disabledPlaceholders: {},
  disabledCategories: {},
  disabledColumns: {},
  disabledTransformIds: {},
  transformBindings: {},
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
        const uniqueName = deduplicateName(file.name, existingNames);
        existingNames.add(uniqueName);
        return {
          id,
          name: uniqueName,
          kind: getDocumentFileKind(file.name) ?? 'docx',
          size: file.size,
          buffer: file.buffer,
          status: 'parsing',
          parsed: null,
          textParsed: null,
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
        spreadsheetBatch: [],
        activeSpreadsheetId: null,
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

  addSpreadsheetFiles: (files) => {
    const addedIds: string[] = [];
    set((state) => {
      const baseBatch = state.mode === 'spreadsheet_batch' ? state.spreadsheetBatch : [];
      const existingNames = new Set(baseBatch.map((item) => item.name));
      const newItems: RestoreSpreadsheetItem[] = files.map((file) => {
        const id = crypto.randomUUID();
        addedIds.push(id);
        const uniqueName = deduplicateName(file.name, existingNames);
        existingNames.add(uniqueName);
        return {
          id,
          name: uniqueName,
          size: file.size,
          buffer: file.buffer,
          status: 'parsing',
          parsed: null,
          activeSheetIndex: 0,
        };
      });

      const nextBatch = [...baseBatch, ...newItems];
      const nextActiveId =
        state.mode === 'spreadsheet_batch' && state.activeSpreadsheetId
          ? state.activeSpreadsheetId
          : (newItems[0]?.id ?? null);

      return {
        mode: 'spreadsheet_batch',
        spreadsheetBatch: nextBatch,
        activeSpreadsheetId: nextActiveId,
        docxBatch: [],
        activeDocxId: null,
      };
    });
    return addedIds;
  },

  updateSpreadsheetItem: (id, patch) =>
    set((state) => ({
      spreadsheetBatch: state.spreadsheetBatch.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    })),

  setActiveSpreadsheetId: (activeSpreadsheetId) => set({ activeSpreadsheetId }),

  setSpreadsheetSheetIndex: (id, sheetIndex) =>
    set((state) => ({
      spreadsheetBatch: state.spreadsheetBatch.map((item) =>
        item.id === id ? { ...item, activeSheetIndex: sheetIndex } : item,
      ),
    })),

  removeSpreadsheetFile: (id) =>
    set((state) => {
      const idx = state.spreadsheetBatch.findIndex((item) => item.id === id);
      if (idx === -1) return state;
      const nextBatch = state.spreadsheetBatch.filter((item) => item.id !== id);
      if (nextBatch.length === 0) {
        return {
          mode: 'text',
          spreadsheetBatch: [],
          activeSpreadsheetId: null,
        };
      }
      const nextActiveId =
        state.activeSpreadsheetId === id
          ? (nextBatch[Math.min(idx, nextBatch.length - 1)]?.id ?? nextBatch[0].id)
          : state.activeSpreadsheetId;
      return {
        spreadsheetBatch: nextBatch,
        activeSpreadsheetId: nextActiveId,
      };
    }),

  returnToTextMode: () =>
    set({
      mode: 'text',
      docxBatch: [],
      activeDocxId: null,
      spreadsheetBatch: [],
      activeSpreadsheetId: null,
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

  toggleCategoryDisabled: (category) =>
    set((state) => {
      const next = { ...state.disabledCategories };
      if (next[category]) delete next[category];
      else next[category] = true;
      return { disabledCategories: next };
    }),

  toggleColumnDisabled: (colKey) =>
    set((state) => {
      const next = { ...state.disabledColumns };
      if (next[colKey]) delete next[colKey];
      else next[colKey] = true;
      return { disabledColumns: next };
    }),

  toggleTransformDisabled: (transformId) =>
    set((state) => {
      const next = { ...state.disabledTransformIds };
      if (next[transformId]) delete next[transformId];
      else next[transformId] = true;
      return { disabledTransformIds: next };
    }),

  setTransformBinding: (transformId, binding) =>
    set((state) => ({
      transformBindings: { ...state.transformBindings, [transformId]: binding },
    })),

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
      fullwidthCompat: defaultFullwidthCompat,
      highlightRestored: true,
      docxBatch: [],
      activeDocxId: null,
      spreadsheetBatch: [],
      activeSpreadsheetId: null,
      importedGlossary: null,
      disabledPlaceholders: {},
      disabledCategories: {},
      disabledColumns: {},
      disabledTransformIds: {},
      transformBindings: {},
      inlineOverrides: {},
    }),
}));

/**
 * Auto-triages mixed .docx, .xlsx, .csv, and .json files into the Restore session store,
 * parsing each file independently so single-file corruption never blocks the batch.
 * Strictly zero write side-effects to Mapping Vault / IndexedDB.
 */
export async function importRestoreFilesIntoStore(
  files: RestoreInputFile[],
  rulePackOverride?: RulePack | null,
): Promise<RestoreImportResult> {
  const effectivePack = rulePackOverride ?? activeRestoreRulePack;
  const warnings: RestoreImportWarning[] = [];
  const validDocxEntries: Array<{ name: string; size: number; buffer: ArrayBuffer }> = [];
  const validSpreadsheetEntries: Array<{ name: string; size: number; buffer: ArrayBuffer }> = [];
  let loadedGlossary: ImportedGlossary | null = null;

  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isSpreadsheet = ext === 'xlsx' || ext === 'csv';
    const maxBytes = isSpreadsheet ? RESTORE_MAX_SPREADSHEET_BYTES : RESTORE_MAX_FILE_BYTES;
    if (file.size > maxBytes) {
      warnings.push({ fileName: file.name, code: 'oversized' });
      continue;
    }
    if (ext === 'doc') {
      warnings.push({ fileName: file.name, code: 'legacy_doc' });
      continue;
    }
    if (ext === 'xls' || ext === 'ods' || ext === 'numbers') {
      warnings.push({ fileName: file.name, code: 'legacy_spreadsheet' });
      continue;
    }
    if (ext === 'json') {
      try {
        const raw = await file.text();
        loadedGlossary = parseImportedGlossaryJson(raw, file.name, effectivePack);
      } catch (err) {
        warnings.push({
          fileName: file.name,
          code: 'invalid_glossary',
          detail: err instanceof Error ? err.message : undefined,
        });
      }
      continue;
    }
    if (ext === 'docx' || ext === 'md' || ext === 'markdown' || ext === 'txt') {
      const buffer = await file.arrayBuffer();
      validDocxEntries.push({ name: file.name, size: file.size, buffer });
      continue;
    }
    if (ext === 'xlsx' || ext === 'csv') {
      const buffer = await file.arrayBuffer();
      validSpreadsheetEntries.push({ name: file.name, size: file.size, buffer });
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
        const kind = getDocumentFileKind(entry.name) ?? 'docx';
        try {
          if (kind === 'docx') {
            const parsed = await parseDocx(entry.buffer);
            useRestoreStore.getState().updateDocxItem(id, {
              status: 'ready',
              parsed,
              textParsed: null,
              errorMessage: undefined,
            });
          } else {
            const textParsed = parseTextDocument(entry.buffer, kind);
            useRestoreStore.getState().updateDocxItem(id, {
              status: 'ready',
              parsed: null,
              textParsed,
              errorMessage: undefined,
            });
          }
        } catch (err) {
          useRestoreStore.getState().updateDocxItem(id, {
            status: 'error',
            parsed: null,
            textParsed: null,
            errorMessage: err instanceof Error ? err.message : `Failed to parse .${kind} file`,
          });
        }
      }),
    );
  }

  let addedSpreadsheetIds: string[] = [];
  if (validSpreadsheetEntries.length > 0) {
    addedSpreadsheetIds = store.addSpreadsheetFiles(validSpreadsheetEntries);

    await Promise.all(
      addedSpreadsheetIds.map(async (id, idx) => {
        const entry = validSpreadsheetEntries[idx];
        try {
          const parsed = await parseSpreadsheetBuffer(entry.buffer, entry.name, effectivePack);
          useRestoreStore.getState().updateSpreadsheetItem(id, {
            status: 'ready',
            parsed,
            errorMessage: undefined,
          });
        } catch (err) {
          useRestoreStore.getState().updateSpreadsheetItem(id, {
            status: 'error',
            parsed: null,
            errorMessage: err instanceof Error ? err.message : 'Failed to parse spreadsheet file',
          });
        }
      }),
    );
  }

  return {
    addedDocxIds,
    addedSpreadsheetIds,
    glossaryLoaded: loadedGlossary !== null,
    warnings,
  };
}
