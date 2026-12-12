import type { RuleTestSuite } from '../../schema';

export const qqSuite: RuleTestSuite = {
  categoryId: 'qq',
  pack: 'zh',
  title: 'Tencent QQ Number (QQ 号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'university / government service desk QQ and QQ号 prefixes',
      source: '高校招生咨询与政务平台技术支持公告',
      text: '报考咨询 QQ：520085583，技术联调群主 QQ号：10001，应急联系 企鹅号：2849102934。',
      expected: ['520085583', '10001', '2849102934'],
    },
    {
      name: 'lowercase qq prefix and fullwidth colon with 11-digit max QQ number',
      source: '电商售后及开源社区交流文档',
      text: '开发者反馈 qq:12345678901，商务合作 qq号：987654321。',
      expected: ['12345678901', '987654321'],
    },
    {
      name: '5-digit minimum & 10-digit typical QQ numbers in table row',
      source: '客服排班表文本导出',
      text: '值班客服：早班 QQ:80001 | 晚班 QQ：1928374650',
      expected: ['80001', '1928374650'],
    },
    {
      name: 'QQ number followed by Chinese punctuation',
      source: '个人简历联系方式栏',
      text: '即时通讯（QQ：345678912），欢迎随时联系。',
      expected: ['345678912'],
    },
  ],
  negatives: [
    {
      name: 'bare 5-11 digit numbers without QQ/企鹅号 context',
      source: '订单流水与邮政编码清单',
      text: '订单编号 520085583，邮编 100080，工号 10001。',
      reason: 'Requires QQ/QQ号/企鹅号 prefix.',
    },
    {
      name: 'QQ numbers starting with 0, shorter than 5 digits, or longer than 11 digits',
      source: '错误格式 QQ 测试样例',
      text: 'QQ：012345，QQ：1234，QQ号：123456789012。',
      reason: 'Must match [1-9]\\d{4,10} (5..11 digits, non-zero leading).',
    },
    {
      name: 'non-numeric strings after QQ:',
      source: '客服说明文本',
      text: 'QQ：暂无，企鹅号：请扫码加入。',
      reason: 'Capture group requires digits.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['QQ'],
      keptDetections: ['520085583'],
      filteredOutDetections: ['无数字'],
    },
  },
};
