import type { RuleTestSuite } from '../../schema';

export const passportSuite: RuleTestSuite = {
  categoryId: 'passport',
  pack: 'both',
  title: 'Passport Number (护照号)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Chinese diplomatic, service, and ordinary e-passport numbers',
      source: '出入境涉外商务邀请函与差旅备案表',
      text: '外方代表与中方团组成员护照信息：中国普通电子护照号：E12345678，新式双字母护照：EA9876543，公务护照：P76543210。',
      expected: ['E12345678', 'EA9876543', 'P76543210'],
      pack: 'zh',
    },
    {
      name: 'international airline PNR & visa application passport numbers',
      source: 'ICAO Document 9303 & Airline Passenger Manifest Excerpt',
      text: 'Passenger 1 Passport No.: A12345678 (DE), Passenger 2 Passport: AB1234567 (FR), Pass No. G87654321.',
      expected: ['A12345678', 'AB1234567', 'G87654321'],
    },
    {
      name: 'Chinese visa & hotel check-in registration context',
      source: '涉外酒店登记单及签证函件',
      text: '住客登记：所持有效护照号码为 S23456789，另同行人员护照 D11223344 已核验原件。',
      expected: ['S23456789', 'D11223344'],
      pack: 'zh',
    },
    {
      name: 'cross-border KYC check with Pass No prefix',
      source: 'Cross-border AML/KYC Verification Record',
      text: 'Applicant identity verified using Passport K90817263; secondary document Pass No: C4455667.',
      expected: ['K90817263', 'C4455667'],
      pack: 'en',
    },
  ],
  negatives: [
    {
      name: 'work orders, flight numbers, and model SKUs without passport context',
      source: 'IT Service Desk & Warehouse Manifest',
      text: 'Ticket E12345678 escalated to engineering; part SKU AB1234567 shipped via batch G87654321.',
      reason: 'Missing passport context within ±24 character window.',
    },
    {
      name: 'passport word far outside 24-char context window',
      source: 'Long Travel Policy Paragraph',
      text: 'Every employee must carry a valid passport when traveling abroad across all international regional subsidiaries and partner offices; reference ticket E12345678.',
      reason: 'Distance between "passport" and "E12345678" exceeds 24 characters.',
    },
    {
      name: 'invalid passport format (3 letters or too short digits)',
      source: 'Form Input Rejection Examples',
      text: 'Passport No.: ABC123456, Passport: E12345, Pass No.: 123456789.',
      reason: 'Pattern requires 1-2 letters followed by 7-8 digits (no pure digits or 3-letter prefix).',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['护照号', '护照'] },
    { pack: 'en', headers: ['Passport', 'Passport Number'] },
  ],
};
