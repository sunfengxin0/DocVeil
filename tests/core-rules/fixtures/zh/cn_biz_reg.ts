import type { RuleTestSuite } from '../../schema';

export const cnBizRegSuite: RuleTestSuite = {
  categoryId: 'cn_biz_reg',
  pack: 'zh',
  title: 'Legacy Org Code & Biz Reg No (工商注册号与组织机构代码)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'GB 11714-1997 9-char organization code with numeric and X check digits',
      source: '旧版企事业单位组织机构代码证公示示例',
      text: '历史备案 组织机构代码：71092018-6，关联分支机构 机构代码：10000018-X。',
      expected: ['71092018-6', '10000018-X'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'ISO 7064 Mod 11,10 valid 15-digit business registration numbers',
      source: '历史营业执照工商注册号与变更登记档案',
      text: '变更前 工商注册号：110108012345670，子公司 营业执照注册号：440301102345706。',
      expected: ['110108012345670', '440301102345706'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'org code & biz reg no with context keyword placed slightly after code',
      source: '企业年报历史信息核查表',
      text: '代码 71092018-6（原组织机构代码）及 110108012345670 注册号均已归档。',
      expected: ['71092018-6', '110108012345670'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'org code containing uppercase letters in first 8 chars',
      source: 'GB 11714 字母编码校验测试',
      text: '涉外机构 组织机构代码：MA001234-X。',
      expected: ['MA001234-X'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'wrong GB 11714 check digit or wrong ISO 7064 Mod 11,10 check digit',
      source: '校验位错误的旧版企编',
      text: '组织机构代码：71092018-5，工商注册号：110108012345671。',
      reason: 'Validators enforce exact GB 11714 and ISO 7064 Mod 11,10 check digits.',
    },
    {
      name: 'valid checksum values without required 组织机构代码/工商注册号 context',
      source: '普通设备序列号与15位订单号',
      text: '设备编号：71092018-6，快递单号：110108012345670。',
      reason: 'Both sub-rules require context keywords within ±24 characters.',
    },
    {
      name: 'org code containing forbidden letters I, O, S, V, Z',
      source: 'GB 11714 禁用字符测试',
      text: '组织机构代码：7109201I-6，机构代码：7109201O-6。',
      reason: 'GB 11714 excludes I, O, S, V, Z.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['组织机构代码', '工商注册号'] },
  ],
};
