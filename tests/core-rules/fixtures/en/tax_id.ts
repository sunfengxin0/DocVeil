import type { RuleTestSuite } from '../../schema';

export const taxIdSuite: RuleTestSuite = {
  categoryId: 'tax_id',
  pack: 'en',
  title: 'US EIN & EU-27 / UK / CH / NO VAT Registration Numbers',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'SEC Form 10-K US Employer Identification Number (EIN) with IRS Tax ID context',
      source: 'SEC Form 10-K Cover Page (I.R.S. Employer Identification No.)',
      text: 'I.R.S. Employer Identification No. / EIN: 12-3456789; Affiliate Federal ID: 94-3214567.',
      expected: ['12-3456789', '94-3214567'],
    },
    {
      name: 'EU VIES official VAT formats (BE Mod-97, DE, FR, GB, NL)',
      source: 'European Commission VIES VAT Format & Registry Examples',
      text: [
        'Belgian VAT: BE0412345614',
        'German VAT: DE123456789',
        'French VAT: FR76123456789',
        'UK VAT: GB291234567',
        'Dutch VAT: NL91123456789B01? No, check NL 9 digits + B + 2 digits: VAT: NL123456789B01',
      ].join('\n'),
      expected: [
        'BE0412345614',
        'DE123456789',
        'FR76123456789',
        'GB291234567',
        'NL123456789B01',
      ],
    },
    {
      name: 'Swiss UID/MWST (CHE) & Norwegian MVA VAT registration numbers',
      source: 'Swiss ESTV & Norway Brønnøysundregistrene VAT Format Examples',
      text: 'Swiss VAT: CHE-123.456.789 MWST; Norway VAT: NO987654321MVA.',
      expected: ['CHE-123.456.789 MWST', 'NO987654321MVA'],
    },
    {
      name: 'Southern & Central EU VAT numbers (AT, IT, ES, PL, SE)',
      source: 'Pan-European B2B Marketplace Vendor Tax Table',
      text: 'Austria VAT: ATU12345678, Italy VAT: IT12345678901, Spain Tax ID: ESA1234567B, Poland VAT: PL1234567890, Sweden VAT: SE123456789012.',
      expected: [
        'ATU12345678',
        'IT12345678901',
        'ESA1234567B',
        'PL1234567890',
        'SE123456789012',
      ],
    },
  ],
  negatives: [
    {
      name: 'US EIN with unassigned IRS prefix (07/08/09/17/18/19/96/97) or all-zero suffix',
      source: 'IRS EIN Prefix Allocation Rules',
      text: 'EIN: 07-1234567, EIN: 96-1234567, Tax ID: 12-0000000.',
      reason: 'isValidUsEin enforces official IRS 2-digit prefix allowlist and non-zero suffix.',
    },
    {
      name: 'Belgian VAT failing Mod-97 checksum & German VAT starting with 0',
      source: 'VIES Invalid VAT Checksum Test',
      text: 'VAT: BE0412345615 (wrong Mod-97), VAT: DE012345678 (leading zero), VAT: NL91123456789B01 (11 digits instead of 9 before B).',
      reason: 'isValidEuVat validates BE Mod-97 check digits and country-specific regexes.',
    },
    {
      name: 'valid EIN / VAT numbers without EIN/VAT/Tax ID context',
      source: 'Generic Product & Serial Codes',
      text: 'Part 12-3456789 and code DE123456789 in inventory.',
      reason: 'Both sub-rules require tax context within ±24 chars.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['TAX_ID'],
      keptDetections: ['12-3456789'],
      filteredOutDetections: ['ABC'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['Tax ID', 'EIN', 'VAT ID'] },
  ],
};
