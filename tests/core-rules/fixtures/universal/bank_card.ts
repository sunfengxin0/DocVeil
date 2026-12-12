import type { RuleTestSuite } from '../../schema';

export const bankCardSuite: RuleTestSuite = {
  categoryId: 'bank_card',
  pack: 'both',
  title: 'Payment Card Number (银行卡号 / Luhn)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'PCI-DSS / payment gateway Visa & Mastercard test card numbers with spaces',
      source: 'Stripe / Payment Gateway Official Test Card Documentation',
      text: 'Primary Settlement Card: 4532 0151 1283 0366\nBackup Corporate Mastercard: 5500 0000 0000 0004',
      expected: ['4532 0151 1283 0366', '5500 0000 0000 0004'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'hyphenated American Express 15-digit & Discover 16-digit test cards',
      source: 'Payment Processor Sandbox Reference',
      text: 'Corporate Amex: 3782-822463-10005 and Discover Card: 6011-1111-1111-1117 are authorized for travel expenses.',
      expected: ['3782-822463-10005', '6011-1111-1111-1117'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Chinese UnionPay 19-digit debit card in supplier reimbursement memo',
      source: '企业差旅报销及银企直连结算单示例',
      text: '收款人：王某某，收款银行卡号：6222020200112233446，开户行：中国工商银行北京分行营业部。',
      expected: ['6222020200112233446'],
      expectedSource: 'strong_rule',
    },
    {
      name: '13-digit legacy Visa test card in financial audit log',
      source: 'Legacy Cardholder Audit Trail Excerpt',
      text: 'Legacy card entry reconciled: 4111111111119 (13-digit Visa format, status active).',
      expected: ['4111111111119'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'cards failing Luhn check digit (off-by-one last digit)',
      source: 'Corrupted Settlement CSV Row',
      text: 'Rejected card entries: 4532 0151 1283 0367 and 6222020200112233448 and 3782-822463-10006.',
      reason: 'All numbers fail standard Luhn Mod-10 checksum.',
    },
    {
      name: 'all-identical digits (0000... / 1111...)',
      source: 'Placeholder Form Input',
      text: 'Placeholder PAN values: 0000000000000000, 1111111111111111, 2222-2222-2222-2222.',
      reason: 'isValidLuhn explicitly rejects all-identical digit strings.',
    },
    {
      name: '20-digit Chinese e-invoice number and 12-digit CNAPS routing number',
      source: '国家税务总局数电票公告及人行联行号文本',
      text: '数电票发票号码：26440120260000000123，清算联行号：102100000021，统计流水：123456789012。',
      reason: '12 digits is under 13..19 length; 20 digits exceeds max 19 length with boundary guard.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['CREDIT_CARD', 'CREDIT_DEBIT_CARD', 'BANK_CARD'],
      keptDetections: ['4532015112830366'],
      filteredOutDetections: ['123456'],
    },
    en: {
      acceptedLabels: ['CREDIT_CARD', 'CREDIT_DEBIT_CARD', 'BANK_CARD'],
      keptDetections: ['4532 0151 1283 0366'],
      filteredOutDetections: ['12345'],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['银行卡号', '收款账号'] },
    { pack: 'en', headers: ['Payment Card', 'Credit Card', 'Bank Card'] },
  ],
};
