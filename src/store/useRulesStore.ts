import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { EntityCategory, RuleGroupId } from '@/types';
import { RULE_DEFINITIONS } from '@/i18n/messages';

const buildDefaultEnabledMap = (): Record<EntityCategory, boolean> => {
  const map = { custom: true } as Record<EntityCategory, boolean>;
  for (const def of RULE_DEFINITIONS) {
    map[def.key] = def.defaultEnabled;
  }
  return map;
};

interface RulesState {
  enabledRules: Record<EntityCategory, boolean>;
  whitelistRaw: string;
  customTermsRaw: string;

  toggleRule: (key: EntityCategory) => void;
  setGroupEnabled: (group: RuleGroupId, enabled: boolean) => void;
  setWhitelistRaw: (raw: string) => void;
  addToWhitelist: (term: string) => void;
  setCustomTermsRaw: (raw: string) => void;
  resetDefaults: () => void;
}

export const useRulesStore = create<RulesState>()(
  persist(
    (set) => ({
      enabledRules: buildDefaultEnabledMap(),
      whitelistRaw: '# 每行一个词，# 开头为注释\n甲方\n乙方\nPlaintiff\nDefendant',
      customTermsRaw: '# 每行一个专有敏感词\n',

      toggleRule: (key) =>
        set((s) => ({
          enabledRules: { ...s.enabledRules, [key]: !s.enabledRules[key] },
        })),

      setGroupEnabled: (group, enabled) =>
        set((s) => {
          const next = { ...s.enabledRules };
          for (const def of RULE_DEFINITIONS) {
            if (def.group === group) next[def.key] = enabled;
          }
          return { enabledRules: next };
        }),

      setWhitelistRaw: (whitelistRaw) => set({ whitelistRaw }),

      addToWhitelist: (term) =>
        set((s) => {
          const clean = term.trim();
          if (!clean) return s;
          const existing = s.whitelistRaw.split('\n').map((l) => l.trim());
          if (existing.includes(clean)) return s;
          const sep = s.whitelistRaw.endsWith('\n') || !s.whitelistRaw ? '' : '\n';
          return { whitelistRaw: `${s.whitelistRaw}${sep}${clean}` };
        }),

      setCustomTermsRaw: (customTermsRaw) => set({ customTermsRaw }),
      resetDefaults: () =>
        set({
          enabledRules: buildDefaultEnabledMap(),
          whitelistRaw: '# 每行一个词，# 开头为注释\n甲方\n乙方\nPlaintiff\nDefendant',
          customTermsRaw: '# 每行一个专有敏感词\n',
        }),
    }),
    {
      name: 'docveil_rules_config_v1',
    },
  ),
);
