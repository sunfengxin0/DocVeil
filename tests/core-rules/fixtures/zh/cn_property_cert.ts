import type { RuleTestSuite } from '../../schema';

export const cnPropertyCertSuite: RuleTestSuite = {
  categoryId: 'cn_property_cert',
  pack: 'zh',
  title: 'Real Estate Property Certificate No (不动产权证书号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'unified national real estate certificate numbers (不动产权第…号 / 不动产证明第…号)',
      source: '司法拍卖公告及不动产抵押登记公示文本',
      text: '拍卖标的权属：粤（2024）深圳市不动产权第0012345号，抵押权登记：京(2025)朝阳区不动产证明第01234567号。',
      expected: [
        '粤（2024）深圳市不动产权第0012345号',
        '京(2025)朝阳区不动产证明第01234567号',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'multi-province municipal property certificates (沪/苏/浙)',
      source: '二手房买卖居间合同与银行按揭放款函',
      text: '卖方持有 沪（2023）浦东新区不动产权第0987654号 及 苏（2022）苏州工业园区不动产权第1234567号。',
      expected: [
        '沪（2023）浦东新区不动产权第0987654号',
        '苏（2022）苏州工业园区不动产权第1234567号',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'legacy house ownership certificate with context prefix (房产证号 / 房屋所有权证号)',
      source: '历史存量房产权核验单',
      text: '原房产证号：京房权证朝2014第123456号，另附 房屋所有权证号：沪房地浦字2012第045678号。',
      expected: ['京房权证朝2014第123456号', '沪房地浦字2012第045678号'],
      expectedSource: 'rule',
    },
    {
      name: 'contextual 不动产权证号 / 产权证号 with alphanumeric code',
      source: '企业资产抵押清单',
      text: '厂房 产权证号：SZ-2019-008811，办公楼 不动产权证号：NJ2021004567。',
      expected: ['SZ-2019-008811', 'NJ2021004567'],
      expectedSource: 'rule',
    },
  ],
  negatives: [
    {
      name: 'non-numeric placeholder descriptions after 房产证号',
      source: '房产交易意向书未出证备注',
      text: '房产证号：正在办理中，产权证号：待开发商统一办证，不动产权证号：无抵押123。',
      reason: 'Contextual rule requires at least 4 digits in captured certificate value.',
    },
    {
      name: 'unified format with fewer than 6 digits after 第',
      source: '不完整权证号文本',
      text: '粤（2024）深圳市不动产权第12345号。',
      reason: 'Strong rule requires 6..10 digits between 第 and 号.',
    },
    {
      name: 'judicial case numbers or doc numbers with similar brackets',
      source: '裁判文书与公文混合文本',
      text: '（2025）京0105民初1234号，国发〔2025〕1号。',
      reason: 'Does not contain 不动产权/不动产证明 structure.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['不动产权证号', '房产证号'] },
  ],
};
