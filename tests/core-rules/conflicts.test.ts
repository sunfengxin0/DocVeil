import { describe, expect, it } from 'vitest';
import { resolveConflicts, runRuleEngine, type RawDetection } from '@docveil/core/engine';
import { packEn } from '@docveil/pack-en';
import { packZh } from '@docveil/pack-zh';
import { buildAllEnabledRules } from './schema';

function assertExactOffsets(text: string, detections: RawDetection[]): void {
  for (let i = 0; i < detections.length; i += 1) {
    const d = detections[i];
    expect(text.slice(d.start, d.end)).toBe(d.original);
    if (i > 0) {
      expect(d.start).toBeGreaterThanOrEqual(detections[i - 1].end);
    }
  }
}

describe('Realistic Multi-Entity Document End-to-End Conflict & Priority Tests', () => {
  it('processes Chinese public procurement tender & award announcement cleanly', () => {
    const text = [
      'XXX业务系统升级改造项目中标公告',
      '一、项目编号：ZC-2026-GK089',
      '二、中标金额：￥1,750,000.00 元，代理服务费：21,250.00 元（参照发改价格〔2011〕534号）。',
      '三、中标人地址：北京市海淀区学院南路18号，邮编：100086，统一社会信用代码：91350100M000100Y43。',
      '四、联系固话：010-88886666，项目手机：13800138000，电子邮箱：bid@vendor-example.cn，官网：https://bid.vendor-example.cn/notice。',
      '五、开户行联行号：102100000021，开户许可证核准号：J1000001234567，数电票号：26440120260000000123。',
    ].join('\n');

    const raw = runRuleEngine(
      text,
      { enabledRules: buildAllEnabledRules(packZh), whitelist: [], customTerms: [] },
      packZh,
    );
    const resolved = resolveConflicts(raw, new Set());
    assertExactOffsets(text, resolved);

    const pairs = resolved.map((r) => `${r.category}:${r.original}`);
    expect(pairs).toContain('cn_contract_no:ZC-2026-GK089');
    expect(pairs).toContain('amount:￥1,750,000.00');
    expect(pairs).toContain('amount:21,250.00 元');
    expect(pairs).toContain('cn_doc_no:发改价格〔2011〕534号');
    expect(pairs).toContain('address:北京市海淀区学院南路18号');
    expect(pairs).toContain('cn_postcode:100086');
    expect(pairs).toContain('cn_uscc:91350100M000100Y43');
    expect(pairs).toContain('cn_landline:010-88886666');
    expect(pairs).toContain('cn_mobile:13800138000');
    expect(pairs).toContain('email:bid@vendor-example.cn');
    expect(pairs).toContain('network:https://bid.vendor-example.cn/notice');
    expect(pairs).toContain('cn_bank_license:102100000021');
    expect(pairs).toContain('cn_bank_license:J1000001234567');
    expect(pairs).toContain('cn_invoice:26440120260000000123');
  });

  it('processes Chinese IP & real-estate civil court judgment with strong_rule priority', () => {
    const text = [
      '民事判决书 案号：(2021)沪73知民初614号（关联执行案号：（2025）京0105民初1234号）',
      '原告代理人身份证号：11010519491231002X，出生日期：1990年5月12日，涉案专利号：ZL202310123456.6，软著：2025SR123456。',
      '保全标的房产：粤（2024）深圳市不动产权第0012345号，涉案车辆车架号：1HGCM82633A004352，车牌：粤B·88888。',
      '法院核查被执行人支付宝：2088123456789012，微信：laolai_test01，涉案钱包：bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4。',
    ].join('\n');

    const raw = runRuleEngine(
      text,
      { enabledRules: buildAllEnabledRules(packZh), whitelist: [], customTerms: [] },
      packZh,
    );
    const resolved = resolveConflicts(raw, new Set());
    assertExactOffsets(text, resolved);

    const pairs = resolved.map((r) => `${r.category}:${r.original}`);
    expect(pairs).toContain('cn_case_no:(2021)沪73知民初614号');
    expect(pairs).toContain('cn_case_no:（2025）京0105民初1234号');
    expect(pairs).toContain('cn_id_card:11010519491231002X');
    expect(pairs).toContain('dob:1990年5月12日');
    expect(pairs).toContain('cn_ip_no:ZL202310123456.6');
    expect(pairs).toContain('cn_ip_no:2025SR123456');
    expect(pairs).toContain('cn_property_cert:粤（2024）深圳市不动产权第0012345号');
    expect(pairs).toContain('vin:1HGCM82633A004352');
    expect(pairs).toContain('cn_plate:粤B·88888');
    expect(pairs).toContain('cn_social_pay:2088123456789012');
    expect(pairs).toContain('wechat:laolai_test01');
    expect(pairs).toContain('crypto:bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4');

    // Ensure cn_case_no won against cn_doc_no and dob won against date
    expect(pairs).not.toContain('cn_doc_no:(2021)沪73知民初614号');
    expect(pairs).not.toContain('date:1990年5月12日');
  });

  it('processes English international wire transfer instructions (US + UK/EU) cleanly', () => {
    const text = [
      'OFFICIAL WIRE TRANSFER INSTRUCTIONS - Acme Global LLC & Barclays Bank PLC',
      'Beneficiary Address: 123 Financial Way, Suite 400, New York, NY, Postal Code: 10001, Tel: (212) 555-0100.',
      'US Bank SWIFT / BIC Code: BOFAUS3N, ABA Routing Number: 026009593, Account Number: 1234567890.',
      'UK IBAN: GB33BUKB20201555555555, Sort Code: 20-20-15, SWIFT: BUKBGB22XXX, Postcode: W1B 4HA.',
      'Settlement Amount: $250,000.00 USD on 2026-10-15; IRS EIN: 12-3456789.',
    ].join('\n');

    const raw = runRuleEngine(
      text,
      { enabledRules: buildAllEnabledRules(packEn), whitelist: [], customTerms: [] },
      packEn,
    );
    const resolved = resolveConflicts(raw, new Set());
    assertExactOffsets(text, resolved);

    const pairs = resolved.map((r) => `${r.category}:${r.original}`);
    expect(pairs).toContain('organization:Acme Global LLC');
    expect(pairs).toContain('organization:Barclays Bank PLC');
    expect(pairs).toContain('address:123 Financial Way, Suite 400');
    expect(pairs).toContain('postal_code:10001');
    expect(pairs).toContain('intl_phone:(212) 555-0100');
    expect(pairs).toContain('swift_bic:BOFAUS3N');
    expect(pairs).toContain('bank_routing:026009593');
    expect(pairs).toContain('bank_routing:1234567890');
    expect(pairs).toContain('iban:GB33BUKB20201555555555');
    expect(pairs).toContain('bank_routing:20-20-15');
    expect(pairs).toContain('swift_bic:BUKBGB22XXX');
    expect(pairs).toContain('postal_code:W1B 4HA');
    expect(pairs).toContain('amount:$250,000.00');
    expect(pairs).toContain('date:2026-10-15');
    expect(pairs).toContain('tax_id:12-3456789');
  });

  it('processes CMS HIPAA clinical discharge summary with dob > date priority', () => {
    const text = [
      'INPATIENT CLINICAL DISCHARGE SUMMARY',
      'Date of Birth: 11/14/1952 | Medical Record Number: MRN-88429103 | MBI: 1EG4-TE5-MK72',
      'Admission Date: 10/12/2026 | Discharge Date: 10/18/2026 | SSN: 123-45-6789',
      'Attending Physician NPI: 1234567893 | DEA: AB1234563',
      'FINAL DISCHARGE DIAGNOSES (ICD-10-CM): J44.1, J96.00, E78.5; ICD-10 diagnosis: I10.',
    ].join('\n');

    const raw = runRuleEngine(
      text,
      { enabledRules: buildAllEnabledRules(packEn), whitelist: [], customTerms: [] },
      packEn,
    );
    const resolved = resolveConflicts(raw, new Set());
    assertExactOffsets(text, resolved);

    const pairs = resolved.map((r) => `${r.category}:${r.original}`);
    expect(pairs).toContain('dob:11/14/1952');
    expect(pairs).not.toContain('date:11/14/1952');
    expect(pairs).toContain('date:10/12/2026');
    expect(pairs).toContain('date:10/18/2026');
    expect(pairs).toContain('medical_id:MRN-88429103');
    expect(pairs).toContain('medical_id:1EG4-TE5-MK72');
    expect(pairs).toContain('us_ssn:123-45-6789');
    expect(pairs).toContain('medical_id:1234567893');
    expect(pairs).toContain('medical_id:AB1234563');
    expect(pairs).toContain('icd10_code:J44.1');
    expect(pairs).toContain('icd10_code:J96.00');
    expect(pairs).toContain('icd10_code:E78.5');
    expect(pairs).toContain('icd10_code:I10');
  });

  it('processes DevOps incident log without false positives on version numbers or timestamps', () => {
    const text = [
      '[2026-10-18 14:35:20] Alert on host 192.0.2.10 (IPv6 2001:db8::1, MAC 00-00-5E-00-53-01)',
      'Agent version v1.2.3.4 failed connecting to postgres://admin:pass1234@db.internal:5432/prod',
      'Callback https://hooks.example.com/alert leaked AWS key AKIAIOSFODNN7EXAMPLE and GitHub ghp_1234567890abcdefghijklmnopqrstuvwxyz',
    ].join('\n');

    const raw = runRuleEngine(
      text,
      { enabledRules: buildAllEnabledRules(packEn), whitelist: [], customTerms: [] },
      packEn,
    );
    const resolved = resolveConflicts(raw, new Set());
    assertExactOffsets(text, resolved);

    const pairs = resolved.map((r) => `${r.category}:${r.original}`);
    expect(pairs).toContain('date:2026-10-18');
    expect(pairs).toContain('network:192.0.2.10');
    expect(pairs).toContain('network:2001:db8::1');
    expect(pairs).toContain('network:00-00-5E-00-53-01');
    expect(pairs).toContain('secret:postgres://admin:pass1234@db.internal:5432/prod');
    expect(pairs).toContain('network:https://hooks.example.com/alert');
    expect(pairs).toContain('secret:AKIAIOSFODNN7EXAMPLE');
    expect(pairs).toContain('secret:ghp_1234567890abcdefghijklmnopqrstuvwxyz');

    expect(pairs).not.toContain('network:14:35:20');
    expect(pairs).not.toContain('network:1.2.3.4');
  });
});
