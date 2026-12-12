import type { RuleTestSuite } from '../../schema';

export const cnMedicalNoSuite: RuleTestSuite = {
  categoryId: 'cn_medical_no',
  pack: 'zh',
  title: 'Medical Record, Inpatient & Health Insurance ID (病历与就诊号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'tertiary hospital inpatient discharge summary (住院号/病历号/门诊号)',
      source: '三甲医院住院出院小结脱敏模板',
      text: '患者 住院号：ZY20260418001，门诊 病历号：BL-2026-0912，复诊 门诊号：MZ_998811。',
      expected: ['ZY20260418001', 'BL-2026-0912', 'MZ_998811'],
    },
    {
      name: 'physical exam, clinic visit & medical insurance card numbers',
      source: '体检中心报告单与医保结算单',
      text: '体检号：TJ20260088，就诊号：JZ-776655，医保卡号：YB8899001122。',
      expected: ['TJ20260088', 'JZ-776655', 'YB8899001122'],
    },
    {
      name: 'common typo variant 病例号 and 医疗保险号',
      source: '商业健康险理赔材料清单',
      text: '被保险人 病例号：20260314009，城镇职工 医疗保险号：MI-310101-8899。',
      expected: ['20260314009', 'MI-310101-8899'],
    },
    {
      name: '4-char short inpatient ID containing 3 digits (minimum boundary)',
      source: '急诊留观登记记录',
      text: '急诊 就诊号：E102 正在输液观察。',
      expected: ['E102'],
    },
  ],
  negatives: [
    {
      name: 'status notes or alphanumeric words with fewer than 3 digits',
      source: '门诊分诊台备注文本',
      text: '病历号：已归档，住院号：待分配，体检号：VIP-12，医保卡号：NONE。',
      reason: 'Validator enforces at least 3 digit characters.',
    },
    {
      name: 'bare medical-style IDs without 病历/住院/门诊/就诊/体检/医保 prefix',
      source: '软件版本与项目工单编号',
      text: '发布批次 BL-2026-0912，任务单号 ZY20260418001。',
      reason: 'Requires explicit medical context label.',
    },
    {
      name: 'tokens shorter than 4 chars',
      source: '短编号输入',
      text: '门诊号：123，病历号：A12。',
      reason: 'Capture group requires 4..24 characters.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['MEDICAL_RECORD_NUMBER', 'MRN'],
      keptDetections: ['BL-2026-0912'],
      filteredOutDetections: ['待定'],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['病历号', '住院号', '医保卡号'] },
  ],
};
