import { create } from 'zustand';
import {
  overrideColumnHeaderCell as engineOverrideColumnHeaderCell,
  updateSheetHeaderRegion as engineUpdateSheetHeaderRegion,
  type SpreadsheetBatchRedactionResult,
} from '../../engine/documents/spreadsheetEngine';
import type {
  HeaderRegion,
  ParsedSpreadsheetFile,
  RulePack,
  SpreadsheetColumnConfig,
} from '../../types';

let activeSpreadsheetRulePack: RulePack | null = null;

export function setSpreadsheetStoreRulePack(rulePack: RulePack | null): void {
  activeSpreadsheetRulePack = rulePack;
}

export interface SpreadsheetBatchItem {
  id: string;
  name: string;
  size: number;
  buffer: ArrayBuffer;
  status: 'parsing' | 'ready' | 'error';
  errorMessage?: string;
  parsed: ParsedSpreadsheetFile | null;
  activeSheetIndex: number;
}

export interface SpreadsheetProgress {
  stage: 'parsing' | 'scanning' | 'materializing';
  percent: number;
}

interface SpreadsheetState {
  items: SpreadsheetBatchItem[];
  activeFileId: string | null;
  shufflePlaceholderOrder: boolean;
  globalExportAsStaticValues: boolean;
  includeExportGlossary: boolean;
  previewMode: 'redacted' | 'original';
  redactionResult: SpreadsheetBatchRedactionResult | null;
  isProcessing: boolean;
  processingProgress: SpreadsheetProgress | null;
  /** Monotonic revision incremented whenever policies/headers/options change */
  configRevision: number;

  addSpreadsheetFiles: (files: Array<{ name: string; size: number; buffer: ArrayBuffer }>) => string[];
  updateSpreadsheetItem: (id: string, patch: Partial<SpreadsheetBatchItem>) => void;
  removeSpreadsheetFile: (id: string) => void;
  setActiveFileId: (id: string) => void;
  setActiveSheetIndex: (fileId: string, sheetIndex: number) => void;
  updateSheetHeaderRegion: (fileId: string, sheetIndex: number, region: HeaderRegion) => void;
  overrideColumnHeaderCell: (fileId: string, sheetIndex: number, colIndex: number, headerRow: number) => void;
  updateColumnConfig: (
    fileId: string,
    sheetIndex: number,
    colIndex: number,
    patch: Partial<SpreadsheetColumnConfig>,
  ) => void;
  setSheetExportAsStaticValues: (fileId: string, sheetIndex: number, enabled: boolean) => void;
  setShufflePlaceholderOrder: (enabled: boolean) => void;
  setGlobalExportAsStaticValues: (enabled: boolean) => void;
  setIncludeExportGlossary: (include: boolean) => void;
  setPreviewMode: (mode: 'redacted' | 'original') => void;
  setRedactionResult: (result: SpreadsheetBatchRedactionResult | null) => void;
  setIsProcessing: (processing: boolean) => void;
  setProcessingProgress: (progress: SpreadsheetProgress | null) => void;
  clearSpreadsheetBatch: () => void;
}

function deduplicateName(name: string, existingNames: Set<string>): string {
  if (!existingNames.has(name)) return name;
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
  let n = 2;
  while (existingNames.has(`${base} (${n})${ext}`)) n += 1;
  return `${base} (${n})${ext}`;
}

export const useSpreadsheetStore = create<SpreadsheetState>((set) => ({
  items: [],
  activeFileId: null,
  shufflePlaceholderOrder: false,
  globalExportAsStaticValues: false,
  includeExportGlossary: true,
  previewMode: 'redacted',
  redactionResult: null,
  isProcessing: false,
  processingProgress: null,
  configRevision: 0,

  addSpreadsheetFiles: (files) => {
    const addedIds: string[] = [];
    set((state) => {
      const existingNames = new Set(state.items.map((i) => i.name));
      const nextItems: SpreadsheetBatchItem[] = files.map((f) => {
        const id = crypto.randomUUID();
        addedIds.push(id);
        const uniqueName = deduplicateName(f.name, existingNames);
        existingNames.add(uniqueName);
        return {
          id,
          name: uniqueName,
          size: f.size,
          buffer: f.buffer,
          status: 'parsing',
          parsed: null,
          activeSheetIndex: 0,
        };
      });
      const merged = [...state.items, ...nextItems];
      return {
        items: merged,
        activeFileId: state.activeFileId ?? nextItems[0]?.id ?? null,
        configRevision: state.configRevision + 1,
      };
    });
    return addedIds;
  },

  updateSpreadsheetItem: (id, patch) =>
    set((state) => ({
      items: state.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      configRevision: state.configRevision + 1,
    })),

  removeSpreadsheetFile: (id) =>
    set((state) => {
      const idx = state.items.findIndex((item) => item.id === id);
      if (idx === -1) return state;
      const nextItems = state.items.filter((item) => item.id !== id);
      const nextActiveId =
        nextItems.length === 0
          ? null
          : state.activeFileId === id
            ? (nextItems[Math.min(idx, nextItems.length - 1)]?.id ?? nextItems[0].id)
            : state.activeFileId;
      return {
        items: nextItems,
        activeFileId: nextActiveId,
        redactionResult: nextItems.length === 0 ? null : state.redactionResult,
        configRevision: state.configRevision + 1,
      };
    }),

  setActiveFileId: (activeFileId) => set({ activeFileId }),

  setActiveSheetIndex: (fileId, sheetIndex) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.id === fileId ? { ...item, activeSheetIndex: sheetIndex } : item,
      ),
    })),

  updateSheetHeaderRegion: (fileId, sheetIndex, region) =>
    set((state) => ({
      items: state.items.map((item) => {
        if (item.id !== fileId || !item.parsed) return item;
        const sheets = item.parsed.sheets.map((s, idx) =>
          idx === sheetIndex ? engineUpdateSheetHeaderRegion(s, region, activeSpreadsheetRulePack) : s,
        );
        return { ...item, parsed: { ...item.parsed, sheets } };
      }),
      configRevision: state.configRevision + 1,
    })),

  overrideColumnHeaderCell: (fileId, sheetIndex, colIndex, headerRow) =>
    set((state) => ({
      items: state.items.map((item) => {
        if (item.id !== fileId || !item.parsed) return item;
        const sheets = item.parsed.sheets.map((s, idx) =>
          idx === sheetIndex
            ? engineOverrideColumnHeaderCell(s, colIndex, headerRow, activeSpreadsheetRulePack)
            : s,
        );
        return { ...item, parsed: { ...item.parsed, sheets } };
      }),
      configRevision: state.configRevision + 1,
    })),

  updateColumnConfig: (fileId, sheetIndex, colIndex, patch) =>
    set((state) => ({
      items: state.items.map((item) => {
        if (item.id !== fileId || !item.parsed) return item;
        const sheets = item.parsed.sheets.map((s, idx) => {
          if (idx !== sheetIndex) return s;
          const columns = s.columns.map((c) =>
            c.colIndex === colIndex ? { ...c, ...patch } : c,
          );
          return { ...s, columns };
        });
        return { ...item, parsed: { ...item.parsed, sheets } };
      }),
      configRevision: state.configRevision + 1,
    })),

  setSheetExportAsStaticValues: (fileId, sheetIndex, enabled) =>
    set((state) => ({
      items: state.items.map((item) => {
        if (item.id !== fileId || !item.parsed) return item;
        const sheets = item.parsed.sheets.map((s, idx) =>
          idx === sheetIndex ? { ...s, exportAsStaticValues: enabled } : s,
        );
        return { ...item, parsed: { ...item.parsed, sheets } };
      }),
      configRevision: state.configRevision + 1,
    })),

  setShufflePlaceholderOrder: (shufflePlaceholderOrder) =>
    set((s) => ({ shufflePlaceholderOrder, configRevision: s.configRevision + 1 })),

  setGlobalExportAsStaticValues: (globalExportAsStaticValues) =>
    set((s) => ({ globalExportAsStaticValues, configRevision: s.configRevision + 1 })),

  setIncludeExportGlossary: (includeExportGlossary) => set({ includeExportGlossary }),
  setPreviewMode: (previewMode) => set({ previewMode }),
  setRedactionResult: (redactionResult) => set({ redactionResult }),
  setIsProcessing: (isProcessing) => set({ isProcessing }),
  setProcessingProgress: (processingProgress) => set({ processingProgress }),

  clearSpreadsheetBatch: () =>
    set({
      items: [],
      activeFileId: null,
      redactionResult: null,
      isProcessing: false,
      processingProgress: null,
      configRevision: 0,
    }),
}));
