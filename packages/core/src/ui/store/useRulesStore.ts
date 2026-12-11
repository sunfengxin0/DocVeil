import { create } from 'zustand';
import { buildDefaultEnabledRules } from '../../engine/rules/pack';
import type { CategoryId, EditionConfig, RuleGroupId, RulePack } from '../../types';

let activeRulePack: RulePack | null = null;
let activeStorageKey: string | null = null;

interface PersistedRulesPayload {
  enabledRules?: Record<string, boolean>;
  whitelistRaw?: string;
  customTermsRaw?: string;
}

function readPersistedRules(storageKey: string): PersistedRulesPayload | null {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: PersistedRulesPayload } | PersistedRulesPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    return 'state' in parsed && parsed.state ? parsed.state : (parsed as PersistedRulesPayload);
  } catch {
    return null;
  }
}

function writePersistedRules(storageKey: string | null, state: Pick<RulesState, 'enabledRules' | 'whitelistRaw' | 'customTermsRaw'>): void {
  if (!storageKey || typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({
        state: {
          enabledRules: state.enabledRules,
          whitelistRaw: state.whitelistRaw,
          customTermsRaw: state.customTermsRaw,
        },
        version: 1,
      }),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function initRulesStoreForEdition(config: EditionConfig): void {
  activeRulePack = config.rulePack;
  activeStorageKey = `${config.storagePrefix}_rules_config_v1`;

  const defaults = buildDefaultEnabledRules(config.rulePack);
  const persisted = readPersistedRules(activeStorageKey);

  useRulesStore.setState({
    enabledRules: persisted?.enabledRules
      ? { ...defaults, ...persisted.enabledRules }
      : defaults,
    whitelistRaw:
      typeof persisted?.whitelistRaw === 'string'
        ? persisted.whitelistRaw
        : config.rulePack.defaults.whitelistRaw,
    customTermsRaw:
      typeof persisted?.customTermsRaw === 'string'
        ? persisted.customTermsRaw
        : config.rulePack.defaults.customTermsRaw,
  });
}

interface RulesState {
  enabledRules: Record<string, boolean>;
  whitelistRaw: string;
  customTermsRaw: string;

  toggleRule: (key: CategoryId) => void;
  setGroupEnabled: (group: RuleGroupId, enabled: boolean) => void;
  setWhitelistRaw: (raw: string) => void;
  addToWhitelist: (term: string) => void;
  setCustomTermsRaw: (raw: string) => void;
  resetDefaults: () => void;
}

export const useRulesStore = create<RulesState>((set) => ({
  enabledRules: { custom: true },
  whitelistRaw: '',
  customTermsRaw: '',

  toggleRule: (key) =>
    set((s) => {
      const next = { ...s, enabledRules: { ...s.enabledRules, [key]: !s.enabledRules[key] } };
      writePersistedRules(activeStorageKey, next);
      return { enabledRules: next.enabledRules };
    }),

  setGroupEnabled: (group, enabled) =>
    set((s) => {
      const nextEnabled = { ...s.enabledRules };
      if (activeRulePack) {
        for (const cat of activeRulePack.categories) {
          if (cat.groupId === group) nextEnabled[cat.id] = enabled;
        }
      }
      writePersistedRules(activeStorageKey, {
        enabledRules: nextEnabled,
        whitelistRaw: s.whitelistRaw,
        customTermsRaw: s.customTermsRaw,
      });
      return { enabledRules: nextEnabled };
    }),

  setWhitelistRaw: (whitelistRaw) =>
    set((s) => {
      writePersistedRules(activeStorageKey, {
        enabledRules: s.enabledRules,
        whitelistRaw,
        customTermsRaw: s.customTermsRaw,
      });
      return { whitelistRaw };
    }),

  addToWhitelist: (term) =>
    set((s) => {
      const clean = term.trim();
      if (!clean) return s;
      const existing = s.whitelistRaw.split('\n').map((l) => l.trim());
      if (existing.includes(clean)) return s;
      const sep = s.whitelistRaw.endsWith('\n') || !s.whitelistRaw ? '' : '\n';
      const whitelistRaw = `${s.whitelistRaw}${sep}${clean}`;
      writePersistedRules(activeStorageKey, {
        enabledRules: s.enabledRules,
        whitelistRaw,
        customTermsRaw: s.customTermsRaw,
      });
      return { whitelistRaw };
    }),

  setCustomTermsRaw: (customTermsRaw) =>
    set((s) => {
      writePersistedRules(activeStorageKey, {
        enabledRules: s.enabledRules,
        whitelistRaw: s.whitelistRaw,
        customTermsRaw,
      });
      return { customTermsRaw };
    }),

  resetDefaults: () =>
    set(() => {
      const next = {
        enabledRules: activeRulePack ? buildDefaultEnabledRules(activeRulePack) : { custom: true },
        whitelistRaw: activeRulePack?.defaults.whitelistRaw ?? '',
        customTermsRaw: activeRulePack?.defaults.customTermsRaw ?? '',
      };
      writePersistedRules(activeStorageKey, next);
      return next;
    }),
}));
