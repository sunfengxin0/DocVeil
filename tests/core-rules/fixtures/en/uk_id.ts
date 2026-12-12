import type { RuleTestSuite } from '../../schema';

export const ukIdSuite: RuleTestSuite = {
  categoryId: 'uk_id',
  pack: 'en',
  title: 'UK National Insurance Number (NINO) & NHS Number',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'HMRC-compliant UK NINO formats (spaced & compact with A-D suffix)',
      source: 'UK HMRC RTI Payroll & P45 Tax Form Excerpt',
      text: 'Employee NINO: JY 12 34 56 C; spouse National Insurance: AB123456D; contractor: CE 98 76 54 A.',
      expected: ['JY 12 34 56 C', 'AB123456D', 'CE 98 76 54 A'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'UK NHS 10-digit patient numbers passing Mod-11 (spaced & hyphenated)',
      source: 'NHS England Digital Clinical Data Standard Examples',
      text: 'NHS No: 943 476 5919 (official NHS Digital example); secondary record National Health: 401-023-2137.',
      expected: ['943 476 5919', '401-023-2137'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'compact 10-digit NHS number with NHS context',
      source: 'UK GP Referral Summary',
      text: 'Patient NHS Number 9434765919 verified on Spine.',
      expected: ['9434765919'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'UK NINO without preceding context label (strong format with suffix)',
      source: 'UK HR Payroll CSV Excerpt',
      text: 'Record #42 | JK 65 43 21 B | London office.',
      expected: ['JK 65 43 21 B'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'HMRC forbidden NINO prefixes (BG, GB, NK, KN, TN, NT, ZZ) & forbidden letters (D,F,I,Q,U,V / O)',
      source: 'HMRC NINO Specification Forbidden List',
      text: 'Forbidden: QQ 12 34 56 C, GB 12 34 56 A, BG 12 34 56 B, NK 12 34 56 D, AO 12 34 56 C, ZZ 12 34 56 A.',
      reason: 'Regex & isValidUkNino reject D/F/I/Q/U/V, second letter O, and HMRC reserved prefixes.',
    },
    {
      name: 'UK NHS numbers failing Mod-11 checksum or all-same digits',
      source: 'Invalid NHS Number Test Cases',
      text: 'NHS No: 943 476 5918, NHS: 111 111 1111, NHS: 0000000000.',
      reason: 'isValidUkNhs enforces Mod-11 check digit and rejects identical-digit sequences.',
    },
    {
      name: 'valid 10-digit NHS number without NHS / National Health context',
      source: 'Generic Numeric Table',
      text: 'Reference code 943 476 5919 and 401-023-2137.',
      reason: 'NHS sub-rule requires NHS|National Health context within ±24 chars.',
    },
  ],
  headerChecks: [
    { pack: 'en', headers: ['NINO', 'National Insurance', 'NHS'] },
  ],
};
