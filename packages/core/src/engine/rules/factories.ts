import type { CategoryColorToken, CategorySpec, RegexRuleSpec } from '../../types';
import {
  hasVinCharacterMix,
  isPlausibleDate,
  isValidBech32Btc,
  isValidIpv4,
  isValidIpv6,
  isValidLuhn,
  isValidMacAddress,
  isValidSwiftBic,
  isValidVin,
} from './validators';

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
        pattern: /(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g,
        validator: (val) => isValidLuhn(val),
      },
    ],
  };
}

export function createCardSecurityRule(opts: UniversalRuleFactoryOptions): CategorySpec {
  return {
    id: 'card_security',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'amber',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'card_security',
        source: 'rule',
        pattern:
          /(?:CVV2?|CVC2?|CID|CVN2?|CSC|安全码|校验码|卡验证码)\s*[:：=#]?\s*(\d{3,4})(?!\d)/gi,
        captureGroup: 1,
      },
      {
        category: 'card_security',
        source: 'rule',
        pattern:
          /(?:exp(?:iry|iration)?(?:\s*date)?|valid\s*thru|有效期至?)\s*[:：=#]?\s*((?:0[1-9]|1[0-2])\s*[\/-]\s*(?:\d{2}|\d{4}))(?![\d\/-])/gi,
        captureGroup: 1,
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
      {
        category: 'network',
        source: 'rule',
        pattern:
          /(?<![0-9A-Za-z:])(?:[0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}(?:\.\d{1,3}\.\d{1,3}\.\d{1,3})?(?![0-9A-Za-z:])/g,
        validator: (val) => isValidIpv6(val),
      },
      {
        category: 'network',
        source: 'rule',
        pattern: /(?<![0-9A-Fa-f:-])(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])/g,
        validator: (val) => isValidMacAddress(val),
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
        source: 'strong_rule',
        pattern:
          /-----BEGIN\s+(?:RSA\s+|EC\s+|DSA\s+|OPENSSH\s+|PGP\s+|ENCRYPTED\s+)?PRIVATE\s+KEY-----[\s\S]{16,4096}?-----END\s+(?:RSA\s+|EC\s+|DSA\s+|OPENSSH\s+|PGP\s+|ENCRYPTED\s+)?PRIVATE\s+KEY-----/g,
      },
      {
        category: 'secret',
        source: 'strong_rule',
        pattern:
          /\b(?:jdbc:(?:mysql|postgresql|postgres|sqlserver|oracle:thin|mariadb|clickhouse):[^\s"'<>]+|(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql):\/\/[^\s"'<>]+)\b/gi,
        validator: (val) => val.includes('@') || /^jdbc:/i.test(val),
      },
      {
        category: 'secret',
        source: 'strong_rule',
        pattern:
          /\b(?:sk-(?:ant-(?:api\d{2}-)?|proj-|svcacct-|admin-|live-|test-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|(?:sk|pk|rk)_(?:live|test)_[0-9A-Za-z]{24,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|(?:AKIA|ASIA)[0-9A-Z]{16}|LTAI[A-Za-z0-9]{12,24}|AKID[A-Za-z0-9]{20,40}|xox[baprs]-[0-9A-Za-z-]{10,}|hf_[A-Za-z0-9]{20,}|gsk_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
      },
      {
        category: 'secret',
        source: 'rule',
        pattern: /\bBasic\s+([A-Za-z0-9+/]{12,}={0,2})(?![A-Za-z0-9+/=])/g,
        captureGroup: 1,
      },
      {
        category: 'secret',
        source: 'rule',
        pattern:
          /(?:Bearer\s+|(?:api[_-]?key|access[_-]?key[_-]?secret|secret[_-]?key|client[_-]?secret|secret|token|password|passwd)\s*[:=]\s*["']?)([A-Za-z0-9._\-!@#$%^&*]{12,})/gi,
        captureGroup: 1,
      },
      ...(opts.extraRules ?? []),
    ],
  };
}

export interface VinRuleFactoryOptions extends UniversalRuleFactoryOptions {
  contextPattern: RegExp;
  contextWindow?: number;
}

export function createVinRule(opts: VinRuleFactoryOptions): CategorySpec {
  return {
    id: 'vin',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'blue',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `vin:${original.trim().toUpperCase()}`,
    regexRules: [
      {
        category: 'vin',
        source: 'strong_rule',
        pattern: /(?<![0-9A-Za-z])[A-HJ-NPR-Z0-9]{17}(?![0-9A-Za-z])/gi,
        validator: (val) => isValidVin(val),
      },
      {
        category: 'vin',
        source: 'rule',
        pattern: /(?<![0-9A-Za-z])[A-HJ-NPR-Z0-9]{17}(?![0-9A-Za-z])/gi,
        contextPattern: opts.contextPattern,
        contextWindow: opts.contextWindow ?? 24,
        validator: (val) => hasVinCharacterMix(val),
      },
    ],
  };
}

export interface SwiftBicRuleFactoryOptions extends UniversalRuleFactoryOptions {
  contextPattern: RegExp;
  contextWindow?: number;
}

export function createSwiftBicRule(opts: SwiftBicRuleFactoryOptions): CategorySpec {
  return {
    id: 'swift_bic',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'amber',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `swift_bic:${original.trim().toUpperCase()}`,
    regexRules: [
      {
        category: 'swift_bic',
        source: 'rule',
        pattern: /\b[A-Z]{4}[A-Z]{2}[A-Z2-9][A-NP-Z0-9](?:[A-Z0-9]{3})?\b/g,
        contextPattern: opts.contextPattern,
        contextWindow: opts.contextWindow ?? 28,
        validator: (val) => isValidSwiftBic(val),
      },
    ],
  };
}

export interface DobRuleFactoryOptions extends UniversalRuleFactoryOptions {
  pattern: RegExp;
}

export function createDobRule(opts: DobRuleFactoryOptions): CategorySpec {
  return {
    id: 'dob',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? true,
    color: opts.color ?? 'indigo',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'dob',
        source: 'strong_rule',
        pattern: opts.pattern,
        captureGroup: 1,
        validator: (val) => isPlausibleDate(val),
      },
    ],
  };
}

export interface DateRuleFactoryOptions extends UniversalRuleFactoryOptions {
  pattern: RegExp;
}

export function createDateRule(opts: DateRuleFactoryOptions): CategorySpec {
  return {
    id: 'date',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? false,
    color: opts.color ?? 'slate',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'date',
        source: 'rule',
        pattern: opts.pattern,
        validator: (val) => isPlausibleDate(val),
      },
    ],
  };
}

export interface CryptoRuleFactoryOptions extends UniversalRuleFactoryOptions {
  contextPattern: RegExp;
  contextWindow?: number;
}

export function createCryptoRule(opts: CryptoRuleFactoryOptions): CategorySpec {
  return {
    id: 'crypto',
    groupId: opts.groupId ?? 'universal',
    label: opts.label,
    description: opts.description,
    placeholderPrefix: opts.placeholderPrefix,
    defaultEnabled: opts.defaultEnabled ?? false,
    color: opts.color ?? 'amber',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'crypto',
        source: 'strong_rule',
        pattern: /\bbc1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{11,87}\b/g,
        validator: (val) => isValidBech32Btc(val),
      },
      {
        category: 'crypto',
        source: 'rule',
        pattern: /\b(?:[13][a-km-zA-HJ-NP-Z1-9]{25,34}|0x[a-fA-F0-9]{40}|T[A-Za-z1-9]{33})\b/g,
        contextPattern: opts.contextPattern,
        contextWindow: opts.contextWindow ?? 32,
      },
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
