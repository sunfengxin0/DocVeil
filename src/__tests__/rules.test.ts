import { describe, expect, it } from 'vitest';
import { AhoCorasick } from '@/engine/rules/ahoCorasick';
import { runRuleEngine } from '@/engine/rules';
import { areSpansEqual, projectSpansAcrossEdit, resolveConflicts } from '@/engine/merger';
import { scanRestoreTokens } from '@/engine/restore';
import { RULE_DEFINITIONS } from '@/i18n/messages';
import type { EntityCategory, MappingEntry, RedactionSpan } from '@/types';

const allEnabled = (): Record<EntityCategory, boolean> => {
  const map = { custom: true } as Record<EntityCategory, boolean>;
  for (const r of RULE_DEFINITIONS) map[r.key] = true;
  return map;
};

describe('Aho-Corasick multi-pattern matcher', () => {
  it('finds overlapping and multiple terms in one pass', () => {
    const ac = new AhoCorasick(['星辰计划', '汉族', '维吾尔族']);
    const hits = ac.search('本项目代号星辰计划，成员包含汉族与维吾尔族代表。');
    expect(hits.map((h) => h.term)).toEqual(['星辰计划', '汉族', '维吾尔族']);
  });
});

describe('4-group bilingual rule engine', () => {
  it('detects China Mainland, International, and Secret entities accurately', () => {
    const text = [
      '手机：138-0013-8000，微信：alice_wx01，QQ：520085583，车牌：京A·88888',
      '邮箱：alice@example.com，金额：¥12,500元，IP：192.168.1.10，版本 v1.2.3.4',
      'US Phone: +1 (415) 555-0199, SSN: 123-45-6789, IBAN: DE89 3704 0044 0532 0130 00',
      'Key: sk-proj-1234567890abcdefghijklmnop',
    ].join('\n');

    const raw = runRuleEngine(text, {
      enabledRules: allEnabled(),
      whitelist: [],
      customTerms: [],
    });
    const resolved = resolveConflicts(raw, new Set());
    const categories = new Set(resolved.map((r) => r.category));

    expect(categories.has('cn_mobile')).toBe(true);
    expect(categories.has('wechat')).toBe(true);
    expect(categories.has('qq')).toBe(true);
    expect(categories.has('cn_plate')).toBe(true);
    expect(categories.has('email')).toBe(true);
    expect(categories.has('amount')).toBe(true);
    expect(categories.has('network')).toBe(true);
    expect(categories.has('intl_phone')).toBe(true);
    expect(categories.has('us_ssn')).toBe(true);
    expect(categories.has('iban')).toBe(true);
    expect(categories.has('secret')).toBe(true);

    // Must not misidentify version string v1.2.3.4 as IPv4
    expect(resolved.some((r) => r.original === '1.2.3.4')).toBe(false);
  });

  it('detects Chinese and English organizations with leading-particle trimming', () => {
    const text = '我是作业帮公司的员工，华润置地有限公司与 Acme Global LLC 合作，本公司不参与。';
    const raw = runRuleEngine(text, {
      enabledRules: allEnabled(),
      whitelist: [],
      customTerms: [],
    });
    const orgs = resolveConflicts(raw, new Set())
      .filter((r) => r.category === 'organization')
      .map((r) => r.original);

    expect(orgs).toEqual(['作业帮公司', '华润置地有限公司', 'Acme Global LLC']);
  });
});

describe('Bilingual restore scanner', () => {
  it('matches vault tags, fullwidth variants, and ignores normal brackets', () => {
    const vault: MappingEntry[] = [
      {
        id: '1',
        original: '张三',
        normalizedKey: 'person:张三',
        placeholder: '[人名1]',
        category: 'person',
        createdAt: 1,
      },
    ];
    const aiReply = '参考[1]与[Note]，建议由【人名1】联系[PERSON_9]确认。';
    const matches = scanRestoreTokens(aiReply, vault, true);

    expect(matches).toHaveLength(2);
    expect(matches[0]).toMatchObject({ rawToken: '【人名1】', matched: true, original: '张三' });
    expect(matches[1]).toMatchObject({ rawToken: '[PERSON_9]', matched: false, original: null });
  });
});

describe('Span edit projection and equality', () => {
  const sampleItems = [
    { start: 3, end: 5, original: '张三' },
    { start: 9, end: 11, original: '李四' },
  ];

  it('keeps untouched spans when appending or prepending text', () => {
    const prev = '联系人张三，审批人李四';
    expect(projectSpansAcrossEdit(sampleItems, prev, `${prev}。`)).toEqual(sampleItems);

    const prepended = `您好，${prev}`;
    expect(projectSpansAcrossEdit(sampleItems, prev, prepended)).toEqual([
      { start: 6, end: 8, original: '张三' },
      { start: 12, end: 14, original: '李四' },
    ]);
  });

  it('shifts downstream spans on insertion or deletion before them', () => {
    const prev = '联系人张三，审批人李四';
    const inserted = '联系人张三，部门审批人李四';
    expect(projectSpansAcrossEdit(sampleItems, prev, inserted)).toEqual([
      { start: 3, end: 5, original: '张三' },
      { start: 11, end: 13, original: '李四' },
    ]);

    const deleted = '联系人张三，李四';
    expect(projectSpansAcrossEdit(sampleItems, prev, deleted)).toEqual([
      { start: 3, end: 5, original: '张三' },
      { start: 6, end: 8, original: '李四' },
    ]);
  });

  it('drops edited entity and full replacements', () => {
    const prev = '联系人张三，审批人李四';
    const editedFirst = '联系人张小三，审批人李四';
    expect(projectSpansAcrossEdit(sampleItems, prev, editedFirst)).toEqual([
      { start: 10, end: 12, original: '李四' },
    ]);

    expect(projectSpansAcrossEdit(sampleItems, prev, '完全不同的内容')).toEqual([]);
  });

  it('compares RedactionSpan arrays structurally via areSpansEqual', () => {
    const mkSpan = (overrides: Partial<RedactionSpan> = {}): RedactionSpan => ({
      id: '3-5-0',
      start: 3,
      end: 5,
      original: '张三',
      normalizedKey: 'person:张三',
      category: 'person',
      source: 'ner',
      placeholder: '[人名1]',
      enabled: true,
      ...overrides,
    });

    const a = [mkSpan()];
    const b = [mkSpan()];
    expect(areSpansEqual(a, b)).toBe(true);
    expect(areSpansEqual(a, [mkSpan({ enabled: false })])).toBe(false);
    expect(areSpansEqual(a, [mkSpan({ start: 4 })])).toBe(false);
    expect(areSpansEqual(a, [])).toBe(false);
  });
});
