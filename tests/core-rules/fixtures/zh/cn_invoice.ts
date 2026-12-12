import type { RuleTestSuite } from '../../schema';

export const cnInvoiceSuite: RuleTestSuite = {
  categoryId: 'cn_invoice',
  pack: 'zh',
  title: 'China Tax Invoice Code & Number (发票代码与号码 / 数电票)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'STA 20-digit All-Digital Electronic Invoice (数电票) number',
      source: '国家税务总局全面数字化电子发票公告规范示例',
      text: '收到供应商开具的数电票，电子发票号：26440120260000000123，另附全电发票号：25112000000012345678。',
      expected: ['26440120260000000123', '25112000000012345678'],
    },
    {
      name: 'traditional 10-digit VAT special invoice code + 8-digit invoice number',
      source: '增值税专用发票报销联明细',
      text: '专票明细：发票代码：1100234130，发票号码：08923412。',
      expected: ['1100234130', '08923412'],
    },
    {
      name: '12-digit VAT general e-invoice code + 数电票号 prefix',
      source: '财务共享中心费用报销单',
      text: '差旅报销凭证：发票代码 011002300111，对应 数电票号 24310120250000009988，纸质发票号：87654321。',
      expected: ['011002300111', '24310120250000009988', '87654321'],
    },
    {
      name: '20-digit e-invoice with 发票号码 prefix',
      source: '政府采购验收付款凭据',
      text: '本次验收付款对应 发票号码：26110020260000881122，税额已核对。',
      expected: ['26110020260000881122'],
    },
  ],
  negatives: [
    {
      name: 'bare 8/10/12/20-digit numbers without invoice context prefix',
      source: '物流单号与流水号表格',
      text: '流水号：26440120260000000123，批次：011002300111，邮编：1100234130，工单：08923412。',
      reason: 'Requires explicit 发票代码/发票号码/发票号/数电票号/全电发票号/电子发票号 prefix.',
    },
    {
      name: 'invalid digit lengths (9, 11, or 16 digits) after 发票号码',
      source: '误填发票位数样本',
      text: '发票代码：123456789（9位），发票号码：12345678901（11位），电子发票号：1234567890123456（16位）。',
      reason: 'Only 8, 10, 12, or 20 digits are valid Chinese invoice formats.',
    },
    {
      name: 'non-numeric status placeholders after invoice label',
      source: '报销审批单未开票状态',
      text: '发票号码：待开具，发票代码：免税无需提供。',
      reason: 'Capture group matches pure digits only.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['发票代码', '发票号码'] },
  ],
};
