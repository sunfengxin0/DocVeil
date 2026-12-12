import type { RuleTestSuite } from '../../schema';

export const intlPhoneSuite: RuleTestSuite = {
  categoryId: 'intl_phone',
  pack: 'en',
  title: 'International, NANP & UK Phone Numbers',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'SEC Form 10-K & US corporate telephone formats (parenthesized & NANP dotted/hyphenated)',
      source: 'SEC Form 10-K Cover Page & Investor Contact Excerpt',
      text: "Registrant's telephone number, including area code: (212) 555-0100; Investor Desk: 415-555-0199; Fax: 650.555.0144.",
      expected: ['(212) 555-0100', '415-555-0199', '650.555.0144'],
    },
    {
      name: 'E.164 international phone numbers (+1, +44, +33, +49, +81)',
      source: 'Global Customer Support Directory',
      text: 'US: +1 (415) 555-0199, UK: +44 20 7946 0958, DE: +49 30 901820, FR: +33 1 42 68 55 00.',
      expected: [
        '+1 (415) 555-0199',
        '+44 20 7946 0958',
        '+49 30 901820',
        '+33 1 42 68 55 00',
      ],
    },
    {
      name: 'UK local mobile (07xxx) and geographic (01xxx/02xxx) numbers with context',
      source: 'UK HMRC / NHS Appointment Confirmation Letter',
      text: 'Patient Mobile: 07700 900123, Clinic Tel: 020 7946 0192, Regional Call: 0161 496 0001.',
      expected: ['07700 900123', '020 7946 0192', '0161 496 0001'],
    },
    {
      name: 'space-separated NANP 10-digit number passing isValidNanpPhone',
      source: 'HR Emergency Contact Roster',
      text: 'Emergency contact number: 312 555 0175 (Chicago office).',
      expected: ['312 555 0175'],
    },
  ],
  negatives: [
    {
      name: 'NANP numbers with invalid leading 0/1 or N11 service codes (911/411)',
      source: 'Invalid Phone Filter Test Cases',
      text: 'Invalid: 123-456-7890, 415-111-0199, 911-555-0199, 415-911-0199.',
      reason: 'isValidNanpPhone rejects area/exchange starting with 0/1 or matching N11.',
    },
    {
      name: 'UK-style 07xxx/020 numbers without telephone context',
      source: 'Invoice & Warehouse Batch Codes',
      text: 'Batch ID 07700 900123 and part 020 7946 0192 shipped.',
      reason: 'UK local numbers require phone/tel/telephone/mobile/cell/call context within ±24 chars.',
    },
    {
      name: 'mixed NANP separators (e.g. hyphen then dot) and ISO dates',
      source: 'Mixed Format Rejection',
      text: 'Malformed: 415-555.0199 and date 2026-04-15.',
      reason: 'NANP regex enforces uniform separator via backreference \\1.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['PHONE', 'PHONE_NUMBER', 'MOBILE', 'FAX_NUMBER'],
      keptDetections: ['+1 415-555-0199'],
      filteredOutDetections: ['12345'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['Phone', 'Mobile', 'Telephone'] },
  ],
};
