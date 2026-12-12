import { describe, expect, it } from 'vitest';
import {
  parseSpreadsheetBuffer,
  resolveConflicts,
  runRuleEngine,
  type CategoryId,
  type RawDetection,
  type RulePack,
} from '@docveil/core/engine';
import {
  filterChineseNerDetections,
  mapChineseNerLabel,
  packZh,
} from '@docveil/pack-zh';
import {
  filterEnglishNerDetections,
  mapEnglishNerLabel,
  packEn,
} from '@docveil/pack-en';

export type PackTarget = 'zh' | 'en' | 'both';

export interface PositiveRuleCase {
  name: string;
  source: string;
  text: string;
  expected: string[];
  pack?: PackTarget;
  isolated?: boolean;
  forbidden?: string[];
  expectedSource?: 'strong_rule' | 'rule';
}

export interface NegativeRuleCase {
  name: string;
  source: string;
  text: string;
  pack?: PackTarget;
  reason: string;
}

export interface NerMappingCheck {
  acceptedLabels: string[];
  ignoredLabels?: string[];
  keptDetections: string[];
  filteredOutDetections: string[];
}

export interface HeaderInferenceCheck {
  pack: 'zh' | 'en';
  headers: string[];
}

export interface RuleTestSuite {
  categoryId: string;
  pack: PackTarget;
  title: string;
  detectionMode: 'deterministic' | 'ner_only';
  positives: PositiveRuleCase[];
  negatives: NegativeRuleCase[];
  nerChecks?: {
    zh?: NerMappingCheck;
    en?: NerMappingCheck;
  };
  headerChecks?: HeaderInferenceCheck[];
}

function resolvePackIds(target: PackTarget): Array<'zh' | 'en'> {
  if (target === 'both') return ['zh', 'en'];
  return [target];
}

function getPack(id: 'zh' | 'en'): RulePack {
  return id === 'zh' ? packZh : packEn;
}

export function buildAllEnabledRules(pack: RulePack): Record<string, boolean> {
  const map: Record<string, boolean> = { custom: true };
  for (const cat of pack.categories) {
    map[cat.id] = true;
  }
  return map;
}

export function registerRuleSuites(suites: RuleTestSuite[]): void {
  for (const suite of suites) {
    describe(`[${suite.categoryId}] ${suite.title}`, () => {
      const targetPacks = resolvePackIds(suite.pack);

      for (const packId of targetPacks) {
        const pack = getPack(packId);

        const posCases = suite.positives.filter((c) =>
          resolvePackIds(c.pack ?? suite.pack).includes(packId),
        );
        const negCases = suite.negatives.filter((c) =>
          resolvePackIds(c.pack ?? suite.pack).includes(packId),
        );

        describe(`pack-${packId}`, () => {
          for (const tc of posCases) {
            it(`positive (${tc.source}): ${tc.name}`, () => {
              const enabledRules = tc.isolated
                ? { [suite.categoryId]: true }
                : buildAllEnabledRules(pack);

              const raw = runRuleEngine(
                tc.text,
                { enabledRules, whitelist: [], customTerms: [] },
                pack,
              );

              if (suite.detectionMode === 'ner_only') {
                const deterministicOwn = raw.filter((d) => d.category === suite.categoryId);
                expect(deterministicOwn).toEqual([]);

                const nerRaw: RawDetection[] = [];
                let searchFrom = 0;
                for (const entity of tc.expected) {
                  const idx = tc.text.indexOf(entity, searchFrom);
                  expect(idx).toBeGreaterThanOrEqual(0);
                  nerRaw.push({
                    start: idx,
                    end: idx + entity.length,
                    original: entity,
                    category: suite.categoryId as CategoryId,
                    source: 'ner',
                  });
                  searchFrom = idx + entity.length;
                }

                const merged = resolveConflicts([...raw, ...nerRaw], new Set());
                for (const d of merged) {
                  expect(tc.text.slice(d.start, d.end)).toBe(d.original);
                }
                const ownHits = merged.filter((d) => d.category === suite.categoryId);
                expect(ownHits.map((h) => h.original)).toEqual(tc.expected);
                return;
              }

              const resolved = resolveConflicts(raw, new Set());
              for (const d of resolved) {
                expect(tc.text.slice(d.start, d.end)).toBe(d.original);
              }

              const hits = resolved.filter((d) => d.category === suite.categoryId);
              expect(hits.map((h) => h.original)).toEqual(tc.expected);

              if (tc.expectedSource) {
                for (const hit of hits) {
                  expect(hit.source).toBe(tc.expectedSource);
                }
              }

              if (tc.forbidden && tc.forbidden.length > 0) {
                const matchedOriginals = hits.map((h) => h.original);
                for (const bad of tc.forbidden) {
                  expect(matchedOriginals).not.toContain(bad);
                }
              }
            });
          }

          for (const tc of negCases) {
            it(`negative (${tc.source}): ${tc.name}`, () => {
              const raw = runRuleEngine(
                tc.text,
                {
                  enabledRules: { [suite.categoryId]: true },
                  whitelist: [],
                  customTerms: [],
                },
                pack,
              );
              const hits = raw.filter((d) => d.category === suite.categoryId);
              expect(hits, tc.reason).toEqual([]);
            });
          }
        });
      }

      if (suite.nerChecks?.zh) {
        const nerCheck = suite.nerChecks.zh;
        it('nerChecks (zh): maps labels and filters detections', () => {
          for (const label of nerCheck.acceptedLabels) {
            expect(mapChineseNerLabel(label)).toBe(suite.categoryId);
          }
          for (const label of nerCheck.ignoredLabels ?? []) {
            expect(mapChineseNerLabel(label)).toBeNull();
          }
          const rawHits: RawDetection[] = [
            ...nerCheck.keptDetections.map((val, i) => ({
              original: val,
              category: suite.categoryId as CategoryId,
              start: i * 10,
              end: i * 10 + val.length,
              source: 'ner' as const,
            })),
            ...nerCheck.filteredOutDetections.map((val, i) => ({
              original: val,
              category: suite.categoryId as CategoryId,
              start: 500 + i * 10,
              end: 500 + i * 10 + val.length,
              source: 'ner' as const,
            })),
          ];
          const filtered = filterChineseNerDetections(rawHits);
          expect(filtered.map((d) => d.original)).toEqual(nerCheck.keptDetections);
        });
      }

      if (suite.nerChecks?.en) {
        const nerCheck = suite.nerChecks.en;
        it('nerChecks (en): maps labels and filters detections', () => {
          for (const label of nerCheck.acceptedLabels) {
            expect(mapEnglishNerLabel(label)).toBe(suite.categoryId);
          }
          for (const label of nerCheck.ignoredLabels ?? []) {
            expect(mapEnglishNerLabel(label)).toBeNull();
          }
          const rawHits: RawDetection[] = [
            ...nerCheck.keptDetections.map((val, i) => ({
              original: val,
              category: suite.categoryId as CategoryId,
              start: i * 10,
              end: i * 10 + val.length,
              source: 'ner' as const,
            })),
            ...nerCheck.filteredOutDetections.map((val, i) => ({
              original: val,
              category: suite.categoryId as CategoryId,
              start: 500 + i * 10,
              end: 500 + i * 10 + val.length,
              source: 'ner' as const,
            })),
          ];
          const filtered = filterEnglishNerDetections(rawHits);
          expect(filtered.map((d) => d.original)).toEqual(nerCheck.keptDetections);
        });
      }

      for (const hc of suite.headerChecks ?? []) {
        it(`headerChecks (${hc.pack}): infers ${suite.categoryId} for [${hc.headers.join(', ')}]`, async () => {
          const pack = getPack(hc.pack);
          const headerRow = hc.headers.join(',');
          const sampleRow = hc.headers.map(() => 'sample').join(',');
          const csv = new TextEncoder().encode(`${headerRow}\r\n${sampleRow}\r\n`);
          const parsed = await parseSpreadsheetBuffer(csv.buffer, `check_${hc.pack}.csv`, pack);
          const cols = parsed.sheets[0].columns;
          expect(cols).toHaveLength(hc.headers.length);
          for (const col of cols) {
            expect(col.policy).toBe('redact_column');
            expect(col.category).toBe(suite.categoryId);
          }
        });
      }
    });
  }
}
