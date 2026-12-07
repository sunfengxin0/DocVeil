import type { DetectionSource, EntityCategory } from '@/types';
import {
  isValidChineseIdCard,
  isValidIban,
  isValidIpv4,
  isValidLuhn,
  isValidUsSsn,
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

const CN_ORG_GENERIC_STOPWORDS = new Set([
  '本公司', '贵公司', '该公司', '我公司', '你公司', '某公司', '母公司', '子公司',
  '分公司', '总公司', '关联公司', '项目公司', '合资公司', '目标公司', '上市公司',
  '科技公司', '有限公司', '股份有限公司', '有限责任公司', '集团公司', '保险公司',
  '证券公司', '基金公司', '物业公司', '物流公司', '快递公司', '航空公司', '广告公司',
  '咨询公司', '律所', '事务所', '研究院', '研究所', '设计院', '委员会', '人民政府',
]);

const CN_ORG_LEADING_TRIM =
  /^(?:(?:我是|你是|他是|她是|我们是|我在|他在|她在|任职于|就职于|毕业于|隶属于|属于|来自|位于|关于|委托|代表|联系|合作方|受托方|委托方|承租方|出租方|供应方|采购方|主办方|承办方|发包方|承包方|签署方|甲方|乙方|丙方|丁方|卖方|买方|客户|单位|机构|企业|公司|原告|被告|收件人|发件人|与|和|及|向|由|为|于|在|对|给|被|把|将|从|自|到|的|是)[:：\s]*)+/;

export interface RegexRuleSpec {
  category: EntityCategory;
  source: DetectionSource;
  pattern: RegExp;
  /** Optional capture group index (1-based) to redact only the value while preserving prefix */
  captureGroup?: number;
  /** Optional trimmer returning { trimLeft, trimRight } character counts to strip leading/trailing particles */
  trimMatch?: (value: string) => { trimLeft: number; trimRight: number };
  /** Optional context keywords required within +/- contextWindow chars */
  contextPattern?: RegExp;
  contextWindow?: number;
  validator?: (value: string, fullText: string, matchStart: number) => boolean;
}

const CN_PROVINCES = '京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼';

export const REGEX_RULES: RegexRuleSpec[] = [
  // ── Group A (Rule-assisted fallback for Organization & Street Address) ─────
  {
    category: 'organization',
    source: 'rule',
    pattern:
      /[\u4e00-\u9fffA-Za-z0-9·（）()]{2,26}(?:有限责任公司|股份有限公司|集团有限公司|科技有限公司|置地有限公司|投资有限公司|网络有限公司|信息技术有限公司|咨询有限公司|工程有限公司|建设有限公司|控股有限公司|有限公司|集团公司|集团|公司|银行|证券|基金|医院|法院|检察院|公安局|人民政府|委员会|研究院|研究所|设计院|律师事务所|会计师事务所|事务所|大学|学院)/g,
    trimMatch: (val) => {
      const m = val.match(CN_ORG_LEADING_TRIM);
      return { trimLeft: m ? m[0].length : 0, trimRight: 0 };
    },
    validator: (val) => {
      if (val.length < 3 || val.length > 32) return false;
      if (CN_ORG_GENERIC_STOPWORDS.has(val)) return false;
      return true;
    },
  },
  {
    category: 'organization',
    source: 'rule',
    pattern:
      /\b[A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,5}\s+(?:Inc\.?|LLC|Ltd\.?|Limited|Corp\.?|Corporation|Co\.?,?\s*Ltd\.?|GmbH|PLC|LLP|Group|Holdings)\b/g,
  },
  {
    category: 'address',
    source: 'rule',
    pattern:
      /[\u4e00-\u9fff]{2,8}(?:省|自治区|市)[\u4e00-\u9fff0-9]{1,12}(?:市|区|县|旗|镇|乡)?[\u4e00-\u9fff0-9]{2,20}(?:路|街|大道|大街|巷|弄|胡同|园区|广场|大厦|中心|小区|花园|公寓|村)\s*\d{0,5}(?:号|栋|幢|座|楼|单元|室)?(?:[0-9A-Za-z\-层室号栋座]{0,12})/g,
    validator: (val) => val.length >= 7,
  },

  // ── Group B: Universal & Secrets ───────────────────────────────────────────
  {
    category: 'email',
    source: 'rule',
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  },
  {
    category: 'bank_card',
    source: 'strong_rule',
    pattern: /(?<!\d)(?:\d[\s-]?){13,19}(?!\d)/g,
    validator: (val) => isValidLuhn(val),
  },
  {
    category: 'passport',
    source: 'rule',
    pattern: /\b(?:[EGDSP]\d{8}|E[A-Z]\d{7}|[A-Z]{1,2}\d{7,8})\b/gi,
    contextPattern: /护照|passport|pass\s*no/i,
    contextWindow: 24,
  },
  {
    category: 'network',
    source: 'rule',
    pattern: /https?:\/\/[^\s"'<>()[\]{}，。；：！？]+/gi,
  },
  {
    category: 'network',
    source: 'rule',
    pattern: /(?<![\dvV.])(?:\d{1,3}\.){3}\d{1,3}(?!\.\d|\d)/g,
    validator: (val, fullText, start) => {
      if (!isValidIpv4(val)) return false;
      const before = fullText.slice(Math.max(0, start - 10), start);
      if (/(?:ver|version|v)\s*$/i.test(before)) return false;
      return true;
    },
  },
  {
    category: 'secret',
    source: 'rule',
    pattern:
      /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
  },
  {
    category: 'secret',
    source: 'rule',
    pattern: /(?:Bearer\s+|(?:api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["']?)([A-Za-z0-9._-]{12,})/gi,
    captureGroup: 1,
  },
  {
    category: 'amount',
    source: 'rule',
    pattern:
      /(?:[¥￥$€£]\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s*(?:万|亿|k|K|M|B))?|\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*(?:万元|亿元|人民币元|美元|欧元|英镑|元|USD|EUR|GBP|CNY|RMB)\b)/g,
  },

  // ── Group C: Mainland China ────────────────────────────────────────────────
  {
    category: 'cn_mobile',
    source: 'rule',
    pattern: /(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g,
  },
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
  {
    category: 'cn_uscc',
    source: 'strong_rule',
    pattern: /(?<![0-9A-Za-z])[0-9A-HJ-NPQRTUWXY]{18}(?![0-9A-Za-z])/g,
    validator: (val) => isValidUscc(val),
  },
  {
    category: 'wechat',
    source: 'rule',
    pattern: /(?:微信(?:号)?|VX|WeChat|wx)\s*[:：]?\s*([A-Za-z][A-Za-z0-9_-]{5,19})/gi,
    captureGroup: 1,
  },
  {
    category: 'qq',
    source: 'rule',
    pattern: /(?:QQ(?:号)?|企鹅号)\s*[:：]?\s*([1-9]\d{4,10})(?!\d)/gi,
    captureGroup: 1,
  },
  {
    category: 'cn_plate',
    source: 'rule',
    pattern: new RegExp(
      `[${CN_PROVINCES}][A-Z][·•\\s]?[A-HJ-NP-Z0-9]{4,5}[A-HJ-NP-Z0-9挂学警港澳](?![A-Za-z0-9])`,
      'g',
    ),
  },
  {
    category: 'cn_landline',
    source: 'rule',
    pattern: /(?<!\d)0\d{2,3}[-\s]\d{7,8}(?:-\d{1,5})?(?!\d)/g,
  },
  {
    category: 'cn_postcode',
    source: 'rule',
    pattern: /(?<!\d)\d{6}(?!\d)/g,
    contextPattern: /邮编|邮政编码|postcode|zip/i,
    contextWindow: 20,
  },

  // ── Group D: International / US & EU ───────────────────────────────────────
  {
    category: 'intl_phone',
    source: 'rule',
    pattern:
      /(?<!\d)(?:\+(?!86\b)\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\(\d{3}\)\s?\d{3}[-\s]\d{4})(?!\d)/g,
  },
  {
    category: 'us_ssn',
    source: 'rule',
    pattern: /(?<!\d)\d{3}-\d{2}-\d{4}(?!\d)/g,
    validator: (val) => isValidUsSsn(val),
  },
  {
    category: 'us_ssn',
    source: 'rule',
    pattern: /(?<!\d)\d{9}(?!\d)/g,
    contextPattern: /\b(?:SSN|ITIN|Social\s+Security)\b/i,
    contextWindow: 24,
    validator: (val) => isValidUsSsn(val),
  },
  {
    category: 'iban',
    source: 'strong_rule',
    pattern: /\b[A-Z]{2}\d{2}(?:[\s]?[A-Z0-9]{4}){2,7}(?:[\s]?[A-Z0-9]{1,4})?\b/g,
    validator: (val) => isValidIban(val),
  },
  {
    category: 'tax_id',
    source: 'rule',
    pattern: /\b(?:\d{2}-\d{7}|(?:DE|FR|GB|IT|ES|NL|BE|AT|PL|SE)[A-Z0-9]{8,12})\b/g,
    contextPattern: /\b(?:EIN|VAT|TIN|Tax\s*ID|税号)\b/i,
    contextWindow: 24,
  },
];
