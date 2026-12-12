import type { RuleTestSuite } from '../../schema';

export const cnContractNoSuite: RuleTestSuite = {
  categoryId: 'cn_contract_no',
  pack: 'zh',
  title: 'Contract, Order & Project Number (合同与业务编号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'government procurement tender project number (项目编号) & contract number',
      source: '政府采购招标公告及中标公告标准文本 (ZC-2026-GK089)',
      text: '一、项目编号：ZC-2026-GK089；三、关联框架 合同编号：HT-2026-0088，补充 协议编号：XY_2026_102。',
      expected: ['ZC-2026-GK089', 'HT-2026-0088', 'XY_2026_102'],
    },
    {
      name: 'insurance policy, customer ID & e-commerce order numbers',
      source: '保险理赔确认单与供应链订单台账',
      text: '客户编号：CUST-20260415，对应 保单号：POL99887766，采购 订单编号：ORD20260918001。',
      expected: ['CUST-20260415', 'POL99887766', 'ORD20260918001'],
    },
    {
      name: 'short label variants (合同号/协议号/订单号/客户号/保单编号)',
      source: '企业ERP业务单据导出摘要',
      text: '合同号：C2026-019，协议号：A2025099，订单号：PO10023，客户号：K88012，保单编号：BD2026888。',
      expected: ['C2026-019', 'A2025099', 'PO10023', 'K88012', 'BD2026888'],
    },
    {
      name: 'alphanumeric hyphenated ID with exactly 3 digits (minimum validator boundary)',
      source: '研发项目立项编号规范',
      text: '内部研发 项目编号：PRJ-ALPHA-102 已立项。',
      expected: ['PRJ-ALPHA-102'],
    },
  ],
  negatives: [
    {
      name: 'placeholder Chinese words or low-digit placeholders after 合同编号：',
      source: '待签署合同草稿',
      text: '合同编号：待定，协议编号：另行约定，项目编号：详见附件，订单号：TBD-01。',
      reason: 'Validator enforces ASCII alphanumeric start and >= 3 digit characters.',
    },
    {
      name: 'bare project codes without context label',
      source: '内部文档编号参考',
      text: '内部代号 HT-2026-0088 与 ZC-2026-GK089 仅作版本标识。',
      reason: 'Requires explicit 合同/协议/订单/客户/保单/项目编号 prefix.',
    },
    {
      name: 'codes shorter than 4 chars or exceeding 32 chars',
      source: '边界长度测试',
      text: '合同号：123，项目编号：A12345678901234567890123456789012345。',
      reason: 'Capture group requires 4..32 characters with negative lookahead boundary.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['合同编号', '订单号', '客户编号'] },
  ],
};
