import { create } from 'zustand';
import { projectSpansAcrossEdit } from '@/engine/merger';
import type {
  ActiveView,
  EntityCategory,
  InputMode,
  LoadedFileMeta,
  Locale,
  ModelLoadStatus,
  RedactionSpan,
} from '@/types';

export interface ManualMark {
  id: string;
  text: string;
  category: EntityCategory;
  applyAll: boolean;
  start?: number;
  end?: number;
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
  loadedFile: LoadedFileMeta | null;
  spans: RedactionSpan[];
  manualMarks: ManualMark[];
  /** Preserves per-occurrence keep/redact overrides across text edits: `${original}::${occIdx}` */
  disabledOccurrences: Record<string, boolean>;
  /** Preserves custom placeholder renames per normalizedKey */
  customPlaceholders: Record<string, string>;
  focusedSpanId: string | null;

  setActiveView: (view: ActiveView) => void;
  toggleLocale: () => void;
  setMappingDrawerOpen: (open: boolean) => void;
  setPrivacyModalOpen: (open: boolean) => void;
  setModelStatus: (status: ModelLoadStatus) => void;
  bumpNerRevision: () => void;

  setSourceText: (text: string, isDemo?: boolean) => void;
  setLoadedFile: (file: LoadedFileMeta | null, extractedText?: string) => void;
  setSpans: (spans: RedactionSpan[]) => void;
  addManualMark: (mark: Omit<ManualMark, 'id'>) => void;
  toggleSpanEnabled: (spanId: string) => void;
  setAllSameTermEnabled: (normalizedKey: string, enabled: boolean) => void;
  setCategoryEnabledForDoc: (category: EntityCategory, enabled: boolean) => void;
  setCustomPlaceholder: (normalizedKey: string, placeholder: string) => void;
  setFocusedSpanId: (spanId: string | null) => void;
  clearWorkbench: () => void;
}

const detectInitialLocale = (): Locale => {
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')) {
    return 'zh';
  }
  return 'en';
};

export function getOccurrenceKey(spans: RedactionSpan[], target: RedactionSpan): string {
  let idx = 0;
  for (const s of spans) {
    if (s.id === target.id) break;
    if (s.original === target.original) idx += 1;
  }
  return `${target.original}::${idx}`;
}

export const useAppStore = create<AppState>((set) => ({
  activeView: 'workbench',
  locale: detectInitialLocale(),
  mappingDrawerOpen: false,
  privacyModalOpen: false,
  modelStatus: { state: 'idle' },
  nerRevision: 0,

  inputMode: 'text',
  sourceText: '',
  isDemoContent: false,
  loadedFile: null,
  spans: [],
  manualMarks: [],
  disabledOccurrences: {},
  customPlaceholders: {},
  focusedSpanId: null,

  setActiveView: (activeView) => set({ activeView }),
  toggleLocale: () => set((s) => ({ locale: s.locale === 'zh' ? 'en' : 'zh' })),
  setMappingDrawerOpen: (mappingDrawerOpen) => set({ mappingDrawerOpen }),
  setPrivacyModalOpen: (privacyModalOpen) => set({ privacyModalOpen }),
  setModelStatus: (modelStatus) => set({ modelStatus }),
  bumpNerRevision: () => set((s) => ({ nerRevision: s.nerRevision + 1 })),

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
        loadedFile: null,
        spans: nextSpans,
        focusedSpanId: null,
      };
    }),

  setLoadedFile: (loadedFile, extractedText = '') =>
    set({
      inputMode: loadedFile ? 'file' : 'text',
      loadedFile,
      sourceText: extractedText,
      isDemoContent: false,
      manualMarks: [],
      disabledOccurrences: {},
      customPlaceholders: {},
    }),

  setSpans: (spans) => set({ spans }),

  addManualMark: (mark) =>
    set((s) => ({
      manualMarks: [...s.manualMarks, { ...mark, id: crypto.randomUUID() }],
    })),

  toggleSpanEnabled: (spanId) =>
    set((s) => {
      const target = s.spans.find((sp) => sp.id === spanId);
      if (!target) return s;
      const nextEnabled = !target.enabled;
      const occKey = getOccurrenceKey(s.spans, target);
      const nextDisabled = { ...s.disabledOccurrences };
      if (nextEnabled) delete nextDisabled[occKey];
      else nextDisabled[occKey] = true;

      return {
        disabledOccurrences: nextDisabled,
        spans: s.spans.map((sp) => (sp.id === spanId ? { ...sp, enabled: nextEnabled } : sp)),
      };
    }),

  setAllSameTermEnabled: (normalizedKey, enabled) =>
    set((s) => {
      const nextDisabled = { ...s.disabledOccurrences };
      const nextSpans = s.spans.map((sp) => {
        if (sp.normalizedKey !== normalizedKey) return sp;
        const occKey = getOccurrenceKey(s.spans, sp);
        if (enabled) delete nextDisabled[occKey];
        else nextDisabled[occKey] = true;
        return { ...sp, enabled };
      });
      return { disabledOccurrences: nextDisabled, spans: nextSpans };
    }),

  setCategoryEnabledForDoc: (category, enabled) =>
    set((s) => {
      const nextDisabled = { ...s.disabledOccurrences };
      const nextSpans = s.spans.map((sp) => {
        if (sp.category !== category) return sp;
        const occKey = getOccurrenceKey(s.spans, sp);
        if (enabled) delete nextDisabled[occKey];
        else nextDisabled[occKey] = true;
        return { ...sp, enabled };
      });
      return { disabledOccurrences: nextDisabled, spans: nextSpans };
    }),

  setCustomPlaceholder: (normalizedKey, placeholder) =>
    set((s) => ({
      customPlaceholders: { ...s.customPlaceholders, [normalizedKey]: placeholder },
      spans: s.spans.map((sp) =>
        sp.normalizedKey === normalizedKey ? { ...sp, placeholder } : sp,
      ),
    })),

  setFocusedSpanId: (focusedSpanId) => set({ focusedSpanId }),

  clearWorkbench: () =>
    set({
      inputMode: 'text',
      sourceText: '',
      isDemoContent: false,
      loadedFile: null,
      spans: [],
      manualMarks: [],
      disabledOccurrences: {},
      customPlaceholders: {},
      focusedSpanId: null,
    }),
}));
