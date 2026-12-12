import {
  createAmountRule,
  createBankCardRule,
  createCardSecurityRule,
  createCryptoRule,
  createDateRule,
  createDobRule,
  createEmailRule,
  createNetworkRule,
  createPassportRule,
  createSecretRule,
  createSwiftBicRule,
  createVinRule,
  type CategorySpec,
  type HeaderKeywordRuleSpec,
  type RuleGroupSpec,
  type RulePack,
} from '@docveil/core/engine';
import { ChineseNerProvider } from './ner';
import {
  isValidChineseIdCard,
  isValidCnBizRegNo,
  isValidCnOrgCode,
  isValidCnPatentNo,
  isValidHkId,
  isValidUscc,
} from './validators';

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

const JUDICIAL_CAUSE_CHARS_RE =
  /(?:民初|民终|民再|民申|民监|刑初|刑终|刑再|行初|行终|行再|执恢|执异|知民初|知民终|财保|诉前|委赔|破申|仲调)/;
const DOC_NO_MARKER_RE = /(?:〔|\[|发|办|字|函|规|财|税|银|保|监|批|复|通|告|令|呈|报|请)/;
const CN_DOC_NO_LEADING_PREPOSITION_RE =
  /^(?:根据|按照|依据|参照|详见|参见|关于|以及|结合|依照|落实|贯彻|和|与|及|对|按|由|经|以)/;

function trimCnDocNoLeadingPrefix(value: string): { trimLeft: number; trimRight: number } {
  const bracketIdx = value.search(/[〔\[（(]/);
  if (bracketIdx <= 2) return { trimLeft: 0, trimRight: 0 };
  const prefix = value.slice(0, bracketIdx);
  const match = CN_DOC_NO_LEADING_PREPOSITION_RE.exec(prefix);
  if (match && prefix.length - match[0].length >= 2) {
    return { trimLeft: match[0].length, trimRight: 0 };
  }
  return { trimLeft: 0, trimRight: 0 };
}

const ZH_GROUPS: RuleGroupSpec[] = [
  { id: 'semantic', label: '人物、机构与地址（智能语义识别）', order: 1 },
  { id: 'universal', label: '通用标识、网络与密钥凭证', order: 2 },
  { id: 'china', label: '中国大陆及港澳台证件与社交', order: 3 },
  { id: 'china_business', label: '司法、票据、企业与知识产权', order: 4 },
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
          /\b[A-Z][A-Za-z0-9&.,' -]{1,40}[ \t]+(?:Inc\.|LLC|Ltd\.|Corp\.|Limited|Co\.,?[ \t]*Ltd\.)(?=\s|$|[，。；：！？、,.)\]）])/g,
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
  createCardSecurityRule({
    label: '卡安全码与有效期',
    description: '结合 CVV/CVC/安全码/有效期上下文匹配卡安全码与卡片有效期',
    placeholderPrefix: '卡密',
  }),
  createPassportRule({
    label: '护照号',
    description: '结合“护照 / Passport”上下文匹配中国及国际护照号',
    placeholderPrefix: '护照',
    contextPattern: /护照|passport|pass\s*no/i,
  }),
  createNetworkRule({
    label: '网址、IP 与 MAC',
    description: 'http(s) 网址、IPv4（排除版本号）、IPv6 与 MAC 硬件地址',
    placeholderPrefix: '网址',
    urlStopChars: `\\s"'<>()\\[\\]{}，。；：！？、（）【】`,
  }),
  createSecretRule({
    label: '密钥、私钥与连接串',
    description: 'PEM/SSH 私钥、数据库连接串、国内外云厂商/AI API Key、JWT 与口令凭证',
    placeholderPrefix: '密钥',
    extraRules: [
      {
        category: 'secret',
        source: 'rule',
        pattern: /(?:密钥|密码|口令|令牌|AccessKeySecret)\s*[:：=]\s*["']?([A-Za-z0-9._\-!@#$%^&*]{8,})/g,
        captureGroup: 1,
      },
    ],
  }),
  createVinRule({
    label: '车架号 (VIN)',
    description: '17 位车辆识别代号，执行 ISO 3779 第 9 位校验码验证（兼容欧规上下文）',
    placeholderPrefix: '车架号',
    contextPattern: /车架号|车辆识别代?码|VIN/i,
  }),
  createSwiftBicRule({
    label: 'SWIFT / BIC 代码',
    description: '结合电汇/银行代码上下文匹配 8 或 11 位国际银行识别码',
    placeholderPrefix: 'SWIFT',
    contextPattern: /SWIFT|BIC|银行代码|电汇/i,
  }),
  createDobRule({
    label: '出生日期',
    description: '结合“出生日期 / 生日 / 生于 / DOB”上下文精准识别个人生日',
    placeholderPrefix: '生日',
    pattern:
      /(?:出生日期|出生年月|生日|生于|DOB)\s*[:：]?\s*(\d{4}[-/.年]\d{1,2}(?:[-/.月]\d{1,2}日?|月)?|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})/gi,
  }),
  createDateRule({
    label: '普通日期',
    description: '正文内标准公历与中文日期（按需开启，避免误伤常规时间表述）',
    placeholderPrefix: '日期',
    pattern: /(?<!\d)(?:\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?|\d{4}年\d{1,2}月)(?!\d)/g,
  }),
  createCryptoRule({
    label: '加密货币地址',
    description: 'BTC Bech32 强校验及上下文触发的 BTC Base58 / ETH / TRON 钱包地址',
    placeholderPrefix: '钱包',
    contextPattern: /比特币|以太坊|钱包|区块链|USDT|BTC|ETH|TRC20|ERC20|crypto|wallet/i,
  }),
  createAmountRule({
    label: '金额',
    description: '带 ¥/￥/$ 或元/万元/亿元/人民币等量词的金额',
    placeholderPrefix: '金额',
    pattern:
      /(?:[¥￥$€£]\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s*(?:万|亿|k|K|M|B))?|\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*(?:万元|亿元|人民币元|美元|欧元|英镑|元|(?:CNY|RMB|USD|EUR|GBP)\b))/g,
  }),

  // Group C: Mainland China & HK/TW Basic Rules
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
    description: '18 位严格执行 GB 11643 校验位与出生日期校验（含港澳台居住证与 18 位驾驶证号）',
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
    id: 'cn_hk_tw_id',
    groupId: 'china',
    label: '港澳台身份证件',
    description: '香港身份证（Mod-11 校验）、回乡证、往来港澳通行证与台胞证',
    placeholderPrefix: '港澳台证',
    defaultEnabled: true,
    color: 'rose',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `cn_hk_tw_id:${original.replace(/[\s()-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'cn_hk_tw_id',
        source: 'strong_rule',
        pattern: /(?<![0-9A-Za-z])[A-Z]{1,2}\d{6}(?:\([0-9A]\)|[0-9A])(?![0-9A-Za-z])/g,
        contextPattern: /香港身份证|HKID|Hong\s*Kong\s*ID/i,
        contextWindow: 24,
        validator: (val) => isValidHkId(val),
      },
      {
        category: 'cn_hk_tw_id',
        source: 'rule',
        pattern: /(?<![0-9A-Za-z])[HM]\d{8}(?:\d{2})?(?![0-9A-Za-z])/g,
        contextPattern: /回乡证|港澳居民来往内地通行证|港澳通行证|通行证/i,
        contextWindow: 24,
      },
      {
        category: 'cn_hk_tw_id',
        source: 'rule',
        pattern: /(?<![0-9A-Za-z])[CW]\d{8}(?![0-9A-Za-z])/g,
        contextPattern: /往来港澳通行证|港澳通行证|通行证/i,
        contextWindow: 24,
      },
      {
        category: 'cn_hk_tw_id',
        source: 'rule',
        pattern: /(?<![0-9A-Za-z])(?:\d{8}(?:\d{2})?|L\d{8})(?![0-9A-Za-z])/g,
        contextPattern: /台胞证|台湾居民来往大陆通行证|台湾通行证|大陆通行证/i,
        contextWindow: 24,
      },
    ],
  },
  {
    id: 'cn_special_id',
    groupId: 'china',
    label: '军官证与驾驶证档案号',
    description: '军官证/士兵证/武警警官证及 12 位机动车驾驶证档案编号',
    placeholderPrefix: '特殊证件',
    defaultEnabled: true,
    color: 'rose',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_special_id',
        source: 'rule',
        pattern: /[\u4e00-\u9fff]{1,6}字第\s*\d{6,10}\s*号/g,
      },
      {
        category: 'cn_special_id',
        source: 'rule',
        pattern:
          /(?:军官证|士兵证|文职干部证|警官证)(?:号|号码)?\s*[:：]?\s*([A-Za-z0-9\u4e00-\u9fff-]{6,18})/g,
        captureGroup: 1,
      },
      {
        category: 'cn_special_id',
        source: 'rule',
        pattern: /(?:驾驶证档案编号|档案编号|驾驶证号)\s*[:：]?\s*(\d{12})(?!\d)/g,
        captureGroup: 1,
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
    id: 'cn_social_pay',
    groupId: 'china',
    label: '支付宝与新媒体账号',
    description: '结合上下文识别支付宝账号及微博、抖音、小红书、B站、快手账号',
    placeholderPrefix: '社交账号',
    defaultEnabled: true,
    color: 'fuchsia',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `cn_social_pay:${original.trim().toLowerCase()}`,
    regexRules: [
      {
        category: 'cn_social_pay',
        source: 'rule',
        pattern:
          /(?:支付宝|Alipay)(?:\s*(?:账号|账户|ID))?\s*[:：]?\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|1[3-9]\d{9}|2088\d{12})/gi,
        captureGroup: 1,
      },
      {
        category: 'cn_social_pay',
        source: 'rule',
        pattern:
          /(?:微博|抖音|小红书|B站|哔哩哔哩|快手)(?:号|账号|昵称|ID)?\s*[:：]?\s*([A-Za-z0-9_.\u4e00-\u9fff-]{2,24})/gi,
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

  // Group D: Judicial, Invoice, Corporate & IP Identifiers
  {
    id: 'cn_case_no',
    groupId: 'china_business',
    label: '司法案号',
    description: '法院及仲裁机构标准案号，如（2025）京0105民初1234号',
    placeholderPrefix: '案号',
    defaultEnabled: true,
    color: 'violet',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_case_no',
        source: 'strong_rule',
        pattern:
          /[（(]\d{4}[）)][\u4e00-\u9fff]{1,6}(?:\d{0,4}|[\u4e00-\u9fff]{0,4})[民刑行执赔知破委仲调管认财督保诉再终初核抗申监特恢异]{1,3}\d{1,8}号/g,
      },
    ],
  },
  {
    id: 'cn_doc_no',
    groupId: 'china_business',
    label: '公文发文字号',
    description: '党政机关、监管机构及国企公文发文字号，如国发〔2025〕1号',
    placeholderPrefix: '文号',
    defaultEnabled: true,
    color: 'violet',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_doc_no',
        source: 'rule',
        pattern: /[\u4e00-\u9fffA-Za-z]{2,12}[〔\[（(](?:19|20)\d{2}[〕\]）)]\d{1,6}号/g,
        trimMatch: trimCnDocNoLeadingPrefix,
        validator: (val) => !JUDICIAL_CAUSE_CHARS_RE.test(val) && DOC_NO_MARKER_RE.test(val),
      },
    ],
  },
  {
    id: 'cn_invoice',
    groupId: 'china_business',
    label: '发票代码与号码',
    description: '结合发票上下文匹配 20 位数电票号码及 10/12 位发票代码、8 位发票号码',
    placeholderPrefix: '发票',
    defaultEnabled: true,
    color: 'amber',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_invoice',
        source: 'rule',
        pattern: /(?:数电票号|全电发票号|发票号码|电子发票号)\s*[:：]?\s*(\d{20})(?!\d)/g,
        captureGroup: 1,
      },
      {
        category: 'cn_invoice',
        source: 'rule',
        pattern: /(?:发票代码|发票号码|发票号)\s*[:：]?\s*(\d{8}|\d{10}|\d{12})(?!\d)/g,
        captureGroup: 1,
      },
    ],
  },
  {
    id: 'cn_contract_no',
    groupId: 'china_business',
    label: '合同与业务编号',
    description: '结合合同/协议/订单/客户/保单/项目编号上下文识别含数字编号串',
    placeholderPrefix: '编号',
    defaultEnabled: true,
    color: 'cyan',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_contract_no',
        source: 'rule',
        pattern:
          /(?:合同编号|合同号|协议编号|协议号|订单编号|订单号|客户编号|客户号|保单号|保单编号|项目编号)\s*[:：]?\s*([A-Za-z0-9][A-Za-z0-9_-]{3,31})(?![A-Za-z0-9_-])/g,
        captureGroup: 1,
        validator: (val) => (val.match(/\d/g) ?? []).length >= 3,
      },
    ],
  },
  {
    id: 'cn_property_cert',
    groupId: 'china_business',
    label: '不动产权证书号',
    description: '全国统一不动产权证号及传统房产证号',
    placeholderPrefix: '产权证',
    defaultEnabled: true,
    color: 'blue',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_property_cert',
        source: 'strong_rule',
        pattern:
          /[\u4e00-\u9fff]{1,2}[（(]\d{4}[）)][\u4e00-\u9fff]{2,12}不动产(?:权|证明)第\s*\d{6,10}\s*号/g,
      },
      {
        category: 'cn_property_cert',
        source: 'rule',
        pattern:
          /(?:不动产权证号|产权证号|房产证号|房屋所有权证号)\s*[:：]?\s*([A-Za-z0-9\u4e00-\u9fff（）()-]{6,32})/g,
        captureGroup: 1,
        validator: (val) => (val.match(/\d/g) ?? []).length >= 4,
      },
    ],
  },
  {
    id: 'cn_biz_reg',
    groupId: 'china_business',
    label: '工商与组织机构代码',
    description: '旧版 9 位组织机构代码（GB 11714 校验）与 15 位工商注册号（Mod 11,10 校验）',
    placeholderPrefix: '企编',
    defaultEnabled: false,
    color: 'violet',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_biz_reg',
        source: 'strong_rule',
        pattern: /(?<![0-9A-Za-z])[0-9A-HJ-NP-RTUW-Y]{8}-[0-9X](?![0-9A-Za-z])/g,
        contextPattern: /组织机构代码|机构代码/i,
        contextWindow: 24,
        validator: (val) => isValidCnOrgCode(val),
      },
      {
        category: 'cn_biz_reg',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{15}(?!\d)/g,
        contextPattern: /工商注册号|营业执照(?:注册)?号|注册号/i,
        contextWindow: 24,
        validator: (val) => isValidCnBizRegNo(val),
      },
    ],
  },
  {
    id: 'cn_bank_license',
    groupId: 'china_business',
    label: '银行联行号与开户许可',
    description: '12 位 CNAPS 银行联行号及企业开户许可证核准号',
    placeholderPrefix: '银编',
    defaultEnabled: false,
    color: 'amber',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_bank_license',
        source: 'rule',
        pattern: /(?:联行号|清算行号|银联号|CNAPS)\s*[:：]?\s*(\d{12})(?!\d)/gi,
        captureGroup: 1,
      },
      {
        category: 'cn_bank_license',
        source: 'rule',
        pattern: /(?:开户许可证(?:核准)?号|核准号)\s*[:：]?\s*(J\d{13})(?!\d)/gi,
        captureGroup: 1,
      },
    ],
  },
  {
    id: 'cn_social_fund',
    groupId: 'china_business',
    label: '社保与公积金账号',
    description: '结合上下文识别社保卡/登记号与住房公积金账号',
    placeholderPrefix: '社公号',
    defaultEnabled: false,
    color: 'emerald',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_social_fund',
        source: 'rule',
        pattern:
          /(?:社保卡号|社会保障卡号|社保登记号|社保号|住房公积金账号|公积金账号|公积金账户)\s*[:：]?\s*([A-Za-z0-9]{6,22})(?![A-Za-z0-9])/g,
        captureGroup: 1,
        validator: (val) => (val.match(/\d/g) ?? []).length >= 6,
      },
    ],
  },
  {
    id: 'cn_medical_no',
    groupId: 'china_business',
    label: '病历与就诊号',
    description: '结合上下文识别病历号、住院号、门诊号、就诊号与医保卡号',
    placeholderPrefix: '病历号',
    defaultEnabled: false,
    color: 'rose',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_medical_no',
        source: 'rule',
        pattern:
          /(?:病历号|病例号|住院号|门诊号|就诊号|体检号|医保卡号|医疗保险号)\s*[:：]?\s*([A-Za-z0-9_-]{4,24})(?![A-Za-z0-9_-])/g,
        captureGroup: 1,
        validator: (val) => (val.match(/\d/g) ?? []).length >= 3,
      },
    ],
  },
  {
    id: 'cn_ip_no',
    groupId: 'china_business',
    label: '知识产权编号',
    description: '中国专利号（CNIPA 校验位）、软著登记号、作品著作权登记号与商标注册号',
    placeholderPrefix: '知产号',
    defaultEnabled: false,
    color: 'indigo',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'cn_ip_no',
        source: 'strong_rule',
        pattern: /(?<![0-9A-Za-z])(?:ZL)?(?:(?:19|20)\d{2}|[89]\d)[12389]\d{5,7}\.[\dX](?![0-9A-Za-z])/gi,
        validator: (val) => isValidCnPatentNo(val),
      },
      {
        category: 'cn_ip_no',
        source: 'strong_rule',
        pattern: /\b(?:19|20)\d{2}SR\d{5,8}\b/g,
      },
      {
        category: 'cn_ip_no',
        source: 'strong_rule',
        pattern: /国作登字[-—]\d{4}[-—][A-Z][-—]\d{5,10}/g,
      },
      {
        category: 'cn_ip_no',
        source: 'rule',
        pattern: /(?:商标注册号|商标号|软著证书号)\s*[:：]?\s*([A-Za-z0-9-]{6,20})/g,
        captureGroup: 1,
        validator: (val) => (val.match(/\d/g) ?? []).length >= 5,
      },
    ],
  },
];

const ZH_HEADER_KEYWORD_RULES: HeaderKeywordRuleSpec[] = [
  {
    pattern: /(香港身份证|hkid|港澳通行证|回乡证|台胞证)/i,
    policy: 'redact_column',
    category: 'cn_hk_tw_id',
  },
  {
    pattern: /(军官证|士兵证|警官证|驾驶证档案|驾驶证号)/i,
    policy: 'redact_column',
    category: 'cn_special_id',
  },
  {
    pattern: /(身份证|证件号|身份证号|id[\s_-]?card)/i,
    policy: 'redact_column',
    category: 'cn_id_card',
  },
  {
    pattern: /(cvv|cvc|cvn2|卡安全码|安全码)/i,
    policy: 'redact_column',
    category: 'card_security',
  },
  {
    pattern: /(社保卡|社保号|社保登记号|公积金)/i,
    policy: 'redact_column',
    category: 'cn_social_fund',
  },
  {
    pattern: /(病历号|病例号|住院号|门诊号|就诊号|医保卡号)/i,
    policy: 'redact_column',
    category: 'cn_medical_no',
  },
  {
    pattern: /(银行卡|卡号|收款账号|银行账号|bank[\s_-]?card|account[\s_-]?no)/i,
    policy: 'redact_column',
    category: 'bank_card',
  },
  {
    pattern: /(联行号|清算行号|开户许可证|cnaps)/i,
    policy: 'redact_column',
    category: 'cn_bank_license',
  },
  {
    pattern: /(swift|bic|银行代码)/i,
    policy: 'redact_column',
    category: 'swift_bic',
  },
  {
    pattern: /(统一社会信用代码|信用代码|纳税人识别号|uscc)/i,
    policy: 'redact_column',
    category: 'cn_uscc',
  },
  {
    pattern: /(组织机构代码|工商注册号|营业执照号|营业执照注册号)/i,
    policy: 'redact_column',
    category: 'cn_biz_reg',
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
    pattern: /(比特币|以太坊|钱包地址|crypto|wallet)/i,
    policy: 'redact_column',
    category: 'crypto',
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
    pattern: /(支付宝|微博|抖音|小红书|b站|快手)/i,
    policy: 'redact_column',
    category: 'cn_social_pay',
  },
  {
    pattern: /(车架号|车辆识别代?码|\bvin\b)/i,
    policy: 'redact_column',
    category: 'vin',
  },
  {
    pattern: /(车牌号|车牌)/i,
    policy: 'redact_column',
    category: 'cn_plate',
  },
  {
    pattern: /(案号|案件编号)/i,
    policy: 'redact_column',
    category: 'cn_case_no',
  },
  {
    pattern: /(发文字号|文号)/i,
    policy: 'redact_column',
    category: 'cn_doc_no',
  },
  {
    pattern: /(发票代码|发票号码|发票号)/i,
    policy: 'redact_column',
    category: 'cn_invoice',
  },
  {
    pattern: /(合同编号|合同号|协议编号|订单编号|订单号|客户编号|保单号)/i,
    policy: 'redact_column',
    category: 'cn_contract_no',
  },
  {
    pattern: /(不动产权|产权证|房产证)/i,
    policy: 'redact_column',
    category: 'cn_property_cert',
  },
  {
    pattern: /(社保卡|社保号|社保登记号|公积金)/i,
    policy: 'redact_column',
    category: 'cn_social_fund',
  },
  {
    pattern: /(病历号|病例号|住院号|门诊号|就诊号|医保卡号)/i,
    policy: 'redact_column',
    category: 'cn_medical_no',
  },
  {
    pattern: /(专利号|软著|著作权|商标号|商标注册号)/i,
    policy: 'redact_column',
    category: 'cn_ip_no',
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
    pattern: /(出生日期|出生年月|生日|\bdob\b)/i,
    policy: 'redact_column',
    category: 'dob',
  },
  {
    pattern: /(入职日期|离职日期|签订日期|日期|时间)/i,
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
联系人：张伟，手机 138-0013-8000，微信：zhangwei_dev，QQ：520085583
邮箱：zhangwei@xingchen.cn，身份证号：11010519491231002X，出生日期：1990-05-12
银行卡：4532 0151 1283 0366（CVV2：222，有效期：08/29），车牌：京A·88888
合同编号：HT-2026-0012，案号：（2025）京0105民初1234号
测试密钥：sk-proj-1234567890abcdefghijklmnop`,
  },
};
