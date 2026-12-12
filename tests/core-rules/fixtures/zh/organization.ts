import type { RuleTestSuite } from '../../schema';

export const zhOrganizationSuite: RuleTestSuite = {
  categoryId: 'organization',
  pack: 'zh',
  title: 'Organization (公司与机构 / 英文后缀兜底 + NER)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'bilingual Sino-foreign joint venture agreement with English corporate suffixes',
      source: '中外合资经营合同与跨国采购清单',
      text: '境外合作方为 Acme Global LLC 与 Northwind Trading Co., Ltd.，技术许可方为 Horizon Robotics Inc.。',
      expected: ['Acme Global LLC', 'Northwind Trading Co., Ltd.', 'Horizon Robotics Inc.'],
    },
    {
      name: 'English Ltd. / Corp. / Limited entities embedded inside Chinese punctuation',
      source: '港交所及海外供应商公告中文摘要',
      text: '本次承销商包括 Pacific Securities Ltd.、Apex Ventures Corp.，以及托管机构 Zenith Holdings Limited！',
      expected: ['Pacific Securities Ltd.', 'Apex Ventures Corp.', 'Zenith Holdings Limited'],
    },
    {
      name: 'Chinese corporate & government prose leaves Chinese org names to NER without regex over-matching',
      source: '国务院通知及政府采购招标公告正文',
      text: '北京市政务服务局委托中经国际招标有限公司与 CloudBridge Systems Inc. 联合开展系统评估。',
      expected: ['CloudBridge Systems Inc.'],
    },
    {
      name: 'multi-word uppercase English partner names at end of line or before period',
      source: '涉外知识产权许可协议',
      text: '授权方：Silver Lake Technology Ltd.\n被授权方：Summit Data Corp.',
      expected: ['Silver Lake Technology Ltd.', 'Summit Data Corp.'],
    },
  ],
  negatives: [
    {
      name: 'pure Chinese legal clauses without English corporate suffixes',
      source: '最高法司法解释及行政公告文本',
      text: '第四条 任意一方有权每季度发起一次合规抽检，抽检结果应报送主管机关备案。',
      reason: 'Chinese organization names are delegated to CLUENER2020 NER.',
    },
    {
      name: 'lowercase English words preceding Ltd. / Inc. or corporate terms in prose',
      source: '英文技术文档中文译注',
      text: 'This is a limited liability arrangement and incorporated into the standard library.',
      reason: 'Regex requires Title-Case English company name before legal suffix.',
    },
    {
      name: 'single-letter or non-suffix acronyms',
      source: '企业缩略语说明',
      text: '核心组件采用 API 与 SDK 架构，支持 SSO 登录。',
      reason: 'Does not contain any corporate legal suffix.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['B-company', 'I-company', 'government', 'ORG', 'ORGANIZATION', 'INSTITUTION'],
      ignoredLabels: ['position', 'scenic'],
      keptDetections: ['北京星辰科技有限公司', '北京市发展和改革委员会'],
      filteredOutDetections: [],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['公司名称', '用人单位名称', '供应商'] },
  ],
};
