import { describe, expect, it } from 'vitest';
import {
  SlidingWindowNerRunner,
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

  it('detects all newly added P0 and P1 Chinese & universal rules with false-positive guards', () => {
    const enabledRules: Record<string, boolean> = { custom: true };
    for (const cat of packZh.categories) {
      enabledRules[cat.id] = true;
    }

    const text = [
      '香港身份证：A123456(3)，回乡证：H12345678，港澳通行证：C12345678，台胞证：12345678',
      '军官证：政字第1234567号，驾驶证档案编号：110012345678',
      '支付宝：2088123456789012，抖音号：yinmo_official',
      '司法案号：（2025）京0105民初1234号，公文发文字号：国发〔2025〕1号',
      '发票代码：011002300111，发票号码：25112000000012345678',
      '合同编号：HT-2026-0088，不动产权证：粤（2024）深圳市不动产权第0012345号',
      '组织机构代码：71092018-6，工商注册号：110108012345670',
      '银行联行号：102100000021，开户许可证核准号：J1000001234567',
      '社保卡号：110101199001011234，公积金账号：102938475612',
      '病历号：BL-2026-0912，专利号：ZL202310123456.6，软著：2025SR123456，国作登字-2025-A-00123456',
      '出生日期：1990年5月12日，会议时间：2026年04月15日，车架号：1HGCM82633A004352，SWIFT：ICBCCNBJ',
      '卡安全码 CVV2：222，有效期：08/29，钱包：bc1qr23clxd5mzfsh79vn6pg0kaytjeq8w4ueyq49w',
      '普通文本干扰：公司(2025)第1号文件，合同编号：待定，时间14:35:20',
    ].join('\n');

    const raw = runRuleEngine(text, { enabledRules, whitelist: [], customTerms: [] }, packZh);
    const resolved = resolveConflicts(raw, new Set());
    const pairs = resolved.map((r) => `${r.category}:${r.original}`);

    expect(pairs).toContain('cn_hk_tw_id:A123456(3)');
    expect(pairs).toContain('cn_hk_tw_id:H12345678');
    expect(pairs).toContain('cn_hk_tw_id:C12345678');
    expect(pairs).toContain('cn_hk_tw_id:12345678');
    expect(pairs).toContain('cn_special_id:政字第1234567号');
    expect(pairs).toContain('cn_special_id:110012345678');
    expect(pairs).toContain('cn_social_pay:2088123456789012');
    expect(pairs).toContain('cn_social_pay:yinmo_official');
    expect(pairs).toContain('cn_case_no:（2025）京0105民初1234号');
    expect(pairs).toContain('cn_doc_no:国发〔2025〕1号');
    expect(pairs).toContain('cn_invoice:011002300111');
    expect(pairs).toContain('cn_invoice:25112000000012345678');
    expect(pairs).toContain('cn_contract_no:HT-2026-0088');
    expect(pairs).toContain('cn_property_cert:粤（2024）深圳市不动产权第0012345号');
    expect(pairs).toContain('cn_biz_reg:71092018-6');
    expect(pairs).toContain('cn_biz_reg:110108012345670');
    expect(pairs).toContain('cn_bank_license:102100000021');
    expect(pairs).toContain('cn_bank_license:J1000001234567');
    expect(pairs).toContain('cn_social_fund:102938475612');
    expect(pairs).toContain('cn_medical_no:BL-2026-0912');
    expect(pairs).toContain('cn_ip_no:ZL202310123456.6');
    expect(pairs).toContain('cn_ip_no:2025SR123456');
    expect(pairs).toContain('cn_ip_no:国作登字-2025-A-00123456');
    expect(pairs).toContain('dob:1990年5月12日');
    expect(pairs).toContain('date:2026年04月15日');
    expect(pairs).toContain('vin:1HGCM82633A004352');
    expect(pairs).toContain('swift_bic:ICBCCNBJ');
    expect(pairs).toContain('card_security:222');
    expect(pairs).toContain('card_security:08/29');
    expect(pairs).toContain('crypto:bc1qr23clxd5mzfsh79vn6pg0kaytjeq8w4ueyq49w');

    // Negative / false-positive guards
    expect(pairs).not.toContain('cn_doc_no:公司(2025)第1号');
    expect(pairs).not.toContain('cn_contract_no:待定');
    expect(pairs).not.toContain('network:14:35:20');
  });

  it('infers Chinese spreadsheet column policies and falls back empty headers to 列N', async () => {
    const csv = new TextEncoder().encode(
      '姓名,手机号,,年薪,案号,出生日期,签订日期\r\n张三,13800138000,备注,120000,（2025）京0105民初1234号,1990-05-12,2026-01-01\r\n',
    );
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
    expect(cols[4]).toMatchObject({ semanticHeader: '案号', policy: 'redact_column', category: 'cn_case_no' });
    expect(cols[5]).toMatchObject({ semanticHeader: '出生日期', policy: 'redact_column', category: 'dob' });
    expect(cols[6]).toMatchObject({
      semanticHeader: '签订日期',
      policy: 'redact_column',
      category: 'custom',
      transformKind: 'date_shift',
    });
  });

  it('maps CLUENER2020 labels cleanly and filters standalone Chinese province/city names', () => {
    expect(mapChineseNerLabel('B-name')).toBe('person');
    expect(mapChineseNerLabel('I-company')).toBe('organization');
    expect(mapChineseNerLabel('government')).toBe('organization');
    expect(mapChineseNerLabel('address')).toBe('address');
    expect(mapChineseNerLabel('EMAIL')).toBe('email');
    expect(mapChineseNerLabel('PHONE_NUMBER')).toBe('cn_mobile');
    expect(mapChineseNerLabel('ID_CARD')).toBe('cn_id_card');
    expect(mapChineseNerLabel('PASSPORT')).toBe('passport');
    expect(mapChineseNerLabel('DATE_OF_BIRTH')).toBe('dob');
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
      { original: '无效邮箱', category: 'email', start: 23, end: 27, source: 'ner' },
      { original: '1990年5月', category: 'dob', start: 28, end: 35, source: 'ner' },
    ];
    const filtered = filterChineseNerDetections(rawHits);
    expect(filtered.map((d) => `${d.category}:${d.original}`)).toEqual([
      'address:北京市海淀区中关村南大街27号',
      'person:张三',
      'dob:1990年5月',
    ]);
  });

  it('preserves 张伟 in sampleText when emitted by NER and blocks mid-word ac/##me on Contact', async () => {
    const text = [
      packZh.defaults.sampleText,
      'Client: Acme Global LLC (Contact: Alice Johnson, alice.johnson@acmeglobal.com)',
    ].join('\n');
    const enabledRules = buildDefaultEnabledRules(packZh);
    const ruleHits = runRuleEngine(text, { enabledRules, whitelist: [], customTerms: [] }, packZh);

    const runner = new SlidingWindowNerRunner();
    const nerRaw = await runner.detectWithClassifier(
      text,
      enabledRules,
      async (slice) => {
        if (slice.includes('联系人：张伟')) {
          return [{ entity_group: 'name', score: 0.87, word: '张 伟' }];
        }
        if (slice.includes('Contact: Alice Johnson')) {
          return [
            { entity_group: 'company', score: 0.55, word: 'ac' },
            { entity_group: 'organization', score: 0.56, word: '##me' },
            { entity_group: 'name', score: 0.72, word: 'alice johnson' },
          ];
        }
        return [];
      },
      mapChineseNerLabel,
      (hits) => filterChineseNerDetections(hits),
    );

    const resolved = resolveConflicts([...ruleHits, ...nerRaw], new Set());
    expect(resolved.find((r) => r.original === '张伟')).toMatchObject({
      category: 'person',
      source: 'ner',
    });
    expect(resolved.find((r) => r.original === 'Alice Johnson')).toMatchObject({
      category: 'person',
      source: 'ner',
    });
    expect(resolved.some((r) => r.original === 'ac' || r.original === 'me')).toBe(false);
  });
});
