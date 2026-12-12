import type { RuleTestSuite } from '../../schema';

export const cnUsccSuite: RuleTestSuite = {
  categoryId: 'cn_uscc',
  pack: 'zh',
  title: 'China Unified Social Credit Code (统一社会信用代码 / GB 32100)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'GB 32100-2015 standard official example & procurement supplier USCC',
      source: '国发〔2015〕33号 / GB 32100-2015 统一社会信用代码标准示例',
      text: '中标供应商营业执照加载统一社会信用代码：91350100M000100Y43（福建省登记示例），测试二：91110000100000001W。',
      expected: ['91350100M000100Y43', '91110000100000001W'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'real-world enterprise & public institution USCCs across registration authorities',
      source: '国家企业信用信息公示系统编码格式样例',
      text: '企业法人代码：91310115MA1K38888J，社会团体代码：51100000500000001A。',
      expected: ['91310115MA1K38888J', '51100000500000001A'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'USCC embedded cleanly without surrounding context keywords',
      source: '银行对公客户对账单摘要',
      text: '收款单位纳税识别信息 91440300MA5D888888 已完成三证合一核验。',
      expected: ['91440300MA5D888888'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'USCC ending in letter X or Y check character',
      source: '企业信用代码校验位边界示例',
      text: '主体识别码：91110108MA0012304X。',
      expected: ['91110108MA0012304X'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'USCC failing GB 32100-2015 Mod-31 check character',
      source: '伪造或手输错误的信用代码',
      text: '错误信用代码：91350100M000100Y44、91110000100000001A。',
      reason: 'isValidUscc verifies weighted Mod-31 check character.',
    },
    {
      name: '18-char strings containing excluded letters I, O, Z, S, V',
      source: 'GB 32100 禁用字符集测试',
      text: '非法字符：91350100I000100Y43、91350100O000100Y43、91350100Z000100Y43、91350100S000100Y43、91350100V000100Y43。',
      reason: 'GB 32100 excludes I, O, S, V, Z.',
    },
    {
      name: 'masked placeholder USCC from template tender notices',
      source: '招标公告模板占位符',
      text: '统一社会信用代码：91110000XXXXXXXXXX12。',
      reason: '20 chars & invalid checksum.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['统一社会信用代码', '纳税人识别号', 'USCC'] },
  ],
};
