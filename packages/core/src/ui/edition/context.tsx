import { createContext, useContext, type ReactNode } from 'react';
import type { EditionConfig, EditionMessages } from '../../types';
import { useAppStore, initAppStoreForEdition } from '../store/useAppStore';
import { initMappingStoreForEdition } from '../store/useMappingStore';
import { initRestoreStoreForEdition } from '../store/useRestoreStore';
import { initRulesStoreForEdition } from '../store/useRulesStore';
import { setSpreadsheetStoreRulePack } from '../store/useSpreadsheetStore';

let activeEdition: EditionConfig | null = null;

export function configureEdition(config: EditionConfig): void {
  if (activeEdition === config) return;
  activeEdition = config;
  initAppStoreForEdition(config);
  initRulesStoreForEdition(config);
  initMappingStoreForEdition(config);
  initRestoreStoreForEdition(config);
  setSpreadsheetStoreRulePack(config.rulePack);
}

export function getActiveEdition(): EditionConfig {
  if (!activeEdition) {
    throw new Error('Edition is not configured. Call configureEdition() before rendering.');
  }
  return activeEdition;
}

export function getEditionMessages(
  config: EditionConfig,
  locale?: string,
): EditionMessages {
  if (locale && config.locales && config.locales[locale]) {
    return config.locales[locale].messages;
  }
  return config.messages;
}

export function formatMessage(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

const EditionContext = createContext<EditionConfig | null>(null);

export interface EditionProviderProps {
  config: EditionConfig;
  children: ReactNode;
}

export function EditionProvider({ config, children }: EditionProviderProps) {
  configureEdition(config);
  return <EditionContext.Provider value={config}>{children}</EditionContext.Provider>;
}

export function useEdition(): EditionConfig {
  const ctx = useContext(EditionContext);
  if (ctx) return ctx;
  return getActiveEdition();
}

export function useMessages(): EditionMessages {
  const edition = useEdition();
  const locale = useAppStore((s) => s.locale);
  return getEditionMessages(edition, locale);
}
