import type { RuleTestSuite } from '../../schema';

export const cnSocialFundSuite: RuleTestSuite = {
  categoryId: 'cn_social_fund',
  pack: 'zh',
  title: 'Social Security & Housing Provident Fund Account (社保与公积金账号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'housing provident fund personal & employer accounts (住房公积金账号)',
      source: '住房公积金缴存证明及企业人事代缴清册',
      text: '个人 住房公积金账号：102938475612，配偶 公积金账户：220192837465，单位 公积金账号：010889900112。',
      expected: ['102938475612', '220192837465', '010889900112'],
    },
    {
      name: '9-char Social Security Card numbers (社保卡号) & registration IDs',
      source: '人社局参保人员社会保障卡领用登记表',
      text: '参保人 社保卡号：A12345678，省直单位 社保登记号：330100998877。',
      expected: ['A12345678', '330100998877'],
    },
    {
      name: 'Social Security account & 社会保障卡号 in HR separation certificate',
      source: '员工离职减员及社保转移接续证明',
      text: '已办理减员，个人 社保号：10029384756，原 社会保障卡号：B99887766。',
      expected: ['10029384756', 'B99887766'],
    },
    {
      name: '18-digit social security card number (isolated check; shadowed by cn_id_card in full pack)',
      source: '社保卡号与身份证号同号场景',
      text: '参保人 社保卡号：11010519491231002X。',
      expected: ['11010519491231002X'],
      isolated: true,
    },
  ],
  negatives: [
    {
      name: 'status words or codes with fewer than 6 digits',
      source: 'HR 入职待办清单',
      text: '社保卡号：待制卡，公积金账号：未开户，社保号：EMP12345。',
      reason: 'Validator requires at least 6 digits in captured account value.',
    },
    {
      name: 'bare account numbers without social security / housing fund prefix',
      source: '普通编号列表',
      text: '流水号：102938475612，卡片序列号：A12345678。',
      reason: 'Requires explicit 社保/社会保障/公积金 prefix.',
    },
    {
      name: 'values shorter than 6 characters',
      source: '短编号输入',
      text: '社保号：12345，公积金账号：98765。',
      reason: 'Capture group enforces 6..22 characters.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['社保卡号', '公积金账号'] },
  ],
};
