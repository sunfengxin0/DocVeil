import type { RuleTestSuite } from '../../schema';

export const cnIpNoSuite: RuleTestSuite = {
  categoryId: 'cn_ip_no',
  pack: 'zh',
  title: 'China Intellectual Property Numbers (知识产权编号: 专利/软著/著作权/商标)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'CNIPA post-2003 13-char patent numbers (ZL & non-ZL, numeric & X check digit)',
      source: '国家知识产权局专利授权公告及上海知产法院判决书样式',
      text: '原告享有发明专利 ZL202310123456.6（发明）及实用新型专利 202120000001.1，另涉案外观设计申请号 202230123456.2。',
      expected: ['ZL202310123456.6', '202120000001.1', '202230123456.2'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'CNIPA legacy pre-2003 9-char patent numbers (YYTNNNNN.C)',
      source: '历史专利权属登记簿',
      text: '早期基础专利号 ZL99100001.3 与 98212345.0 均已届满。',
      expected: ['ZL99100001.3', '98212345.0'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Computer Software Copyright (YYYYSR...) & Works Copyright (国作登字)',
      source: '中国版权保护中心软件著作权及作品著作权登记公告',
      text: '高企申报核心软著登记号：2025SR123456、2026SR0123456，美术作品著作权：国作登字-2025-A-00123456。',
      expected: ['2025SR123456', '2026SR0123456', '国作登字-2025-A-00123456'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Trademark registration & software copyright certificate numbers (context rule)',
      source: '品牌授权协议及知产质押融资清单',
      text: '许可使用 商标注册号：67890123，关联 商标号：TM-2024-88991，软著证书号：12345678。',
      expected: ['67890123', 'TM-2024-88991', '12345678'],
      expectedSource: 'rule',
    },
  ],
  negatives: [
    {
      name: 'patent numbers failing CNIPA weighted Mod-11 check digit',
      source: '专利号录入错误校验测试',
      text: '错误专利号：ZL202310123456.5、202120000001.9、ZL99100001.1。',
      reason: 'isValidCnPatentNo enforces weighted Mod-11 check digit after decimal point.',
    },
    {
      name: 'patent-like numbers with invalid patent type code (4/5/6/7) or missing check digit',
      source: '非标准编号测试',
      text: '无效类型：ZL202340123456.6，无校验位：ZL202310123456。',
      reason: '5th digit (or 3rd in legacy) must be in [12389] and include .checkDigit.',
    },
    {
      name: 'trademark labels with fewer than 5 digits or bare SR codes without 4-digit year',
      source: '品牌说明与型号文本',
      text: '商标号：BRAND12，型号 25SR123456。',
      reason: 'Trademark validator requires >= 5 digits; SR requires 4-digit year (19xx/20xx).',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['专利号', '软著登记号', '商标注册号'] },
  ],
};
