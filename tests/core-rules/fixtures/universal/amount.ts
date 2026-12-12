import type { RuleTestSuite } from '../../schema';

export const amountSuite: RuleTestSuite = {
  categoryId: 'amount',
  pack: 'both',
  title: 'Monetary Amount (金额)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Chinese government procurement tender budget & agency fee amounts',
      source: '政府采购公开招标与中标公告正文',
      text: '项目预算金额：￥1,800,000.00 元，中标金额：¥1,750,000.00，代理服务费：21,250.00 元，另预留质保金 12.5 万元。',
      expected: ['￥1,800,000.00', '¥1,750,000.00', '21,250.00 元', '12.5 万元'],
      pack: 'zh',
    },
    {
      name: 'Chinese foreign currency settlement amounts (RMB/CNY/USD/EUR)',
      source: '跨境贸易结算合同财务条款',
      text: '首期货款为 350,000 USD（折合人民币 2,500,000 人民币元），物流保险费 4,800 EUR。',
      expected: ['350,000 USD', '2,500,000 人民币元', '4,800 EUR'],
      pack: 'zh',
    },
    {
      name: 'English SEC 10-K & executive compensation monetary figures',
      source: 'SEC Form 10-K Financial Highlights Excerpt',
      text: 'Base salary is $145,000.00, European subsidiary revenue reached €2.5M, UK reserve £850,000, and bonus pool 50,000 USD.',
      expected: ['$145,000.00', '€2.5M', '£850,000', '50,000 USD'],
      pack: 'en',
    },
    {
      name: 'English multi-currency invoice line items (CAD, AUD, CHF)',
      source: 'Multi-Currency SaaS Enterprise Invoice',
      text: 'Canada license: 12,400.50 CAD; Sydney node: 9,800 AUD; Zurich support: 15,000 CHF.',
      expected: ['12,400.50 CAD', '9,800 AUD', '15,000 CHF'],
      pack: 'en',
    },
  ],
  negatives: [
    {
      name: 'bare quantities, percentages, and document counts without currency symbol/unit',
      source: 'Inventory & Statistics Summary',
      text: 'Total units: 1,250, growth 14.5%, server count 400, order weight 85 kg.',
      reason: 'Requires explicit currency symbol (¥/￥/$/€/£) or currency word/code.',
    },
    {
      name: 'currency words or symbols with no accompanying number',
      source: 'Contract Boilerplate',
      text: 'Payment shall be made in USD or EUR, settled in 人民币元 via wire transfer.',
      reason: 'Currency codes alone without digits do not match.',
    },
    {
      name: '4+ decimal precision or ungrouped 4+ digit plain strings with no currency unit',
      source: 'Scientific & Statistical Table',
      text: 'Sample ratio 0.12345 and benchmark score 100000 points.',
      reason: 'No currency symbol or monetary unit present.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['年薪', '合同额', '金额'] },
    { pack: 'en', headers: ['Salary', 'Amount', 'Revenue'] },
  ],
};
