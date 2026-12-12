import type { RuleTestSuite } from '../../schema';

export const bankRoutingSuite: RuleTestSuite = {
  categoryId: 'bank_routing',
  pack: 'en',
  title: 'Bank Routing (US ABA / UK Sort Code) & Domestic Account Numbers',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Bank of America & JPMorgan official US ABA Wire Routing numbers (Fed 3-7-1 checksum)',
      source: 'Bank of America Official Wire Transfer Instructions (026009593 / 021000021)',
      text: 'ABA Routing Number (Wire): 026009593 (Bank of America); Primary RTN: 021000021 (JPMorgan Chase).',
      expected: ['026009593', '021000021'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'UK domestic Sort Code XX-XX-XX from Barclays wire instructions',
      source: 'Barclays UK Wire Transfer Instructions (20-20-15 / 20-00-00)',
      text: 'UK Domestic Sort Code: 20-20-15 (Barclays), Clearing Sort Code # 20-00-00.',
      expected: ['20-20-15', '20-00-00'],
      expectedSource: 'rule',
    },
    {
      name: 'US domestic checking & bank account numbers (6..17 digits, non-card length)',
      source: 'ACH Direct Deposit Authorization Form',
      text: 'Beneficiary Account Number: 1234567890; Backup Checking Account: 987654321; Bank Account # 004455667788.',
      expected: ['1234567890', '987654321', '004455667788'],
      expectedSource: 'rule',
    },
    {
      name: 'US Treasury / Federal Reserve special prefix ABA (80 / 12 / 32)',
      source: 'US Federal Reserve E-Payments Routing Directory Prefixes',
      text: 'ACH Routing No.: 121000358 (Wells Fargo), Fed MICR: 322271627.',
      expected: ['121000358', '322271627'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'ABA numbers failing 3-7-1 checksum or using invalid Fed district prefix (e.g. 15/50/99)',
      source: 'Invalid ABA Routing Test Cases',
      text: 'ABA Routing: 026009594 (bad checksum), Routing Number: 551000028 (invalid Fed prefix 55).',
      reason: 'isValidUsAbaRouting enforces Fed district prefix ranges and 3-7-1 checksum.',
    },
    {
      name: 'bare 9-digit numbers or XX-XX-XX dates without ABA / Sort Code / Account context',
      source: 'General Log & Short Date Text',
      text: 'Reference 026009593 and short date 20-10-26 logged.',
      reason: 'All 3 sub-rules require routing/sort code/bank account context.',
    },
    {
      name: 'account numbers shorter than 6 digits',
      source: 'Internal Ledger Code',
      text: 'Account No.: 12345.',
      reason: 'Account regex requires 6..17 digits.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['ACCOUNT_NUMBER', 'ROUTING_NUMBER'],
      keptDetections: ['026009593'],
      filteredOutDetections: ['123'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['ABA Routing', 'Sort Code', 'Bank Account'] },
  ],
};
