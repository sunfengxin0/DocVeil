import type { RuleTestSuite } from '../../schema';

export const ibanSuite: RuleTestSuite = {
  categoryId: 'iban',
  pack: 'en',
  title: 'International Bank Account Number (IBAN / ISO 7064 MOD-97)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Barclays UK & German Bundesbank official IBAN examples',
      source: 'Barclays Official Wire Instructions & ISO 13616 / Bundesbank Examples',
      text: 'Beneficiary UK IBAN: GB33BUKB20201555555555; German supplier: DE89 3704 0044 0532 0130 00.',
      expected: ['GB33BUKB20201555555555', 'DE89 3704 0044 0532 0130 00'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'French, Dutch, Spanish & Swiss valid IBANs (27 / 18 / 24 / 21 chars)',
      source: 'SEPA Cross-Border Treasury Settlement Batch',
      text: [
        'FR: FR76 3000 6000 0112 3456 7890 189',
        'NL: NL91 ABNA 0417 1643 00',
        'ES: ES91 2100 0418 4502 0005 1332',
        'CH: CH93 0076 2011 6238 5295 7',
      ].join('\n'),
      expected: [
        'FR76 3000 6000 0112 3456 7890 189',
        'NL91 ABNA 0417 1643 00',
        'ES91 2100 0418 4502 0005 1332',
        'CH93 0076 2011 6238 5295 7',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Nordic & Central European IBANs (NO 15-char min & PL 28-char)',
      source: 'European Vendor Payment File',
      text: 'Norway: NO93 8601 1117 947 | Poland: PL61 1090 1014 0000 0712 1981 2874.',
      expected: [
        'NO93 8601 1117 947',
        'PL61 1090 1014 0000 0712 1981 2874',
      ],
      expectedSource: 'strong_rule',
    },
    {
      name: 'unspaced compact IBAN embedded in JSON/CSV string',
      source: 'ISO 20022 XML/JSON Payment Export',
      text: 'iban="DE89370400440532013000" status="settled"',
      expected: ['DE89370400440532013000'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'IBANs failing ISO 7064 MOD-97 check digits',
      source: 'Corrupted IBAN Checksum Test',
      text: 'Invalid check digits: DE88 3704 0044 0532 0130 00, GB34BUKB20201555555555.',
      reason: 'isValidIban enforces remainder === 1 under ISO 7064 MOD-97.',
    },
    {
      name: 'IBANs with wrong country-specific length',
      source: 'Country Length Validation Test',
      text: 'Wrong DE length (20 instead of 22): DE89 3704 0044 0532 0130.',
      reason: 'IBAN_LENGTHS enforces exact length per country (DE=22, GB=22, FR=27, etc.).',
    },
    {
      name: 'lowercase IBAN strings or EU VAT IDs',
      source: 'VIES VAT & Lowercase Noise',
      text: 'de89 3704 0044 0532 0130 00 and VAT BE0412345614.',
      reason: 'IBAN regex matches uppercase ISO country + check digits and valid lengths.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['IBAN'],
      keptDetections: ['DE89 3704 0044 0532 0130 00'],
      filteredOutDetections: ['ABC'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['IBAN'] },
  ],
};
