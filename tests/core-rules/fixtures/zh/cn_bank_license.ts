import type { RuleTestSuite } from '../../schema';

export const cnBankLicenseSuite: RuleTestSuite = {
  categoryId: 'cn_bank_license',
  pack: 'zh',
  title: 'CNAPS Bank Routing & Account Opening Permit (银行联行号与开户许可)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: '12-digit PBOC CNAPS bank routing numbers (人行现代化支付系统联行号)',
      source: '企业对公跨行汇款开户行信息单',
      text: '开户行：中国工商银行北京市分行营业部，联行号：102100000021；备付金清算行号：308584000013。',
      expected: ['102100000021', '308584000013'],
    },
    {
      name: 'CNAPS & 银联号 label variations in treasury settlement config',
      source: '司库银企直连配置文档',
      text: '主清算通道 CNAPS: 103100000026，分润结算 银联号：305100000013。',
      expected: ['103100000026', '305100000013'],
    },
    {
      name: 'Enterprise Bank Account Opening Permit Approval Number (开户许可证核准号 J+13 digits)',
      source: '基本存款账户开户许可证及银行尽调档案',
      text: '企业基本户 开户许可证核准号：J1000001234567，历史变更 核准号：J5840009876543。',
      expected: ['J1000001234567', 'J5840009876543'],
    },
    {
      name: 'short 开户许可证号 label with J-prefixed 14-char code',
      source: '供应商准入资质核验表',
      text: '基本户信息：开户许可证号 J3310001122334（已年检）。',
      expected: ['J3310001122334'],
    },
  ],
  negatives: [
    {
      name: 'bare 12-digit numbers or J-codes without 联行号/核准号 context',
      source: '驾驶证档案号与产品SKU清单',
      text: '驾驶证档案编号：110012345678，设备批次：J1000001234567。',
      reason: 'Requires explicit 联行号/清算行号/CNAPS or 开户许可证/核准号 prefix.',
    },
    {
      name: '11-digit or 13-digit numbers after 联行号',
      source: '位数错误的银行行号输入',
      text: '联行号：10210000002，清算行号：1021000000219。',
      reason: 'CNAPS must be strictly 12 digits.',
    },
    {
      name: 'permit codes not starting with J or with wrong digit count',
      source: '非标准核准号样本',
      text: '开户许可证核准号：K1000001234567，核准号：J100000123456。',
      reason: 'Approval number must match J\\d{13}.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['联行号', '开户许可证号'] },
  ],
};
