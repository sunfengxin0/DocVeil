import type { RuleTestSuite } from '../../schema';

export const cnIdCardSuite: RuleTestSuite = {
  categoryId: 'cn_id_card',
  pack: 'zh',
  title: 'China Resident ID Card (中国身份证号 / GB 11643)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'GB 11643-1999 standard 18-digit IDs including uppercase & lowercase X check digit',
      source: 'GB 11643-1999 官方示例及户籍登记文书',
      text: '法定代表人身份证号：11010519491231002X；经办人证件号：440301199001010012，配偶：31010119851015006x。',
      expected: ['11010519491231002X', '440301199001010012', '31010119851015006x'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Hong Kong / Macao / Taiwan Mainland Residence Permits (81/82/83 prefix 18-digit)',
      source: '港澳台居民居住证申领与政务核验示例',
      text: '香港居民居住证：810000199205120017，台湾居民居住证：830000198811200024。',
      expected: ['810000199205120017', '830000198811200024'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'legacy 15-digit first-generation resident ID with explicit context guard',
      source: '早期不动产档案及历史工商登记材料',
      text: '原始产权人身份证：110105710923582（一代15位证件）。',
      expected: ['110105710923582'],
      expectedSource: 'rule',
    },
    {
      name: 'leap-day Feb 29, 2000 birth date inside valid 18-digit ID',
      source: '人口普查及出生日期边界校验样例',
      text: '千禧闰日出生登记身份证号：110101200002290018。',
      expected: ['110101200002290018'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: '18-digit ID with wrong GB 11643 Mod-11 check digit',
      source: '录入错误校验测试样本',
      text: '错误校验码：110105194912310029、440301199001010010。',
      reason: 'Check code does not match GB 11643-1999 weighted Mod-11 result.',
    },
    {
      name: '18-digit ID with impossible calendar birth date (Feb 30 / month 13)',
      source: '异常证件拦截日志',
      text: '非法生日：110105199902300018、110105199913010012。',
      reason: 'isValidChineseIdCard rejects invalid calendar birth dates.',
    },
    {
      name: 'bare 15-digit number without 身份证/证件号 context (e.g. business reg no)',
      source: '旧版营业执照注册号',
      text: '企业注册编号：110108710923582。',
      reason: '15-digit ID card requires 身份证|证件号|ID card context within ±20 chars.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['ID_CARD', 'CN_ID_CARD', 'GOVERNMENT_ID'],
      keptDetections: ['11010519491231002X'],
      filteredOutDetections: ['12345'],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['身份证', '身份证号', '证件号'] },
  ],
};
