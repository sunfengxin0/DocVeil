import { describe, expect, it } from 'vitest';
import {
  buildDefaultEnabledRules,
  parseSpreadsheetBuffer,
  resolveConflicts,
  runRuleEngine,
  type RawDetection,
} from '@docveil/core/engine';
import {
  filterChineseNerDetections,
  isStandaloneCnAdminRegion,
  mapChineseNerLabel,
  packZh,
  zhEditionConfig,
  zhMessages,
} from '../index';

describe('Chinese RulePack (@docveil/pack-zh) & 隐墨 Edition seam', () => {
  it('enforces 隐墨 / yinmo brand and storage isolation with zero DocVeil leaks', () => {
    expect(zhEditionConfig.editionId).toBe('yinmo');
    expect(zhEditionConfig.brandName).toBe('隐墨');
    expect(zhEditionConfig.storagePrefix).toBe('yinmo');
    expect(zhEditionConfig.defaultLocale).toBe('zh');
    expect(zhEditionConfig.locales).toBeUndefined();
    expect(packZh.allowFullwidthBrackets).toBe(true);

    const allMessageJson = JSON.stringify(zhMessages).toLowerCase();
    expect(allMessageJson).not.toContain('docveil');
  });

  it('detects China rules and English company suffixes while excluding US/EU rules', () => {
    const enabledRules = {
      ...buildDefaultEnabledRules(packZh),
      cn_landline: true,
      cn_postcode: true,
      cn_ethnicity: true,
      custom: true,
    };

    const text = [
      '身份证：11010519491231002X，手机：13800138000，统一社会信用代码：91350100M000100Y43',
      '微信：alice_wx01，QQ：520085583，车牌：京A·88888，座机：010-65529988，邮编：100080，民族：汉族',
      '签约方：Acme Global LLC，美国社保：123-45-6789，IBAN：DE89 3704 0044 0532 0130 00，税号：12-3456789',
    ].join('\n');

    const raw = runRuleEngine(text, { enabledRules, whitelist: [], customTerms: [] }, packZh);
    const resolved = resolveConflicts(raw, new Set());
    const cats = new Set(resolved.map((r) => r.category));

    expect(cats.has('cn_id_card')).toBe(true);
    expect(cats.has('cn_mobile')).toBe(true);
    expect(cats.has('cn_uscc')).toBe(true);
    expect(cats.has('wechat')).toBe(true);
    expect(cats.has('qq')).toBe(true);
    expect(cats.has('cn_plate')).toBe(true);
    expect(cats.has('cn_landline')).toBe(true);
    expect(cats.has('cn_postcode')).toBe(true);
    expect(cats.has('cn_ethnicity')).toBe(true);
    expect(resolved.some((r) => r.category === 'organization' && r.original === 'Acme Global LLC')).toBe(true);

    expect(cats.has('us_ssn')).toBe(false);
    expect(cats.has('iban')).toBe(false);
    expect(cats.has('tax_id')).toBe(false);
    expect(cats.has('intl_phone')).toBe(false);
  });

  it('infers Chinese spreadsheet column policies and falls back empty headers to 列N', async () => {
    const csv = new TextEncoder().encode('姓名,手机号,,年薪\r\n张三,13800138000,备注,120000\r\n');
    const parsed = await parseSpreadsheetBuffer(csv.buffer, 'staff.csv', packZh);
    const cols = parsed.sheets[0].columns;

    expect(cols[0]).toMatchObject({ semanticHeader: '姓名', policy: 'redact_column', category: 'person' });
    expect(cols[1]).toMatchObject({ semanticHeader: '手机号', policy: 'redact_column', category: 'cn_mobile' });
    expect(cols[2]).toMatchObject({ semanticHeader: '列3' });
    expect(cols[3]).toMatchObject({
      semanticHeader: '年薪',
      policy: 'redact_column',
      category: 'amount',
      transformKind: 'affine_number',
    });
  });

  it('maps CLUENER2020 labels cleanly and filters standalone Chinese province/city names', () => {
    expect(mapChineseNerLabel('B-name')).toBe('person');
    expect(mapChineseNerLabel('I-company')).toBe('organization');
    expect(mapChineseNerLabel('government')).toBe('organization');
    expect(mapChineseNerLabel('address')).toBe('address');
    expect(mapChineseNerLabel('book')).toBeNull();
    expect(mapChineseNerLabel('position')).toBeNull();
    expect(mapChineseNerLabel('S-scene')).toBeNull();
    expect(mapChineseNerLabel('[PAD]')).toBeNull();

    expect(isStandaloneCnAdminRegion('北京')).toBe(true);
    expect(isStandaloneCnAdminRegion('北京市')).toBe(true);
    expect(isStandaloneCnAdminRegion('广东省')).toBe(true);
    expect(isStandaloneCnAdminRegion('北京市海淀区中关村南大街27号')).toBe(false);

    const rawHits: RawDetection[] = [
      { original: '北京', category: 'address', start: 0, end: 2, source: 'ner' },
      { original: '北京市海淀区中关村南大街27号', category: 'address', start: 3, end: 18, source: 'ner' },
      { original: '张三', category: 'person', start: 20, end: 22, source: 'ner' },
    ];
    const filtered = filterChineseNerDetections(rawHits);
    expect(filtered.map((d) => d.original)).toEqual(['北京市海淀区中关村南大街27号', '张三']);
  });
});
