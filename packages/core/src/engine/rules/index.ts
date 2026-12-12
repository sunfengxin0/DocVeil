import type { RawDetection, RuleEngineOptions, RulePack } from '../../types';
import { AhoCorasick } from './ahoCorasick';
import { compileRulePack } from './pack';

export type { RawDetection, RuleEngineOptions, RulePack } from '../../types';

export { AhoCorasick, type AcMatch } from './ahoCorasick';
export {
  buildDefaultEnabledRules,
  compileRulePack,
  getCategoryLabelFromPack,
  getCategorySpec,
  getPlaceholderPrefixFromPack,
  normalizeEntityKey,
  type CompiledRulePack,
} from './pack';
export {
  createAmountRule,
  createBankCardRule,
  createCardSecurityRule,
  createCryptoRule,
  createDateRule,
  createDobRule,
  createEmailRule,
  createNetworkRule,
  createPassportRule,
  createSecretRule,
  createSwiftBicRule,
  createVinRule,
  type AmountRuleFactoryOptions,
  type CryptoRuleFactoryOptions,
  type DateRuleFactoryOptions,
  type DobRuleFactoryOptions,
  type NetworkRuleFactoryOptions,
  type PassportRuleFactoryOptions,
  type SecretRuleFactoryOptions,
  type SwiftBicRuleFactoryOptions,
  type UniversalRuleFactoryOptions,
  type VinRuleFactoryOptions,
} from './factories';
export {
  isPlausibleDate,
  isValidBech32Btc,
  isValidIpv4,
  isValidIpv6,
  isValidLuhn,
  isValidMacAddress,
  isValidSwiftBic,
  isValidVin,
} from './validators';

/**
 * Synchronous rule + Aho-Corasick dictionary detection layer (< 10ms),
 * driven completely by the injected regional RulePack.
 */
export function runRuleEngine(
  text: string,
  options: RuleEngineOptions,
  rulePack: RulePack,
): RawDetection[] {
  if (!text) return [];
  const compiled = compileRulePack(rulePack);
  const results: RawDetection[] = [];

  for (const spec of compiled.regexRules) {
    if (!options.enabledRules[spec.category]) continue;
    const baseFlags = spec.pattern.flags;
    const flags = spec.captureGroup && !baseFlags.includes('d') ? `${baseFlags}d` : baseFlags;
    const regex = new RegExp(spec.pattern.source, flags);
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      let value = match[0];
      let start = match.index;

      if (spec.captureGroup && match[spec.captureGroup]) {
        const captured = match[spec.captureGroup];
        const indices = (match as RegExpExecArray & { indices?: Array<[number, number] | undefined> })
          .indices;
        const capRange = indices?.[spec.captureGroup];
        if (capRange) {
          start = capRange[0];
          value = captured;
        } else {
          const innerOffset = value.lastIndexOf(captured);
          if (innerOffset >= 0) {
            start += innerOffset;
            value = captured;
          }
        }
      }

      if (spec.trimMatch) {
        const { trimLeft, trimRight } = spec.trimMatch(value);
        if (trimLeft > 0 || trimRight > 0) {
          start += trimLeft;
          value = value.slice(trimLeft, value.length - trimRight);
        }
      }

      if (!value) continue;

      const end = start + value.length;

      if (spec.contextPattern) {
        const win = spec.contextWindow ?? 24;
        const ctxStart = Math.max(0, start - win);
        const ctxEnd = Math.min(text.length, end + win);
        const snippet = text.slice(ctxStart, ctxEnd);
        if (!spec.contextPattern.test(snippet)) {
          continue;
        }
      }

      if (spec.validator && !spec.validator(value, text, start)) {
        continue;
      }

      results.push({
        start,
        end,
        original: value,
        category: spec.category,
        source: spec.source,
      });
    }
  }

  for (const matcher of compiled.acMatchers) {
    if (!options.enabledRules[matcher.category]) continue;
    for (const hit of matcher.automaton.search(text)) {
      results.push({
        start: hit.start,
        end: hit.end,
        original: hit.term,
        category: matcher.category,
        source: 'rule',
      });
    }
  }

  // Custom sensitive terms (Aho-Corasick)
  const cleanCustom = options.customTerms
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !t.startsWith('#'));
  if (cleanCustom.length > 0) {
    const customAc = new AhoCorasick(cleanCustom);
    for (const hit of customAc.search(text)) {
      results.push({
        start: hit.start,
        end: hit.end,
        original: hit.term,
        category: 'custom',
        source: 'custom_dict',
      });
    }
  }

  return results;
}
