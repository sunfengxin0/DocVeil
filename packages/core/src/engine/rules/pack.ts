import type {
  CategoryId,
  CategorySpec,
  RegexRuleSpec,
  RuleGroupSpec,
  RulePack,
} from '../../types';
import { AhoCorasick } from './ahoCorasick';

export interface CompiledAcMatcher {
  category: CategoryId;
  automaton: AhoCorasick;
}

export interface CompiledRulePack {
  pack: RulePack;
  sortedGroups: RuleGroupSpec[];
  categoryMap: Map<string, CategorySpec>;
  regexRules: RegexRuleSpec[];
  acMatchers: CompiledAcMatcher[];
  strongSamplingRules: Record<string, boolean>;
  textOnlyCategories: Set<string>;
  builtinTagPattern: RegExp | null;
  prefixCategoryTable: Array<{ prefix: string; category: CategoryId }>;
}

const DEFAULT_NORMALIZE_STRIP_CATEGORIES = new Set(['bank_card']);

const DEFAULT_NORMALIZE_LOWER_CATEGORIES = new Set(['email', 'network']);

const DEFAULT_TEXT_ONLY_CATEGORIES = new Set(['bank_card', 'passport', 'secret']);

function escapeRegexLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const compiledCache = new WeakMap<RulePack, CompiledRulePack>();

export function compileRulePack(pack: RulePack): CompiledRulePack {
  const cached = compiledCache.get(pack);
  if (cached) return cached;

  const sortedGroups = [...pack.groups].sort((a, b) => a.order - b.order);
  const categoryMap = new Map<string, CategorySpec>();
  const regexRules: RegexRuleSpec[] = [];
  const acMatchers: CompiledAcMatcher[] = [];
  const strongSamplingRules: Record<string, boolean> = { custom: false };
  const textOnlyCategories = new Set<string>(DEFAULT_TEXT_ONLY_CATEGORIES);

  const prefixEntries: Array<{ prefix: string; category: CategoryId }> = [];

  for (const cat of pack.categories) {
    categoryMap.set(cat.id, cat);
    strongSamplingRules[cat.id] = Boolean(cat.strongSampling);
    if (cat.textOnlyInSpreadsheet) {
      textOnlyCategories.add(cat.id);
    }
    if (cat.regexRules) {
      regexRules.push(...cat.regexRules);
    }
    if (cat.acTerms && cat.acTerms.length > 0) {
      acMatchers.push({
        category: cat.id,
        automaton: new AhoCorasick(cat.acTerms),
      });
    }
    if (cat.placeholderPrefix) {
      prefixEntries.push({ prefix: cat.placeholderPrefix, category: cat.id });
    }
  }

  if (pack.customPlaceholderPrefix) {
    prefixEntries.push({ prefix: pack.customPlaceholderPrefix, category: 'custom' });
  }

  const prefixCategoryTable = prefixEntries.sort((a, b) => b.prefix.length - a.prefix.length);

  const uniquePrefixes = [...new Set(pack.builtinPlaceholderPrefixes.filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  const builtinTagPattern =
    uniquePrefixes.length > 0
      ? new RegExp(
          `[\\[【]((?:${uniquePrefixes.map(escapeRegexLiteral).join('|')})\\d+)[\\]】]`,
          'g',
        )
      : null;

  const compiled: CompiledRulePack = {
    pack,
    sortedGroups,
    categoryMap,
    regexRules,
    acMatchers,
    strongSamplingRules,
    textOnlyCategories,
    builtinTagPattern,
    prefixCategoryTable,
  };

  compiledCache.set(pack, compiled);
  return compiled;
}

export function buildDefaultEnabledRules(pack: RulePack): Record<string, boolean> {
  const map: Record<string, boolean> = { custom: true };
  for (const cat of pack.categories) {
    map[cat.id] = cat.defaultEnabled;
  }
  return map;
}

export function getCategorySpec(
  category: CategoryId,
  pack?: RulePack | null,
): CategorySpec | undefined {
  if (!pack) return undefined;
  return compileRulePack(pack).categoryMap.get(category);
}

export function getCategoryLabelFromPack(
  category: CategoryId,
  pack: RulePack,
  customLabel = 'Custom Term',
): string {
  if (category === 'custom') return customLabel;
  return compileRulePack(pack).categoryMap.get(category)?.label ?? customLabel;
}

export function getPlaceholderPrefixFromPack(
  category: CategoryId,
  pack: RulePack,
): string {
  if (category === 'custom') return pack.customPlaceholderPrefix;
  return compileRulePack(pack).categoryMap.get(category)?.placeholderPrefix ?? pack.unknownPlaceholderPrefix;
}

export function normalizeEntityKey(
  original: string,
  category: CategoryId,
  pack?: RulePack | null,
): string {
  if (pack) {
    const spec = compileRulePack(pack).categoryMap.get(category);
    if (spec?.normalizeKey) {
      return spec.normalizeKey(original);
    }
  }
  if (DEFAULT_NORMALIZE_LOWER_CATEGORIES.has(category)) {
    return `${category}:${original.trim().toLowerCase()}`;
  }
  if (DEFAULT_NORMALIZE_STRIP_CATEGORIES.has(category)) {
    return `${category}:${original.replace(/[\s.-]/g, '').toUpperCase()}`;
  }
  return `${category}:${original.trim()}`;
}
