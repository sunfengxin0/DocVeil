import type { CategoryColorToken, CategorySpec, RegexRuleSpec } from '../../types';
import { isValidIpv4, isValidLuhn } from './validators';

export interface UniversalRuleFactoryOptions {
  groupId?: string;
  label: string;
  description: string;
  placeholderPrefix: string;
  defaultEnabled?: boolean;
  color?: CategoryColorToken;
}

export function createEmailRule(opts: UniversalRuleFactoryOptions): CategorySpec {
  return {
    id: 'email',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'cyan',
    strongSampling: true,
    normalizeKey: (original) => `email:${original.trim().toLowerCase()}`,
    regexRules: [
      {
        category: 'email',
        source: 'rule',
        pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
      },
    ],
  };
}

export function createBankCardRule(opts: UniversalRuleFactoryOptions): CategorySpec {
  return {
    id: 'bank_card',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'amber',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `bank_card:${original.replace(/[\s.-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'bank_card',
        source: 'strong_rule',
        pattern: /(?<!\d)(?:\d[\s-]?){13,19}(?!\d)/g,
        validator: (val) => isValidLuhn(val),
      },
    ],
  };
}

export interface PassportRuleFactoryOptions extends UniversalRuleFactoryOptions {
  contextPattern: RegExp;
  contextWindow?: number;
}

export function createPassportRule(opts: PassportRuleFactoryOptions): CategorySpec {
  return {
    id: 'passport',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'rose',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'passport',
        source: 'rule',
        pattern: /\b(?:[EGDSP]\d{8}|E[A-Z]\d{7}|[A-Z]{1,2}\d{7,8})\b/gi,
        contextPattern: opts.contextPattern,
        contextWindow: opts.contextWindow ?? 24,
      },
    ],
  };
}

export interface NetworkRuleFactoryOptions extends UniversalRuleFactoryOptions {
  /** Characters excluded from the end of matched HTTP(S) URLs */
  urlStopChars?: string;
}

export function createNetworkRule(opts: NetworkRuleFactoryOptions): CategorySpec {
  const stopChars = opts.urlStopChars ?? `\\s"'<>()\\[\\]{}`;
  const urlPattern = new RegExp(`https?:\\/\\/[^${stopChars}]+`, 'gi');

  return {
    id: 'network',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'orange',
    normalizeKey: (original) => `network:${original.trim().toLowerCase()}`,
    regexRules: [
      {
        category: 'network',
        source: 'rule',
        pattern: urlPattern,
      },
      {
        category: 'network',
        source: 'rule',
        pattern: /(?<![\dvV.])(?:\d{1,3}\.){3}\d{1,3}(?!\.\d|\d)/g,
        validator: (val, fullText, start) => {
          if (!isValidIpv4(val)) return false;
          const before = fullText.slice(Math.max(0, start - 10), start);
          if (/(?:ver|version|v)\s*$/i.test(before)) return false;
          return true;
        },
      },
    ],
  };
}

export interface SecretRuleFactoryOptions extends UniversalRuleFactoryOptions {
  extraRules?: RegexRuleSpec[];
}

export function createSecretRule(opts: SecretRuleFactoryOptions): CategorySpec {
  return {
    id: 'secret',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'orange',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'secret',
        source: 'rule',
        pattern:
          /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
      },
      {
        category: 'secret',
        source: 'rule',
        pattern:
          /(?:Bearer\s+|(?:api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["']?)([A-Za-z0-9._-]{12,})/gi,
        captureGroup: 1,
      },
      ...(opts.extraRules ?? []),
    ],
  };
}

export interface AmountRuleFactoryOptions extends UniversalRuleFactoryOptions {
  pattern: RegExp;
}

export function createAmountRule(opts: AmountRuleFactoryOptions): CategorySpec {
  return {
    id: 'amount',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? false,
    color: opts.color ?? 'amber',
    regexRules: [
      {
        category: 'amount',
        source: 'rule',
        pattern: opts.pattern,
      },
    ],
  };
}
