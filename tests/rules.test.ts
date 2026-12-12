import { describe, expect, it } from 'vitest';
import {
  AhoCorasick,
  areSpansEqual,
  buildDefaultEnabledRules,
  projectSpansAcrossEdit,
  resolveConflicts,
  runRuleEngine,
  scanRestoreTokens,
  type MappingEntry,
  type RedactionSpan,
  type RulePack,
} from '@docveil/core/engine';
import { packEn } from '@docveil/pack-en';
import { packZh } from '@docveil/pack-zh';

const enableAllInPack = (pack: RulePack): Record<string, boolean> => {
  const map: Record<string, boolean> = { ...buildDefaultEnabledRules(pack), custom: true };
  for (const cat of pack.categories) {
    map[cat.id] = true;
  }
  return map;
};

describe('Aho-Corasick multi-pattern matcher', () => {
  it('finds overlapping and multiple terms in one pass', () => {
    const ac = new AhoCorasick(['星辰计划', '汉族', '维吾尔族']);
    const hits = ac.search('本项目代号星辰计划，成员包含汉族与维吾尔族代表。');
    expect(hits.map((h) => h.term)).toEqual(['星辰计划', '汉族', '维吾尔族']);
  });
});

describe('Split regional rule packs (packZh vs packEn)', () => {
  it('detects China Mainland, Universal, and Secret entities in packZh while excluding US/EU rules', () => {
    const text = [
      '手机：138-0013-8000，微信：alice_wx01，QQ：520085583，车牌：京A·88888',
      '邮箱：alice@example.com，金额：¥12,500元，IP：192.168.1.10，版本 v1.2.3.4',
      'US Phone: +1 (415) 555-0199, SSN: 123-45-6789, IBAN: DE89 3704 0044 0532 0130 00',
      'Key: sk-proj-1234567890abcdefghijklmnop',
    ].join('\n');

    const raw = runRuleEngine(
      text,
      {
        enabledRules: enableAllInPack(packZh),
        whitelist: [],
        customTerms: [],
      },
      packZh,
    );
    const resolved = resolveConflicts(raw, new Set());
    const categories = new Set(resolved.map((r) => r.category));

    expect(categories.has('cn_mobile')).toBe(true);
    expect(categories.has('wechat')).toBe(true);
    expect(categories.has('qq')).toBe(true);
    expect(categories.has('cn_plate')).toBe(true);
    expect(categories.has('email')).toBe(true);
    expect(categories.has('amount')).toBe(true);
    expect(categories.has('network')).toBe(true);
    expect(categories.has('secret')).toBe(true);

    // US/EU rules are intentionally decoupled out of packZh
    expect(categories.has('us_ssn')).toBe(false);
    expect(categories.has('iban')).toBe(false);
    expect(categories.has('intl_phone')).toBe(false);

    // Must not misidentify version string v1.2.3.4 as IPv4
    expect(resolved.some((r) => r.original === '1.2.3.4')).toBe(false);
  });

  it('detects US/EU, International, Street Address, and Secret entities in packEn while excluding China rules', () => {
    const text = [
      'Email: alice@example.com, Amount: $12,500, IP: 192.168.1.10, version v1.2.3.4',
      'US Phone: +1 (415) 555-0199, SSN: 123-45-6789, IBAN: DE89 3704 0044 0532 0130 00',
      'Address: 742 Evergreen Terrace, Key: sk-proj-1234567890abcdefghijklmnop',
      'WeChat: alice_wx01, Plate: 京A·88888, Ethnicity: 汉族',
    ].join('\n');

    const raw = runRuleEngine(
      text,
      {
        enabledRules: enableAllInPack(packEn),
        whitelist: [],
        customTerms: [],
      },
      packEn,
    );
    const resolved = resolveConflicts(raw, new Set());
    const categories = new Set(resolved.map((r) => r.category));

    expect(categories.has('email')).toBe(true);
    expect(categories.has('amount')).toBe(true);
    expect(categories.has('network')).toBe(true);
    expect(categories.has('intl_phone')).toBe(true);
    expect(categories.has('us_ssn')).toBe(true);
    expect(categories.has('iban')).toBe(true);
    expect(categories.has('address')).toBe(true);
    expect(categories.has('secret')).toBe(true);

    // China rules are intentionally excluded from packEn
    expect(categories.has('cn_mobile')).toBe(false);
    expect(categories.has('wechat')).toBe(false);
    expect(categories.has('cn_plate')).toBe(false);
    expect(categories.has('cn_ethnicity')).toBe(false);
    expect(resolved.some((r) => r.original === '1.2.3.4')).toBe(false);
  });

  it('delegates Chinese prose organization detection to NER while matching explicit English org suffixes', () => {
    const text =
      '第四条 任意一方有权每季度发起一次合规抽检，抽检结果应抄送上海华润置地有限公司合规部李梅。Acme Global LLC 参与核验。';
    const rawZh = runRuleEngine(
      text,
      {
        enabledRules: enableAllInPack(packZh),
        whitelist: [],
        customTerms: [],
      },
      packZh,
    );
    const orgs = resolveConflicts(rawZh, new Set()).filter((r) => r.category === 'organization');
    expect(orgs.map((o) => o.original)).toEqual(['Acme Global LLC']);
  });

  it('handles captureGroup indices cleanly when value overlaps prefix label, and resolves priorities across universal P0/P1 rules', () => {
    const text = [
      'CVV2: 222, Exp: 08/29, VIN: 1HGCM82633A004352, SWIFT: ICBCCNBJ',
      'Server IPv6: 2001:db8::1, MAC: 00:1A:2B:3C:4D:5E, Time: 14:35:20',
      'DB: postgres://admin:pass123@db.internal:5432/prod, Anthropic: sk-ant-api03-abcdef1234567890abcdef',
      'DOB: 1990-05-12, Meeting: 2026-04-15, BTC: bc1qr23clxd5mzfsh79vn6pg0kaytjeq8w4ueyq49w',
    ].join('\n');

    const raw = runRuleEngine(
      text,
      {
        enabledRules: enableAllInPack(packEn),
        whitelist: [],
        customTerms: [],
      },
      packEn,
    );
    const resolved = resolveConflicts(raw, new Set());
    const pairs = resolved.map((r) => `${r.category}:${r.original}`);

    expect(pairs).toContain('card_security:222');
    expect(pairs).toContain('card_security:08/29');
    expect(pairs).toContain('vin:1HGCM82633A004352');
    expect(pairs).toContain('swift_bic:ICBCCNBJ');
    expect(pairs).toContain('network:2001:db8::1');
    expect(pairs).toContain('network:00:1A:2B:3C:4D:5E');
    expect(pairs).not.toContain('network:14:35:20');
    expect(pairs).toContain('secret:postgres://admin:pass123@db.internal:5432/prod');
    expect(pairs).toContain('secret:sk-ant-api03-abcdef1234567890abcdef');
    expect(pairs).toContain('dob:1990-05-12');
    expect(pairs).toContain('date:2026-04-15');
    expect(pairs).toContain('crypto:bc1qr23clxd5mzfsh79vn6pg0kaytjeq8w4ueyq49w');
  });

  it('enforces unique placeholderPrefixes within both packZh and packEn', () => {
    for (const pack of [packZh, packEn]) {
      const prefixes = pack.categories.map((c) => c.placeholderPrefix);
      prefixes.push(pack.customPlaceholderPrefix);
      expect(new Set(prefixes).size).toBe(prefixes.length);
    }
  });
});

describe('Edition-scoped restore scanner', () => {
  it('matches vault tags, fullwidth variants in ZH, and scopes unmatched prefix warnings per RulePack', () => {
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
    const aiReply = '参考[1]与[Note]，建议由【人名1】联系[人名9]或[PERSON_9]确认。';

    const zhMatches = scanRestoreTokens(aiReply, vault, { fullwidthCompat: true, rulePack: packZh });
    expect(zhMatches.map((m) => m.rawToken)).toEqual(['【人名1】', '[人名9]']);
    expect(zhMatches[0]).toMatchObject({ rawToken: '【人名1】', matched: true, original: '张三' });
    expect(zhMatches[1]).toMatchObject({ rawToken: '[人名9]', matched: false, original: null });

    const enMatches = scanRestoreTokens(aiReply, vault, { fullwidthCompat: true, rulePack: packEn });
    expect(enMatches.map((m) => m.rawToken)).toEqual(['【人名1】', '[PERSON_9]']);
    expect(enMatches[1]).toMatchObject({ rawToken: '[PERSON_9]', matched: false, original: null });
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
