import type { RuleTestSuite } from '../../schema';

export const cnCaseNoSuite: RuleTestSuite = {
  categoryId: 'cn_case_no',
  pack: 'zh',
  title: 'Judicial & Arbitration Case Number (司法案号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Shanghai IP Court & Beijing civil first-instance judgments (公开裁判文书案号)',
      source: '中国裁判文书网公开案例 (2021)沪73知民初614号 等样式',
      text: '参见上海知识产权法院(2021)沪73知民初614号民事判决书，以及北京市朝阳区人民法院（2025）京0105民初1234号裁定。',
      expected: ['(2021)沪73知民初614号', '（2025）京0105民初1234号'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Supreme People’s Court & appellate criminal / enforcement / bankruptcy cases',
      source: '最高人民法院及中级法院典型裁判文书案号',
      text: '最高法再审案号（2024）最高法民再128号，二审刑事案号（2023）粤03刑终456号，执行恢复案号（2025）沪01执恢88号，破产案号（2024）浙01破12号。',
      expected: [
        '（2024）最高法民再128号',
        '（2023）粤03刑终456号',
        '（2025）沪01执恢88号',
        '（2024）浙01破12号',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'administrative litigation & property preservation cases',
      source: '行政诉讼及财产保全法律文书',
      text: '行政一审（2025）京01行初99号，诉前保全（2026）苏05财保21号，国家赔偿（2023）川01委赔3号。',
      expected: [
        '（2025）京01行初99号',
        '（2026）苏05财保21号',
        '（2023）川01委赔3号',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'wins priority against cn_doc_no when case number appears in legal notices',
      source: '律师函及诉讼告知书',
      text: '针对贵司涉诉案件（2025）粤0304民初5678号，请按期提交答辩状。',
      expected: ['（2025）粤0304民初5678号'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'State Council & ministry official document numbers (handled by cn_doc_no)',
      source: '国务院公报及部委发文字号',
      text: '依据国发〔2025〕1号、发改办财金〔2018〕277号、发改价格〔2011〕534号文件执行。',
      reason: 'Uses 〔〕 hexagonal brackets and administrative markers, not judicial court code + cause.',
    },
    {
      name: 'ordinary corporate notice or product batch numbers with parentheses',
      source: '企业内部管理制度文档',
      text: '参考（2025）内部第1号通告及（2026）科研立项12号决议。',
      reason: 'Does not match judicial cause characters + sequential digit suffix.',
    },
    {
      name: 'non-4-digit year or missing trailing 号',
      source: '异常案号文本',
      text: '（25）京0105民初1234号，（2025）京0105民初1234。',
      reason: 'Requires 4-digit year in parentheses and trailing 号.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['案号', '案件编号'] },
  ],
};
