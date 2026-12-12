import type { RuleTestSuite } from '../../schema';

export const cnPostcodeSuite: RuleTestSuite = {
  categoryId: 'cn_postcode',
  pack: 'zh',
  title: 'China Postal Code (中国邮政编码)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'government procurement notice contact postcodes (邮编)',
      source: '北京市政府采购招标公告联系信息',
      text: '采购人地址：北京市西城区金融大街12号，邮编：100032；代理机构地址：北京市海淀区，邮编：100086。',
      expected: ['100032', '100086'],
    },
    {
      name: 'full 邮政编码 label and English postcode/zip labels in bilingual docs',
      source: '涉外快递及高校寄递登记表',
      text: '学校邮政编码：200433（复旦），深圳分公司 Postcode: 518000，海外回寄 ZIP: 310012。',
      expected: ['200433', '518000', '310012'],
    },
    {
      name: 'postcode placed slightly ahead or behind context within ±20 chars',
      source: 'EMS 快递寄递回执单',
      text: '寄往杭州市西湖区（100000 邮编）的函件已签收，回邮编码 610041 邮编确认。',
      expected: ['100000', '610041'],
    },
    {
      name: 'postcode in municipal court mailing address block',
      source: '民事起诉状原告通讯信息栏',
      text: '通讯地址：广东省广州市天河区珠江新城，邮编 510623。',
      expected: ['510623'],
    },
  ],
  negatives: [
    {
      name: 'bare 6-digit stock codes, verification codes, and years-months without postcode context',
      source: 'A股公告与登录短信文本',
      text: '公司股票代码 600519，短信验证码 482910，统计口径 202604。',
      reason: 'Requires 邮编|邮政编码|postcode|zip context within ±20 characters.',
    },
    {
      name: '5-digit or 7-digit numbers even with 邮编 prefix',
      source: '错位编码输入测试',
      text: '邮编：10008，邮政编码：1000801。',
      reason: 'Regex enforces exact 6-digit boundary (?<!\\d)\\d{6}(?!\\d).',
    },
    {
      name: '6-digit number far outside 20-char context window',
      source: '长段落地址与说明混排',
      text: '邮编字段请按照最新行政区划统一标准规范填写并核对无误后提交，参考编码 100080。',
      reason: 'Distance between 邮编 and 100080 exceeds 20 characters.',
    },
  ],
};
