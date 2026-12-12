import type { RuleTestSuite } from '../../schema';

export const driverLicenseSuite: RuleTestSuite = {
  categoryId: 'driver_license',
  pack: 'en',
  title: "Driver's License (US/CA Contextual & UK DVLA 16-Char)",
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'UK DVLA 16-character driving licence format with DVLA / driving licence context',
      source: 'UK DVLA 16-Character Driving Licence Format Specification',
      text: 'UK Driving Licence verified: SMITH907140JS9AB under DVLA check, female example: JONES957140AB9CD.',
      expected: ['SMITH907140JS9AB', 'JONES957140AB9CD'],
    },
    {
      name: 'US state driver license numbers with DL# / Driver License No. prefixes',
      source: 'US Fleet Driver Qualification & Auto Insurance Application',
      text: "Applicant Driver's License No.: D8472910; secondary operator DL#: DL123456; commercial DL No. CA-99887766.",
      expected: ['D8472910', 'DL123456', 'CA-99887766'],
    },
    {
      name: 'Canadian & international driving license with hyphenated alphanumeric ID',
      source: 'Car Rental & Background Check Record',
      text: 'Driving License Number: ON-4455667788 issued in Toronto.',
      expected: ['ON-4455667788'],
    },
    {
      name: 'mixed case & colon/hash delimiter variants',
      source: 'KYC Document Upload Metadata',
      text: 'Drivers Licence # NY99887766 and DL # 44556677.',
      expected: ['NY99887766', '44556677'],
    },
  ],
  negatives: [
    {
      name: 'bare license codes without driver license / DVLA / DL context',
      source: 'Software License & Part Catalog',
      text: 'License key D8472910 and part SMITH907140JS9AB activated.',
      reason: 'Both sub-rules require driver/driving license or DVLA/DL context.',
    },
    {
      name: 'status words or codes with fewer than 4 digits after Driver License:',
      source: 'HR Form Unlicensed Status',
      text: "Driver's License: PENDING, DL#: N/A, Driving License No.: ABC-12.",
      reason: 'Validator enforces /\\d{4,}/ in captured license string.',
    },
    {
      name: 'DVLA-like 16-char code with invalid birth month digits (e.g. 29 / 89)',
      source: 'Malformed DVLA Code Test',
      text: 'DVLA check failed for SMITH927140JS9AB (2nd month digit 2 invalid).',
      reason: 'DVLA regex enforces [0156] at birth month tens position.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['DRIVERS_LICENSE'],
      keptDetections: ['D8472910'],
      filteredOutDetections: ['ABC'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ["Driver's License", 'Driving Licence', 'DVLA'] },
  ],
};
