import {
  createAmountRule,
  createBankCardRule,
  createEmailRule,
  createNetworkRule,
  createPassportRule,
  createSecretRule,
  type CategorySpec,
  type HeaderKeywordRuleSpec,
  type RuleGroupSpec,
  type RulePack,
} from '@docveil/core/engine';
import { ChineseNerProvider } from './ner';
import { isValidChineseIdCard, isValidUscc } from './validators';

export const CN_ETHNICITIES: string[] = [
  '汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族',
  '布依族', '朝鲜族', '满族', '侗族', '瑶族', '白族', '土家族', '哈尼族',
  '哈萨克族', '傣族', '黎族', '傈僳族', '佤族', '畲族', '高山族', '拉祜族',
  '水族', '东乡族', '纳西族', '景颇族', '柯尔克孜族', '土族', '达斡尔族', '仫佬族',
  '羌族', '布朗族', '撒拉族', '毛南族', '仡佬族', '锡伯族', '阿昌族', '普米族',
  '塔吉克族', '怒族', '乌孜别克族', '俄罗斯族', '鄂温克族', '德昂族', '保安族', '裕固族',
  '京族', '塔塔尔族', '独龙族', '鄂伦春族', '赫哲族', '门巴族', '珞巴族', '基诺族',
];

const CN_PROVINCES = '京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼';

const ZH_GROUPS: RuleGroupSpec[] = [
  { id: 'semantic', label: '分组 A：语义实体（中文专用本地 NER 模型）', order: 1 },
  { id: 'universal', label: '分组 B：通用与网络 / 凭证标识', order: 2 },
  { id: 'china', label: '分组 C：中国大陆专属规则', order: 3 },
];

const ZH_CATEGORIES: CategorySpec[] = [
  // Group A: Semantic
  {
    id: 'person',
    groupId: 'semantic',
    label: '人员姓名',
    description: '本地简体中文 NER 识别自然人姓名（含常见中英文混排）',
    placeholderPrefix: '人名',
    defaultEnabled: true,
    color: 'indigo',
  },
  {
    id: 'organization',
    groupId: 'semantic',
    label: '公司与机构',
    description: '识别中国企业、组织与政府机关，并辅以常见英文企业后缀规则',
    placeholderPrefix: '机构',
    defaultEnabled: true,
    color: 'violet',
    regexRules: [
      {
        category: 'organization',
        source: 'rule',
        pattern:
          /\b[A-Z][A-Za-z0-9&.,' -]{1,40}\s+(?:Inc\.|LLC|Ltd\.|Corp\.|Limited|Co\.,?\s*Ltd\.)(?=\s|$|[，。；：！？,.)\]])/g,
      },
    ],
  },
  {
    id: 'address',
    groupId: 'semantic',
    label: '详细地址',
    description: '匹配具体街道/门牌/楼栋地址，自动过滤孤立省市名避免误杀',
    placeholderPrefix: '地址',
    defaultEnabled: true,
    color: 'blue',
    regexRules: [
      {
        category: 'address',
        source: 'rule',
        pattern:
          /[\u4e00-\u9fff]{2,8}(?:省|自治区|市)[\u4e00-\u9fff0-9]{1,12}(?:市|区|县|旗|镇|乡)?[\u4e00-\u9fff0-9]{2,20}(?:路|街|大道|大街|巷|弄|胡同|园区|广场|大厦|中心|小区|花园|公寓|村)\s*\d{0,5}(?:号|栋|幢|座|楼|单元|室)?(?:[0-9A-Za-z\-层室号栋座]{0,12})/g,
        validator: (val) => val.length >= 7,
      },
    ],
  },

  // Group B: Universal & Secrets
  createEmailRule({
    label: '电子邮箱',
    description: '标准邮箱地址，兼容中英文字符边界',
    placeholderPrefix: '邮箱',
  }),
  createBankCardRule({
    label: '银行卡号',
    description: '13–19 位银行卡号执行 Luhn 校验算法',
    placeholderPrefix: '银行卡',
  }),
  createPassportRule({
    label: '护照号',
    description: '结合“护照 / Passport”上下文匹配中国及国际护照号',
    placeholderPrefix: '护照',
    contextPattern: /护照|passport|pass\s*no/i,
  }),
  createNetworkRule({
    label: '网址与 IP',
    description: 'http(s) 网址与合法 IPv4（排除软件版本号）',
    placeholderPrefix: '网址',
    urlStopChars: `\\s"'<>()\\[\\]{}，。；：！？`,
  }),
  createSecretRule({
    label: '密钥与令牌',
    description: '常见 API 密钥（sk-/ghp_/AKIA）、JWT 与访问凭证',
    placeholderPrefix: '密钥',
  }),
  createAmountRule({
    label: '金额',
    description: '带 ¥/￥/$ 或元/万元/亿元/人民币等量词的金额',
    placeholderPrefix: '金额',
    pattern:
      /(?:[¥￥$€£]\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s*(?:万|亿|k|K|M|B))?|\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*(?:万元|亿元|人民币元|美元|欧元|英镑|元|CNY|RMB|USD|EUR|GBP)\b)/g,
  }),

  // Group C: Mainland China
  {
    id: 'cn_mobile',
    groupId: 'china',
    label: '大陆手机号',
    description: '11 位大陆手机号（兼容 +86 / 空格 / 短横线）',
    placeholderPrefix: '手机',
    defaultEnabled: true,
    color: 'emerald',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `cn_mobile:${original.replace(/[\s.-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'cn_mobile',
        source: 'rule',
        pattern: /(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g,
      },
    ],
  },
  {
    id: 'cn_id_card',
    groupId: 'china',
    label: '中国身份证号',
    description: '18 位严格执行 GB 11643 校验位与出生日期校验',
    placeholderPrefix: '身份证',
    defaultEnabled: true,
    color: 'rose',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `cn_id_card:${original.replace(/[\s.-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'cn_id_card',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{17}[\dXx](?!\d)/g,
        validator: (val) => isValidChineseIdCard(val),
      },
      {
        category: 'cn_id_card',
        source: 'rule',
        pattern: /(?<!\d)\d{15}(?!\d)/g,
        contextPattern: /身份证|证件号|ID\s*card/i,
        contextWindow: 20,
        validator: (val) => isValidChineseIdCard(val),
      },
    ],
  },
  {
    id: 'cn_uscc',
    groupId: 'china',
    label: '统一社会信用代码',
    description: '18 位执行 GB 32100 校验位',
    placeholderPrefix: '信用代码',
    defaultEnabled: true,
    color: 'violet',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_uscc',
        source: 'strong_rule',
        pattern: /(?<![0-9A-Za-z])[0-9A-HJ-NPQRTUWXY]{18}(?![0-9A-Za-z])/g,
        validator: (val) => isValidUscc(val),
      },
    ],
  },
  {
    id: 'wechat',
    groupId: 'china',
    label: '微信号',
    description: '仅在“微信 / VX / WeChat”上下文附近匹配',
    placeholderPrefix: '微信',
    defaultEnabled: true,
    color: 'fuchsia',
    normalizeKey: (original) => `wechat:${original.trim().toLowerCase()}`,
    regexRules: [
      {
        category: 'wechat',
        source: 'rule',
        pattern: /(?:微信(?:号)?|VX|WeChat|wx)\s*[:：]?\s*([A-Za-z][A-Za-z0-9_-]{5,19})/gi,
        captureGroup: 1,
      },
    ],
  },
  {
    id: 'qq',
    groupId: 'china',
    label: 'QQ 号',
    description: '仅在“QQ / 企鹅号”上下文附近匹配',
    placeholderPrefix: 'QQ',
    defaultEnabled: true,
    color: 'fuchsia',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'qq',
        source: 'rule',
        pattern: /(?:QQ(?:号)?|企鹅号)\s*[:：]?\s*([1-9]\d{4,10})(?!\d)/gi,
        captureGroup: 1,
      },
    ],
  },
  {
    id: 'cn_plate',
    groupId: 'china',
    label: '中国车牌号',
    description: '31 省简称 + 传统/新能源车牌格式',
    placeholderPrefix: '车牌',
    defaultEnabled: true,
    color: 'blue',
    regexRules: [
      {
        category: 'cn_plate',
        source: 'rule',
        pattern: new RegExp(
          `[${CN_PROVINCES}][A-Z][·•\\s]?[A-HJ-NP-Z0-9]{4,5}[A-HJ-NP-Z0-9挂学警港澳](?![A-Za-z0-9])`,
          'g',
        ),
      },
    ],
  },
  {
    id: 'cn_landline',
    groupId: 'china',
    label: '中国固定电话',
    description: '区号 + 7–8 位座机及分机号',
    placeholderPrefix: '固话',
    defaultEnabled: false,
    color: 'emerald',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `cn_landline:${original.replace(/[\s.-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'cn_landline',
        source: 'rule',
        pattern: /(?<!\d)0\d{2,3}[-\s]\d{7,8}(?:-\d{1,5})?(?!\d)/g,
      },
    ],
  },
  {
    id: 'cn_postcode',
    groupId: 'china',
    label: '中国邮政编码',
    description: '6 位邮编 + 上下文关键词约束',
    placeholderPrefix: '邮编',
    defaultEnabled: false,
    color: 'blue',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_postcode',
        source: 'rule',
        pattern: /(?<!\d)\d{6}(?!\d)/g,
        contextPattern: /邮编|邮政编码|postcode|zip/i,
        contextWindow: 20,
      },
    ],
  },
  {
    id: 'cn_ethnicity',
    groupId: 'china',
    label: '民族',
    description: '中国 56 个法定民族全称名录',
    placeholderPrefix: '民族',
    defaultEnabled: false,
    color: 'slate',
    acTerms: CN_ETHNICITIES,
  },
];

const ZH_HEADER_KEYWORD_RULES: HeaderKeywordRuleSpec[] = [
  {
    pattern: /(身份证|证件号|身份证号|id[\s_-]?card)/i,
    policy: 'redact_column',
    category: 'cn_id_card',
  },
  {
    pattern: /(银行卡|卡号|收款账号|银行账号|bank[\s_-]?card|account[\s_-]?no)/i,
    policy: 'redact_column',
    category: 'bank_card',
  },
  {
    pattern: /(统一社会信用代码|信用代码|纳税人识别号|uscc)/i,
    policy: 'redact_column',
    category: 'cn_uscc',
  },
  {
    pattern: /(手机号|手机|移动电话|联系电话|联系方式|mobile)/i,
    policy: 'redact_column',
    category: 'cn_mobile',
  },
  {
    pattern: /(咨询电话|座机|固话|办公电话|电话|tel|phone)/i,
    policy: 'redact_column',
    category: 'cn_landline',
  },
  {
    pattern: /(邮箱|电子邮件|email|e-mail)/i,
    policy: 'redact_column',
    category: 'email',
  },
  {
    pattern: /(姓名|人名|联系人|负责人|收款人|经办人|法定代表人|法人|员工姓名|客户姓名)/i,
    policy: 'redact_column',
    category: 'person',
  },
  {
    pattern: /(用人单位名称|单位名称|公司名称|企业名称|机构名称|客户名称|供应商|所属单位|工作单位)/i,
    policy: 'redact_column',
    category: 'organization',
  },
  {
    pattern: /(家庭住址|居住地址|详细地址|联系地址|通讯地址|收货地址|地址)/i,
    policy: 'redact_column',
    category: 'address',
  },
  {
    pattern: /(微信号|微信|wechat)/i,
    policy: 'redact_column',
    category: 'wechat',
  },
  {
    pattern: /(车牌号|车牌)/i,
    policy: 'redact_column',
    category: 'cn_plate',
  },
  {
    pattern: /(护照|passport)/i,
    policy: 'redact_column',
    category: 'passport',
  },
  {
    pattern: /(密码|密钥|token|secret|api[\s_-]?key|password)/i,
    policy: 'redact_column',
    category: 'secret',
  },
  {
    pattern: /(金额|工资|薪资|年薪|月薪|收入|支出|预算|合同额|单价|总价|费用|余额)/i,
    policy: 'redact_column',
    category: 'amount',
    transformKind: 'affine_number',
  },
  {
    pattern: /(出生日期|入职日期|离职日期|签订日期|日期|时间)/i,
    policy: 'redact_column',
    category: 'custom',
    transformKind: 'date_shift',
  },
  {
    pattern: /(备注|说明|详情|描述|其他条件|工作内容|简介|意见|批注)/i,
    policy: 'content_scan',
    category: 'custom',
  },
];

export const packZh: RulePack = {
  id: 'zh',
  groups: ZH_GROUPS,
  categories: ZH_CATEGORIES,
  spreadsheet: {
    headerKeywordRules: ZH_HEADER_KEYWORD_RULES,
    fallbackColumnPrefix: '列',
  },
  createNerProvider: () => new ChineseNerProvider(),
  defaultModelBaseUrl: '/models/zh-ner',
  builtinPlaceholderPrefixes: [
    ...ZH_CATEGORIES.map((c) => c.placeholderPrefix),
    '敏感词',
  ],
  customPlaceholderPrefix: '敏感词',
  unknownPlaceholderPrefix: '实体',
  allowFullwidthBrackets: true,
  defaults: {
    whitelistRaw: '# 每行一个词，# 开头为注释\n甲方\n乙方\n丙方',
    customTermsRaw: '# 每行一个专有敏感词\n',
    sampleText: `甲方：北京星辰科技有限公司（统一社会信用代码：91350100M000100Y43）
联系人：张三，手机 138-0013-8000，微信：zhangsan_dev，QQ：520085583
邮箱：zhangsan@xingchen.cn，身份证号：11010519491231002X
银行卡：4532 0151 1283 0366，车牌：京A·88888，金额：¥128,000元
测试密钥：sk-proj-1234567890abcdefghijklmnop`,
  },
};
