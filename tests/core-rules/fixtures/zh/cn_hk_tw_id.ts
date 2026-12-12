import type { RuleTestSuite } from '../../schema';

export const cnHkTwIdSuite: RuleTestSuite = {
  categoryId: 'cn_hk_tw_id',
  pack: 'zh',
  title: 'HK / Macao / Taiwan Travel & ID Permits (港澳台身份证件)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Hong Kong HKID with & without parentheses (Mod-11 verified)',
      source: '粤港澳大湾区跨境用工入职登记表',
      text: '香港员工身份核验：香港身份证：A123456(3)，另双字母 HKID：AB1234569。',
      expected: ['A123456(3)', 'AB1234569'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Mainland Travel Permit for HK/Macao Residents (回乡证 H/M + 8 or 10 digits)',
      source: '大湾区商事登记股东身份证明',
      text: '港籍股东回乡证：H12345678，澳籍董事港澳居民来往内地通行证：M8765432101。',
      expected: ['H12345678', 'M8765432101'],
      expectedSource: 'rule',
    },
    {
      name: 'Mainland Residents Exit-Entry Permit for HK/Macao (往来港澳通行证 C/W + 8 digits)',
      source: '因公赴港澳任务批件与出入境登记表',
      text: '往来港澳通行证：C12345678，随行人员通行证：W98765432。',
      expected: ['C12345678', 'W98765432'],
      expectedSource: 'rule',
    },
    {
      name: 'Taiwan Compatriot Permit (台胞证 8-digit / 10-digit / L + 8-digit)',
      source: '两岸商务交流人员备案名录',
      text: '台籍顾问台胞证：12345678，新版台湾居民来往大陆通行证：0123456789，另登记台胞证：L12345678。',
      expected: ['12345678', '0123456789', 'L12345678'],
      expectedSource: 'rule',
    },
  ],
  negatives: [
    {
      name: 'HKID failing weighted Mod-11 check digit',
      source: '校验失败的香港证件样本',
      text: '香港身份证：A123456(4)，HKID：AB1234560。',
      reason: 'isValidHkId enforces weighted Mod-11 check digit.',
    },
    {
      name: 'permits & HKID-like tokens without required HK/Macao/Taiwan context',
      source: '普通物流追踪号与设备编号',
      text: '运单号：H12345678，批次：C12345678，工单：A123456(3)，序号：12345678。',
      reason: 'All 4 sub-rules require specific regional permit context within ±24 chars.',
    },
    {
      name: 'invalid HKID check char (non-digit except A) or wrong digit count',
      source: '格式错误表单输入',
      text: '香港身份证：A12345(3)，HKID：A123456(B)，回乡证：H1234567。',
      reason: 'HKID requires 6 digits + [0-9A]; 回乡证 requires 8 or 10 digits.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['香港身份证', '回乡证', '台胞证'] },
  ],
};
