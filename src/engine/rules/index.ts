import type { DetectionSource, EntityCategory } from '@/types';
import { AhoCorasick } from './ahoCorasick';
import { CN_ETHNICITIES, REGEX_RULES } from './patterns';

export interface RawDetection {
  start: number;
  end: number;
  original: string;
  category: EntityCategory;
  source: DetectionSource;
  /** Monotonic creation index for manual marks so newer manual re-selections override older overlapping ones. */
  manualOrder?: number;
}

export interface RuleEngineOptions {
  enabledRules: Record<EntityCategory, boolean>;
  whitelist: string[];
  customTerms: string[];
}

const ETHNICITY_AC = new AhoCorasick(CN_ETHNICITIES);

export function normalizeEntityKey(original: string, category: EntityCategory): string {
  switch (category) {
    case 'email':
    case 'network':
    case 'wechat':
    case 'iban':
      return `${category}:${original.trim().toLowerCase()}`;
    case 'cn_mobile':
    case 'intl_phone':
    case 'cn_landline':
    case 'bank_card':
    case 'cn_id_card':
    case 'us_ssn':
      return `${category}:${original.replace(/[\s.-]/g, '').toUpperCase()}`;
    default:
      return `${category}:${original.trim()}`;
  }
}

/**
 * Synchronous rule + Aho-Corasick dictionary detection layer (< 10ms).
 * Covers Universal, Mainland China, and International/US/EU rule groups.
 */
export function runRuleEngine(text: string, options: RuleEngineOptions): RawDetection[] {
  if (!text) return [];
  const results: RawDetection[] = [];

  for (const spec of REGEX_RULES) {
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

  // 56 Chinese ethnic groups (Aho-Corasick)
  if (options.enabledRules.cn_ethnicity) {
    for (const hit of ETHNICITY_AC.search(text)) {
      results.push({
        start: hit.start,
        end: hit.end,
        original: hit.term,
        category: 'cn_ethnicity',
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
