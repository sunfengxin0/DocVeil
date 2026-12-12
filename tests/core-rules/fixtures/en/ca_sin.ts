import type { RuleTestSuite } from '../../schema';

export const caSinSuite: RuleTestSuite = {
  categoryId: 'ca_sin',
  pack: 'en',
  title: 'Canadian Social Insurance Number (CA SIN / Luhn)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'hyphenated & spaced 9-digit Canadian SINs passing Luhn with valid province prefix',
      source: 'Service Canada SIN Validation Spec & T4 Payroll Excerpt',
      text: 'Employee SIN: 146-454-285 (Ontario); temporary resident Social Insurance: 900 000 001.',
      expected: ['146-454-285', '900 000 001'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'compact 9-digit Canadian SIN with Social Insurance context',
      source: 'Canadian TD1 Federal Tax Credits Return',
      text: 'Social Insurance Number: 046454286? No, valid non-0 prefix SIN: 446454282.',
      expected: ['446454282'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Quebec / BC / Prairie province SIN prefixes (2xx, 6xx, 7xx)',
      source: 'Canada Multi-Province Onboarding Sheet',
      text: 'Montreal SIN: 246-454-284, Vancouver SIN: 746-454-289.',
      expected: ['246-454-284', '746-454-289'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'SIN context keyword placed after the 9-digit number within ±24 chars',
      source: 'Canadian Payroll Audit Row',
      text: 'Verified 146-454-285 as employee SIN on file.',
      expected: ['146-454-285'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'SINs failing Luhn check digit',
      source: 'Corrupted T4 Tax Slip',
      text: 'SIN: 146-454-286, Social Insurance: 246-454-285.',
      reason: 'isValidCaSin requires passing Luhn Mod-10 checksum.',
    },
    {
      name: 'SINs starting with forbidden digits 0 or 8 (even if Luhn-valid)',
      source: 'Service Canada Reserved Prefix Rules',
      text: 'SIN: 046-454-286, SIN: 846-454-288.',
      reason: 'isValidCaSin rejects leading 0 and 8 per Service Canada rules.',
    },
    {
      name: 'valid Luhn 9-digit number without SIN / Social Insurance context',
      source: 'US Routing or Order ID Text',
      text: 'Tracking ID: 146-454-285.',
      reason: 'Requires SIN|Social Insurance context within ±24 chars.',
    },
  ],
  headerChecks: [
    { pack: 'en', headers: ['SIN', 'Social Insurance'] },
  ],
};
