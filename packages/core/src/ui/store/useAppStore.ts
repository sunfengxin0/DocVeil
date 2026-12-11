import { create } from 'zustand';
import { projectSpansAcrossEdit } from '../../engine/merger';
import { getDocumentFileKind } from '../../engine/documents/textDocumentProcessor';
import type {
  ActiveView,
  CategoryId,
  DocxBatchItem,
  EditionConfig,
  InputMode,
  Locale,
  ManualMark,
  ModelLoadStatus,
  RedactionSpan,
} from '../../types';

export type { ManualMark };

let editionLocaleKeys: string[] = ['en'];

export function initAppStoreForEdition(config: EditionConfig): void {
  const keys = config.locales ? Object.keys(config.locales) : [config.defaultLocale];
  editionLocaleKeys = keys.length > 0 ? keys : [config.defaultLocale];
  useAppStore.setState({ locale: config.defaultLocale });
}

interface AppState {
  activeView: ActiveView;
  locale: Locale;
  mappingDrawerOpen: boolean;
  privacyModalOpen: boolean;
  modelStatus: ModelLoadStatus;
  nerRevision: number;

  // Workbench state
  inputMode: InputMode;
  sourceText: string;
  isDemoContent: boolean;
  spans: RedactionSpan[];
  manualMarks: ManualMark[];
  /** Preserves per-occurrence keep/redact overrides across text edits: `${original}::${occIdx}` */
  disabledOccurrences: Record<string, boolean>;
  /** Preserves custom placeholder renames per normalizedKey (shared across text & document batch) */
  customPlaceholders: Record<string, string>;
  focusedSpanId: string | null;

  // Unified document batch state (.docx / .md / .txt)
  docxBatch: DocxBatchItem[];
  activeDocxId: string | null;
  includeExportGlossary: boolean;

  setActiveView: (view: ActiveView) => void;
  toggleLocale: () => void;
  setLocale: (locale: Locale) => void;
  setMappingDrawerOpen: (open: boolean) => void;
  setPrivacyModalOpen: (open: boolean) => void;
  setModelStatus: (status: ModelLoadStatus) => void;
  bumpNerRevision: () => void;

  setInputMode: (mode: InputMode) => void;
  setSourceText: (text: string, isDemo?: boolean) => void;
  addDocxFiles: (files: Array<{ name: string; size: number; buffer: ArrayBuffer }>) => string[];
  updateDocxItem: (id: string, patch: Partial<DocxBatchItem>) => void;
  setActiveDocxId: (id: string) => void;
  removeDocxFile: (id: string) => void;
  setIncludeExportGlossary: (include: boolean) => void;

  setSpans: (spans: RedactionSpan[]) => void;
  addManualMark: (mark: Omit<ManualMark, 'id'>) => void;
  toggleSpanEnabled: (spanId: string) => void;
  setAllSameTermEnabled: (normalizedKey: string, enabled: boolean) => void;
  setCategoryEnabledForDoc: (category: CategoryId, enabled: boolean) => void;
  setCustomPlaceholder: (normalizedKey: string, placeholder: string) => void;
  setFocusedSpanId: (spanId: string | null) => void;
  clearWorkbench: () => void;
}

export function selectActiveDocx(
  state: Pick<AppState, 'inputMode' | 'docxBatch' | 'activeDocxId'>,
): DocxBatchItem | null {
  if (state.inputMode !== 'docx_batch') return null;
  return state.docxBatch.find((item) => item.id === state.activeDocxId) ?? state.docxBatch[0] ?? null;
}

function updateActiveDocumentSpans(
  state: AppState,
  transform: (
    spans: RedactionSpan[],
    disabledOccurrences: Record<string, boolean>,
  ) => { spans: RedactionSpan[]; disabledOccurrences: Record<string, boolean> },
): Partial<AppState> {
  if (state.inputMode === 'docx_batch' && state.activeDocxId) {
    return {
      docxBatch: state.docxBatch.map((item) => {
        if (item.id !== state.activeDocxId) return item;
        const next = transform(item.spans, item.disabledOccurrences);
        return { ...item, ...next };
      }),
    };
  }
  return transform(state.spans, state.disabledOccurrences);
}

export function getOccurrenceKey(spans: RedactionSpan[], target: RedactionSpan): string {
  let idx = 0;
  for (const s of spans) {
    if (s.id === target.id) break;
    if (s.original === target.original) idx += 1;
  }
  return `${target.original}::${idx}`;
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

export const useAppStore = create<AppState>((set) => ({
  activeView: 'workbench',
  locale: 'en',
  mappingDrawerOpen: false,
  privacyModalOpen: false,
  modelStatus: { state: 'idle' },
  nerRevision: 0,

  inputMode: 'text',
  sourceText: '',
  isDemoContent: false,
  spans: [],
  manualMarks: [],
  disabledOccurrences: {},
  customPlaceholders: {},
  focusedSpanId: null,

  docxBatch: [],
  activeDocxId: null,
  includeExportGlossary: true,

  setActiveView: (activeView) => set({ activeView }),
  toggleLocale: () =>
    set((s) => {
      if (editionLocaleKeys.length <= 1) return s;
      const idx = editionLocaleKeys.indexOf(s.locale);
      const nextLocale = editionLocaleKeys[(idx + 1) % editionLocaleKeys.length];
      return { locale: nextLocale };
    }),
  setLocale: (locale) => set({ locale }),
  setMappingDrawerOpen: (mappingDrawerOpen) => set({ mappingDrawerOpen }),
  setPrivacyModalOpen: (privacyModalOpen) => set({ privacyModalOpen }),
  setModelStatus: (modelStatus) => set({ modelStatus }),
  bumpNerRevision: () => set((s) => ({ nerRevision: s.nerRevision + 1 })),
  setInputMode: (inputMode) => set({ inputMode }),

  setSourceText: (sourceText, isDemo = false) =>
    set((state) => {
      const nextSpans = !sourceText.trim()
        ? []
        : projectSpansAcrossEdit(state.spans, state.sourceText, sourceText).map((sp, idx) => ({
            ...sp,
            id: `${sp.start}-${sp.end}-${idx}`,
          }));

      return {
        inputMode: 'text',
        sourceText,
        isDemoContent: isDemo,
        docxBatch: [],
        activeDocxId: null,
        spans: nextSpans,
        focusedSpanId: null,
      };
    }),

  addDocxFiles: (files) => {
    const addedIds: string[] = [];
    set((state) => {
      const baseBatch = state.inputMode === 'docx_batch' ? state.docxBatch : [];
      const existingNames = new Set(baseBatch.map((item) => item.name));
      const newItems: DocxBatchItem[] = files.map((file) => {
        const id = crypto.randomUUID();
        addedIds.push(id);
        const uniqueName = deduplicateDocxName(file.name, existingNames);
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
          spans: [],
          manualMarks: [],
          disabledOccurrences: {},
        };
      });

      const nextBatch = [...baseBatch, ...newItems];
      const nextActiveId =
        state.inputMode === 'docx_batch' && state.activeDocxId
          ? state.activeDocxId
          : (newItems[0]?.id ?? null);

      return {
        inputMode: 'docx_batch',
        sourceText: '',
        isDemoContent: false,
        spans: [],
        manualMarks: [],
        disabledOccurrences: {},
        docxBatch: nextBatch,
        activeDocxId: nextActiveId,
        focusedSpanId: null,
      };
    });
    return addedIds;
  },

  updateDocxItem: (id, patch) =>
    set((state) => ({
      docxBatch: state.docxBatch.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })),

  setActiveDocxId: (activeDocxId) => set({ activeDocxId, focusedSpanId: null }),

  removeDocxFile: (id) =>
    set((state) => {
      const idx = state.docxBatch.findIndex((item) => item.id === id);
      if (idx === -1) return state;
      const nextBatch = state.docxBatch.filter((item) => item.id !== id);
      if (nextBatch.length === 0) {
        return {
          inputMode: 'text',
          docxBatch: [],
          activeDocxId: null,
          focusedSpanId: null,
        };
      }
      const nextActiveId =
        state.activeDocxId === id
          ? (nextBatch[Math.min(idx, nextBatch.length - 1)]?.id ?? nextBatch[0].id)
          : state.activeDocxId;
      return {
        docxBatch: nextBatch,
        activeDocxId: nextActiveId,
        focusedSpanId: null,
      };
    }),

  setIncludeExportGlossary: (includeExportGlossary) => set({ includeExportGlossary }),

  setSpans: (spans) => set({ spans }),

  addManualMark: (mark) =>
    set((s) => {
      const entry: ManualMark = { ...mark, id: crypto.randomUUID() };
      if (s.inputMode === 'docx_batch' && s.activeDocxId) {
        return {
          docxBatch: s.docxBatch.map((item) =>
            item.id === s.activeDocxId
              ? { ...item, manualMarks: [...item.manualMarks, entry] }
              : item,
          ),
        };
      }
      return {
        manualMarks: [...s.manualMarks, entry],
      };
    }),

  toggleSpanEnabled: (spanId) =>
    set((s) =>
      updateActiveDocumentSpans(s, (spans, disabledOccurrences) => {
        const target = spans.find((sp) => sp.id === spanId);
        if (!target) return { spans, disabledOccurrences };
        const nextEnabled = !target.enabled;
        const occKey = getOccurrenceKey(spans, target);
        const nextDisabled = { ...disabledOccurrences };
        if (nextEnabled) delete nextDisabled[occKey];
        else nextDisabled[occKey] = true;
        return {
          disabledOccurrences: nextDisabled,
          spans: spans.map((sp) => (sp.id === spanId ? { ...sp, enabled: nextEnabled } : sp)),
        };
      }),
    ),

  setAllSameTermEnabled: (normalizedKey, enabled) =>
    set((s) =>
      updateActiveDocumentSpans(s, (spans, disabledOccurrences) => {
        const nextDisabled = { ...disabledOccurrences };
        const nextSpans = spans.map((sp) => {
          if (sp.normalizedKey !== normalizedKey) return sp;
          const occKey = getOccurrenceKey(spans, sp);
          if (enabled) delete nextDisabled[occKey];
          else nextDisabled[occKey] = true;
          return { ...sp, enabled };
        });
        return { disabledOccurrences: nextDisabled, spans: nextSpans };
      }),
    ),

  setCategoryEnabledForDoc: (category, enabled) =>
    set((s) =>
      updateActiveDocumentSpans(s, (spans, disabledOccurrences) => {
        const nextDisabled = { ...disabledOccurrences };
        const nextSpans = spans.map((sp) => {
          if (sp.category !== category) return sp;
          const occKey = getOccurrenceKey(spans, sp);
          if (enabled) delete nextDisabled[occKey];
          else nextDisabled[occKey] = true;
          return { ...sp, enabled };
        });
        return { disabledOccurrences: nextDisabled, spans: nextSpans };
      }),
    ),

  setCustomPlaceholder: (normalizedKey, placeholder) =>
    set((s) => ({
      customPlaceholders: { ...s.customPlaceholders, [normalizedKey]: placeholder },
      spans: s.spans.map((sp) =>
        sp.normalizedKey === normalizedKey ? { ...sp, placeholder } : sp,
      ),
      docxBatch: s.docxBatch.map((item) => ({
        ...item,
        spans: item.spans.map((sp) =>
          sp.normalizedKey === normalizedKey ? { ...sp, placeholder } : sp,
        ),
      })),
    })),

  setFocusedSpanId: (focusedSpanId) => set({ focusedSpanId }),

  clearWorkbench: () =>
    set({
      inputMode: 'text',
      sourceText: '',
      isDemoContent: false,
      docxBatch: [],
      activeDocxId: null,
      spans: [],
      manualMarks: [],
      disabledOccurrences: {},
      customPlaceholders: {},
      focusedSpanId: null,
    }),
}));
