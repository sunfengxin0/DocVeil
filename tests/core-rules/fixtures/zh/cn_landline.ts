import type { RuleTestSuite } from '../../schema';

export const cnLandlineSuite: RuleTestSuite = {
  categoryId: 'cn_landline',
  pack: 'zh',
  title: 'China Fixed Landline Phone (中国固定电话)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Beijing / Shanghai / Guangzhou 3-digit area code + 8-digit landline',
      source: '政府采购招标公告采购人及代理机构联系方式',
      text: '采购人座机：010-88886666，上海分部固话：021-65529988，广州办事处：020 87654321。',
      expected: ['010-88886666', '021-65529988', '020 87654321'],
    },
    {
      name: '4-digit prefectural area code + 7-digit or 8-digit landline',
      source: '地市级政务服务中心窗口电话公示',
      text: '杭州咨询电话：0571-85001234，苏州窗口：0512-6522123，拉萨专线：0891-6321234。',
      expected: ['0571-85001234', '0512-6522123', '0891-6321234'],
    },
    {
      name: 'landline with corporate PBX extension (-ext)',
      source: '上市公司年报投资者关系电话栏',
      text: '证券事务部电话：0755-26881234-8012，财务传真：010-62118899-105。',
      expected: ['0755-26881234-8012', '010-62118899-105'],
    },
    {
      name: 'space-separated area code and subscriber number with Chinese punctuation',
      source: '医院门诊导医台电话列表',
      text: '急诊分诊台：028 85422114；住院部总机：027-85726114。',
      expected: ['028 85422114', '027-85726114'],
    },
  ],
  negatives: [
    {
      name: '400/800 enterprise hotlines and 11-digit mobile numbers',
      source: '企业客服页面',
      text: '全国统一客服：400-800-8888，800-820-1234，值班手机：138-0013-8000。',
      reason: 'Landline regex enforces leading 0 area code.',
    },
    {
      name: 'dates like 2026-04-15 or 0571-123456 (too short subscriber part)',
      source: '日期与短编码样本',
      text: '日期：2026-04-15，短编号：0571-123456，单号：010-123456789。',
      reason: 'Subscriber segment must be 7 or 8 digits.',
    },
    {
      name: 'unhyphenated / unspaced 11-digit string starting with 0',
      source: '连续数字串测试',
      text: '连续流水：01088886666。',
      reason: 'Regex requires - or whitespace separator between area code and number.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['座机', '固话', '办公电话'] },
  ],
};
