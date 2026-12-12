import type { RuleTestSuite } from '../../schema';

export const vinSuite: RuleTestSuite = {
  categoryId: 'vin',
  pack: 'both',
  title: 'Vehicle Identification Number (车架号 VIN)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'NHTSA & ISO 3779 official valid North American VINs (standalone strong_rule)',
      source: 'NHTSA Official VIN Specification & Check Digit Examples',
      text: 'Recall vehicles inspected: 1HGCM82633A004352 (Honda Accord) and 1M8GDM9AXKP042788 (check digit X).',
      expected: ['1HGCM82633A004352', '1M8GDM9AXKP042788'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Chinese vehicle insurance /二手车登记表 valid VINs',
      source: '机动车行驶证与商业车险保单示例',
      text: '被保险车辆车架号：1FA6P8CF9H5300001，备用评估车辆识别代码：JH4KA7656NC000462。',
      expected: ['1FA6P8CF9H5300001', 'JH4KA7656NC000462'],
      pack: 'zh',
      expectedSource: 'strong_rule',
    },
    {
      name: 'European/non-NA VIN without ISO 3779 check digit matched via context fallback',
      source: 'European Fleet Registration Certificate (EU CoC)',
      text: 'Fleet Vehicle Identification: WVWZZZ1JZ3W386752 registered in Berlin.',
      expected: ['WVWZZZ1JZ3W386752'],
      pack: 'en',
      expectedSource: 'rule',
    },
    {
      name: 'Chinese context fallback for non-check-digit European VIN',
      source: '进口车辆海关报关单与车损定损单',
      text: '涉案德系进口车车架号：WBA3A5C50CF256987（无北美校验位格式）。',
      expected: ['WBA3A5C50CF256987'],
      pack: 'zh',
      expectedSource: 'rule',
    },
  ],
  negatives: [
    {
      name: '17-character English words and pure 17-digit numbers',
      source: 'General Technical Prose & Numeric IDs',
      text: 'INTERNATIONALIZED and 12345678901234567 appear near VIN documentation.',
      reason: 'hasVinCharacterMix requires at least 1 letter and at least 4 digits.',
    },
    {
      name: '17-char strings containing forbidden letters I, O, or Q',
      source: 'Part Numbers & Logistics Tracking Codes',
      text: 'VIN: 1HGCM82633I004352, Asset: 1HGCM82633O004352, Batch: 1HGCM82633Q004352.',
      reason: 'ISO 3779 forbids letters I, O, Q in VINs.',
    },
    {
      name: 'invalid check digit without VIN context',
      source: 'Hardware Serial Number Table',
      text: 'Board serial 1HGCM82634A004352 failed manufacturing QA.',
      reason: 'Fails ISO 3779 check digit (3 != 4) and has no VIN context for fallback.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['车架号', 'VIN'] },
    { pack: 'en', headers: ['VIN', 'Vehicle ID'] },
  ],
};
