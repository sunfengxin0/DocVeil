import { describe, expect, it } from 'vitest';
import { packEn } from '@docveil/pack-en';
import { packZh } from '@docveil/pack-zh';
import { EN_SPECIFIC_RULE_SUITES } from './fixtures/en';
import { UNIVERSAL_RULE_SUITES } from './fixtures/universal';
import { ZH_SPECIFIC_RULE_SUITES } from './fixtures/zh';
import type { RuleTestSuite } from './schema';

describe('Core Rule Suite Coverage Guard (packZh 37/37 & packEn 29/29)', () => {
  const zhSuites: RuleTestSuite[] = [...UNIVERSAL_RULE_SUITES, ...ZH_SPECIFIC_RULE_SUITES];
  const enSuites: RuleTestSuite[] = [...UNIVERSAL_RULE_SUITES, ...EN_SPECIFIC_RULE_SUITES];

  it('covers 100% of packZh categories (37/37) with zero gaps or orphan suites', () => {
    const packIds = packZh.categories.map((c) => c.id).sort();
    const suiteIds = zhSuites.map((s) => s.categoryId).sort();

    expect(packIds).toHaveLength(37);
    expect(suiteIds).toEqual(packIds);
    expect(new Set(suiteIds).size).toBe(37);
  });

  it('covers 100% of packEn categories (29/29) with zero gaps or orphan suites', () => {
    const packIds = packEn.categories.map((c) => c.id).sort();
    const suiteIds = enSuites.map((s) => s.categoryId).sort();

    expect(packIds).toHaveLength(29);
    expect(suiteIds).toEqual(packIds);
    expect(new Set(suiteIds).size).toBe(29);
  });

  it('ensures every rule suite has >= 4 positives, >= 3 negatives, and explicit provenance', () => {
    const allSuites = [...UNIVERSAL_RULE_SUITES, ...ZH_SPECIFIC_RULE_SUITES, ...EN_SPECIFIC_RULE_SUITES];
    for (const suite of allSuites) {
      expect(suite.positives.length, `${suite.categoryId} positives`).toBeGreaterThanOrEqual(4);
      expect(suite.negatives.length, `${suite.categoryId} negatives`).toBeGreaterThanOrEqual(3);
      for (const pos of suite.positives) {
        expect(pos.source.trim().length, `${suite.categoryId} -> ${pos.name} source`).toBeGreaterThan(0);
        expect(pos.text.trim().length, `${suite.categoryId} -> ${pos.name} text`).toBeGreaterThan(0);
        expect(pos.expected.length, `${suite.categoryId} -> ${pos.name} expected`).toBeGreaterThan(0);
      }
      for (const neg of suite.negatives) {
        expect(neg.source.trim().length, `${suite.categoryId} -> ${neg.name} source`).toBeGreaterThan(0);
        expect(neg.reason.trim().length, `${suite.categoryId} -> ${neg.name} reason`).toBeGreaterThan(0);
      }
    }
  });
});
