import type { RuleTestSuite } from '../../schema';

export const cnSocialPaySuite: RuleTestSuite = {
  categoryId: 'cn_social_pay',
  pack: 'zh',
  title: 'Alipay & New Media Accounts (支付宝与新媒体账号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Alipay merchant UID (2088...) & short-video / social creator accounts',
      source: 'MCN 达人合作框架协议与电商代运营结算单',
      text: '结算支付宝账号：2088123456789012；推广矩阵包括 抖音号：yinmo_official、微博：隐墨科技官微、小红书账号：xhs_design01。',
      expected: ['2088123456789012', 'yinmo_official', '隐墨科技官微', 'xhs_design01'],
    },
    {
      name: 'Bilibili (B站/哔哩哔哩) and Kuaishou (快手) creator handles',
      source: '新媒体内容采购验收清单',
      text: 'UP主信息：B站账号：TechReview_CN，哔哩哔哩昵称：极客评测室，快手ID：ks_99887766。',
      expected: ['TechReview_CN', '极客评测室', 'ks_99887766'],
    },
    {
      name: 'Alipay account bound to email address (isolated sub-rule check)',
      source: '个体工商户支付宝收款确认函',
      text: '指定收款 支付宝账户：finance.pay@vendor-example.cn（核对无误）。',
      expected: ['finance.pay@vendor-example.cn'],
      isolated: true,
    },
    {
      name: 'Alipay account bound to 11-digit mobile number (isolated sub-rule check)',
      source: '个人劳务报酬发放登记表',
      text: '讲师收款 Alipay ID: 13800138000。',
      expected: ['13800138000'],
      isolated: true,
    },
  ],
  negatives: [
    {
      name: 'bare 2088... numbers or English handles without platform context',
      source: '系统流水与普通用户名',
      text: '订单流水 2088123456789012，开发者账号 yinmo_official 已开通权限。',
      reason: 'Requires explicit 支付宝/Alipay/微博/抖音/小红书/B站/快手 prefix.',
    },
    {
      name: 'invalid 2088 Alipay length (not 16 digits) or non-matching Alipay text',
      source: '表单填写说明',
      text: '支付宝账号：20881234567890，支付宝：待财务补充。',
      reason: 'Alipay numeric UID must be 2088 + 12 digits (16 total).',
    },
    {
      name: 'single-character handle after platform keyword (under 2 chars)',
      source: '异常输入测试',
      text: '微博：a，抖音号：1。',
      reason: 'Capture group enforces minimum length 2.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['支付宝', '抖音', '小红书'] },
  ],
};
