import type { RuleTestSuite } from '../../schema';

export const cnMobileSuite: RuleTestSuite = {
  categoryId: 'cn_mobile',
  pack: 'zh',
  title: 'China Mainland Mobile Number (大陆手机号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'public tender notice & customer service contact numbers (plain & +86)',
      source: '政府采购招标公告及企业公示联系人',
      text: '项目联系人：张工，联系电话：13800138000；夜间值班手机：+86 139-1234-5678。',
      expected: ['13800138000', '+86 139-1234-5678'],
    },
    {
      name: 'spaced and hyphenated 3-4-4 mobile formats across 13x/15x/17x/18x/19x carriers',
      source: '企业员工通讯录及实名认证登记表',
      text: '主号码：150 8888 9999，备用号：186-0001-2345，物联网测试卡：199-2345-6789，86前缀：86-17712345678。',
      expected: ['150 8888 9999', '186-0001-2345', '199-2345-6789', '86-17712345678'],
    },
    {
      name: 'mobile numbers embedded in Chinese sentence punctuation without spaces',
      source: '物流快递面单及客户回访记录',
      text: '收件人电话13612345678（请勿放驿站），应急联系人18898765432。',
      expected: ['13612345678', '18898765432'],
    },
    {
      name: '16x / 14x carrier segments in telecom operator settlement table',
      source: '电信运营商号段测试清单',
      text: '新增号段核验：16600001111、14788882222、19155556666。',
      expected: ['16600001111', '14788882222', '19155556666'],
    },
  ],
  negatives: [
    {
      name: '10-digit or 12-digit numbers starting with 13/18 (boundary guard)',
      source: '工业物料编码与快递运单号',
      text: '物料编码：1380013800（10位），运单号：138001380001（12位），档案号：110012345678。',
      reason: 'Lookahead/lookbehind (?<!\\d)...(?!\\d) requires exact 11-digit mobile length.',
    },
    {
      name: '11-digit numbers starting with 10/11/12 (not mainland mobile prefixes)',
      source: '内部工单与银行账户片段',
      text: '服务热线 10086123456，测试编号 12345678901，政务编号 11010519901。',
      reason: 'Regex enforces 1[3-9]\\d second digit.',
    },
    {
      name: 'Chinese landline numbers and 400/800 service hotlines',
      source: '企业官网联系我们页面',
      text: '座机：010-88886666，全国客服热线：400-800-8888，传真：021-65529988。',
      reason: 'Landlines start with 0 and hotlines start with 400/800.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['PHONE', 'PHONE_NUMBER', 'MOBILE'],
      keptDetections: ['13800138000'],
      filteredOutDetections: ['123456'],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['手机号', '移动电话', '联系方式'] },
  ],
};
