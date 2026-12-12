import type { RuleTestSuite } from '../../schema';

export const cardSecuritySuite: RuleTestSuite = {
  categoryId: 'card_security',
  pack: 'both',
  title: 'Card CVV & Expiry (卡安全码与有效期)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'cardholder verification codes with overlapping CVV2/CVN2 prefixes',
      source: 'Payment Authorization Payload & Support Ticket',
      text: 'Authorization check -> CVV2: 222, Backup CVC: 847, Amex CID=4912, UnionPay CVN2#309.',
      expected: ['222', '847', '4912', '309'],
      expectedSource: 'rule',
    },
    {
      name: 'Chinese payment settlement note with 安全码 / 校验码 / 有效期至',
      source: '外币信用卡离线授权单模板',
      text: '持卡人授权信息：安全码：735，卡验证码: 4189，有效期至：08/29。',
      expected: ['735', '4189', '08/29'],
      expectedSource: 'rule',
      pack: 'zh',
    },
    {
      name: 'English expiration date variants (Expiry Date, Valid Thru, Exp)',
      source: 'Corporate Expense Card Onboarding Form',
      text: 'Card metadata: Expiry Date: 11/2028, Valid Thru: 03-27, Exp=01/30.',
      expected: ['11/2028', '03-27', '01/30'],
      expectedSource: 'rule',
    },
    {
      name: 'CSC security code with equals sign alongside billing address',
      source: 'PCI Log Sanitization Regression Sample',
      text: 'Billing payload field CSC=914 and expiration=12/2027 submitted during checkout.',
      expected: ['914', '12/2027'],
      expectedSource: 'rule',
    },
  ],
  negatives: [
    {
      name: 'bare 3-4 digit numbers and MM/YY fractions without card context',
      source: 'Warehouse Inventory & Academic Grading Sheet',
      text: 'Item code 222, batch 4912, completion ratio 08/29, page 12/28 of report.',
      reason: 'Requires explicit CVV/CVC/CID/CSC/安全码 or Expiry/Valid Thru/有效期 prefix.',
    },
    {
      name: 'invalid expiry month outside 01..12',
      source: 'Malformed Card Payload',
      text: 'Exp: 13/29, Valid Thru: 00/28, 有效期：19/2027.',
      reason: 'Month capture rejects 00 and 13..99.',
    },
    {
      name: 'CVV code with only 2 digits or 5+ digits',
      source: 'Non-card Numeric Codes',
      text: 'CVV: 12, CVC: 12345, 安全码：987654.',
      reason: 'CVV requires exactly 3 or 4 digits.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['CVV', '卡安全码'] },
    { pack: 'en', headers: ['CVV', 'Card Expiry'] },
  ],
};
