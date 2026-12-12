import type { RuleTestSuite } from '../../schema';

export const cnSpecialIdSuite: RuleTestSuite = {
  categoryId: 'cn_special_id',
  pack: 'zh',
  title: 'Military Officer & Driver License Archive ID (军官证与驾驶证档案号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'PLA / Armed Police officer & soldier IDs with 字第…号 format',
      source: '退役军人优待及部队人员实名核验表',
      text: '军官证：政字第1234567号，武警警官证：武警字第00881234号，士兵证：海字第987654号。',
      expected: ['政字第1234567号', '武警字第00881234号', '海字第987654号'],
    },
    {
      name: 'contextual officer / soldier / civilian cadre ID numbers',
      source: '国防动员及优抚对象登记档案',
      text: '退役军官证件核验：军官证号：JW-20210088，文职干部证号码：WZ20231199。',
      expected: ['JW-20210088', 'WZ20231199'],
    },
    {
      name: '12-digit motor vehicle driver license archive number (驾驶证档案编号)',
      source: '道路交通事故责任认定书与网约车司机准入审核表',
      text: '驾驶员张某机动车驾驶证档案编号：110012345678，辅驾人员档案编号：440398765432。',
      expected: ['110012345678', '440398765432'],
    },
    {
      name: '12-digit driver license number with 驾驶证号 label',
      source: '企业专职司机入职档案',
      text: '专职司机准驾信息：驾驶证号：310055667788（准驾车型 B2）。',
      expected: ['310055667788'],
    },
  ],
  negatives: [
    {
      name: 'court / copyright numbers ending in 号 without 字第…号 structure',
      source: '公文与版权登记文本',
      text: '参照国作登字-2025-A-00123456及国发〔2025〕1号文件执行。',
      reason: 'Sub-rule 1 requires [汉字]{1,6}字第\\d{6,10}号.',
    },
    {
      name: 'bare 12-digit numbers without driver archive context',
      source: '财务流水与联行号记录',
      text: '银行联行号：102100000021，系统流水：110012345678。',
      reason: '12-digit sub-rule requires 驾驶证档案编号|档案编号|驾驶证号 prefix.',
    },
    {
      name: '18-digit driver license number (same as Resident ID, handled by cn_id_card strong_rule)',
      source: '交管局驾驶证登记示例',
      text: '驾驶证号：11010519491231002X。',
      reason: '18-digit driver license matches 18-digit ID card, not 12-digit archive number.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['军官证', '驾驶证档案号'] },
  ],
};
