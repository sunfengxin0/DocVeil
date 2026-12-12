import type { RuleTestSuite } from '../../schema';

export const wechatSuite: RuleTestSuite = {
  categoryId: 'wechat',
  pack: 'zh',
  title: 'WeChat Handle (微信号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'business card & customer service WeChat handle prefixes (微信/VX/WeChat/wx)',
      source: '商务名片与企业客服联系指引',
      text: '商务对接微信：zhangsan_dev2026，夜间紧急联系 VX: yinmo-ops01，外籍客户请加 WeChat：alice_global99。',
      expected: ['zhangsan_dev2026', 'yinmo-ops01', 'alice_global99'],
    },
    {
      name: 'WeChat prefix with 微信号 and lowercase wx:',
      source: '线上课程顾问及社区团购公告',
      text: '请添加助教微信号：helper_vip88，或咨询 wx:edu_service_01。',
      expected: ['helper_vip88', 'edu_service_01'],
    },
    {
      name: 'minimum 6-char & maximum 20-char WeChat ID boundaries',
      source: '微信账号规范边界用例',
      text: '短号 微信：a12345，长号 微信：A1234567890123456789。',
      expected: ['a12345', 'A1234567890123456789'],
    },
    {
      name: 'WeChat handle followed immediately by Chinese comma or period',
      source: '微信社群招募公告',
      text: '报名请备注公司简称并添加微信：chen_pm2026，感谢配合。',
      expected: ['chen_pm2026'],
    },
  ],
  negatives: [
    {
      name: 'bare alphanumeric identifiers without WeChat context prefix',
      source: 'Git 用户名与代码变量名',
      text: '提交者 zhangsan_dev2026 与项目分支 feature_ops01 已合并。',
      reason: 'Requires explicit 微信/VX/WeChat/wx prefix.',
    },
    {
      name: 'WeChat IDs starting with a digit or shorter than 6 characters',
      source: '非法微信号测试样例',
      text: '微信：12345678，VX: abc12，WeChat：_invalid01。',
      reason: 'Official WeChat IDs must start with a letter and be 6..20 characters long.',
    },
    {
      name: 'pure Chinese text after 微信： (e.g. 微信：已绑定)',
      source: '企业员工信息表备注列',
      text: '认证状态：微信：已绑定实名，微信号：同手机号。',
      reason: 'Only ASCII [A-Za-z][A-Za-z0-9_-]{5,19} matches.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['WECHAT'],
      keptDetections: ['alice_wx01'],
      filteredOutDetections: ['abcd'],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['微信号', '微信', 'WeChat'] },
  ],
};
