import type { RuleTestSuite } from '../../schema';

export const cnDocNoSuite: RuleTestSuite = {
  categoryId: 'cn_doc_no',
  pack: 'zh',
  title: 'Official Document Issuance Number (公文发文字号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'State Council & NDRC public policy document numbers (国务院及部委公开文件)',
      source: '国务院国发〔2015〕33号、发改办财金〔2018〕277号、发改价格〔2011〕534号',
      text: '根据国发〔2015〕33号、发改办财金〔2018〕277号及发改价格〔2011〕534号有关收费标准规定执行。',
      expected: ['国发〔2015〕33号', '发改办财金〔2018〕277号', '发改价格〔2011〕534号'],
    },
    {
      name: 'provincial & municipal regulatory normative documents (沪人社规/京政发/粤财税)',
      source: '地方政府规范性文件汇编',
      text: '参照沪人社规〔2024〕12号、京政发〔2025〕8号、粤财税函〔2026〕105号通知精神落实。',
      expected: ['沪人社规〔2024〕12号', '京政发〔2025〕8号', '粤财税函〔2026〕105号'],
    },
    {
      name: 'square-bracket & alphanumeric corporate / financial regulator letters',
      source: '金融监管批复与国企红头文件',
      text: '监管批复：银保监复[2023]45号，税务公告：税总函（2024）19号，内部请示：中建字〔2025〕102号。',
      expected: ['银保监复[2023]45号', '税总函（2024）19号', '中建字〔2025〕102号'],
    },
    {
      name: 'Ministry of Justice / local bureau order & announcement numbers',
      source: '行政许可及处罚决定书文号',
      text: '决定书文号：京市监罚字〔2025〕308号，备案通知：工信部批〔2024〕77号。',
      expected: ['京市监罚字〔2025〕308号', '工信部批〔2024〕77号'],
    },
  ],
  negatives: [
    {
      name: 'generic company / meeting round-bracket labels without 〔〕/[] or agency marker',
      source: '一般商务通知文本',
      text: '参照公司(2025)第1号文件与部门（2026）第12号纪要办理。',
      reason: 'Validator rejects round-bracket strings lacking official doc agency markers.',
    },
    {
      name: 'judicial case numbers (excluded by JUDICIAL_CAUSE_CHARS_RE)',
      source: '裁判文书案号',
      text: '判决案号：沪知民初〔2024〕12号、（2025）京0105民初1234号。',
      reason: 'Validator excludes strings containing judicial cause characters like 民/刑/初.',
    },
    {
      name: 'invalid year (outside 19xx/20xx) or missing trailing 号',
      source: '错误公文格式样本',
      text: '国发〔1895〕1号、国发〔2025〕12。',
      reason: 'Year must be 19xx or 20xx and end with 号.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['发文字号', '文号'] },
  ],
};
