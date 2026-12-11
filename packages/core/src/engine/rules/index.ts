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
  createEmailRule,
  createNetworkRule,
  createPassportRule,
  createSecretRule,
  type AmountRuleFactoryOptions,
  type NetworkRuleFactoryOptions,
  type PassportRuleFactoryOptions,
  type SecretRuleFactoryOptions,
  type UniversalRuleFactoryOptions,
} from './factories';
export { isValidIpv4, isValidLuhn } from './validators';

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
    const regex = new RegExp(spec.pattern.source, spec.pattern.flags);
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      let value = match[0];
      let start = match.index;

      if (spec.captureGroup && match[spec.captureGroup]) {
        const captured = match[spec.captureGroup];
        const innerOffset = value.indexOf(captured);
        if (innerOffset >= 0) {
          start += innerOffset;
          value = captured;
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
