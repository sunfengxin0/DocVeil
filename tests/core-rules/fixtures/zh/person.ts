import type { RuleTestSuite } from '../../schema';

export const zhPersonSuite: RuleTestSuite = {
  categoryId: 'person',
  pack: 'zh',
  title: 'Chinese Person Name (人员姓名 / NER + 表头推断)',
  detectionMode: 'ner_only',
  positives: [
    {
      name: 'procurement tender contact & evaluation committee prose',
      source: '政府采购公开招标公告与中标结果公示文本',
      text: '项目联系人：张明远，采购人代表：陈建华，评审专家成员包括李婉清与周志强。',
      expected: ['张明远', '陈建华', '李婉清', '周志强'],
    },
    {
      name: 'civil court judgment parties & counsel alongside deterministic case number',
      source: '人民法院民事判决书当事人栏文本样式',
      text: '原告委托诉讼代理人：王晓东，被告法定代表人：赵丽敏，案号：（2025）京0105民初1234号。',
      expected: ['王晓东', '赵丽敏'],
    },
    {
      name: 'mixed Chinese & English personal names in bilingual employment contract',
      source: '涉外企业劳动合同签署页',
      text: '甲方授权代表：林思琪，乙方员工：Alice Johnson（中文名：刘亚莉）。',
      expected: ['林思琪', 'Alice Johnson', '刘亚莉'],
    },
    {
      name: 'hospital discharge attending physician & patient name',
      source: '住院出院记录摘要模板',
      text: '患者姓名：孙志刚，主治医师：周文斌，住院号：ZY20260418001。',
      expected: ['孙志刚', '周文斌'],
    },
  ],
  negatives: [
    {
      name: 'contract boilerplate roles & generic titles yield zero regex false positives',
      source: '标准商事合同通用条款',
      text: '甲方、乙方、丙方及法定代表人、联系人、经办人应当依据本协议履行保密义务。',
      reason: 'person relies exclusively on local NER and never triggers deterministic regex hits.',
    },
    {
      name: 'technical prose containing common surname characters without NER',
      source: '软件系统需求说明书',
      text: '张量计算模块与李代数优化算法在王牌服务中周转运行，赵氏架构仅作历史参考。',
      reason: 'Deterministic rule engine must not guess names from surname characters.',
    },
    {
      name: 'structured IDs and phone numbers do not leak into person category',
      source: '身份核验日志片段',
      text: '手机：13800138000，身份证：11010519491231002X，邮箱：zhangsan@xingchen.cn。',
      reason: 'Deterministic engine maps these to cn_mobile / cn_id_card / email, not person.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['B-name', 'I-NAME', 'PER', 'PERSON', 'SURNAME', 'GIVENNAME'],
      ignoredLabels: ['book', 'game', 'movie', 'position', 'S-scene', 'O', '[PAD]'],
      keptDetections: ['张明远', '李梅'],
      filteredOutDetections: [],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['姓名', '联系人', '法定代表人', '员工姓名'] },
  ],
};
