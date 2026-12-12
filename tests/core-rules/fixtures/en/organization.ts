import type { RuleTestSuite } from '../../schema';

export const enOrganizationSuite: RuleTestSuite = {
  categoryId: 'organization',
  pack: 'en',
  title: 'English & International Organization (Inc./LLC/PLC/GmbH/Pty Ltd/S.A.S./B.V.)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'SEC Form 10-K & US/UK legal suffixes (Inc., LLC, L.L.C., PLC, LLP)',
      source: 'SEC Form 10-K & Corporate Counsel Filing Excerpt',
      text: 'Registrant: Sample Corporation Inc. entered an agreement with Acme Global LLC, Baker & McKenzie LLP, and Barclays Bank PLC.',
      expected: [
        'Sample Corporation Inc.',
        'Acme Global LLC',
        'Baker & McKenzie LLP',
        'Barclays Bank PLC',
      ],
    },
    {
      name: 'leading article / preposition trimming (The / In / At / For / With)',
      source: 'Press Release & Regulatory Disclosure Prose',
      text: 'In Acme Robotics Inc., employees collaborated with The Northwind Trading Co., Ltd. and At Horizon Ventures Corp. on audits.',
      expected: [
        'Acme Robotics Inc.',
        'Northwind Trading Co., Ltd.',
        'Horizon Ventures Corp.',
      ],
      forbidden: ['In Acme Robotics Inc.', 'The Northwind Trading Co., Ltd.'],
    },
    {
      name: 'European, Australian & Dutch corporate suffixes (GmbH, Pty Ltd, S.A.S., B.V., N.V.)',
      source: 'Cross-border Vendor Master List',
      text: 'Vendors: Siemens Energy GmbH, Outback Logistics Pty Ltd., Mistral Cloud S.A.S., Royal Philips N.V., and Adyen B.V..',
      expected: [
        'Siemens Energy GmbH',
        'Outback Logistics Pty Ltd.',
        'Mistral Cloud S.A.S.',
        'Royal Philips N.V.',
        'Adyen B.V.',
      ],
    },
    {
      name: 'connector words (of, and, for) inside multi-word organization names',
      source: 'Financial & Institutional Charter',
      text: 'Custodian: Bank of America Corp., partner: Research and Analytics Limited.',
      expected: ['Bank of America Corp.', 'Research and Analytics Limited'],
    },
  ],
  negatives: [
    {
      name: 'ordinary lowercase prose containing legal words (limited, incorporated, corporation)',
      source: 'Contract General Terms',
      text: 'Our liability is strictly limited and these terms are incorporated into the agreement for the corporation.',
      reason: 'Regex requires Title-Case leading token and valid legal suffix.',
    },
    {
      name: 'sentences without any legal corporate suffix (left to NER)',
      source: 'Press Article Excerpt',
      text: 'We joined the engineering team yesterday and met regulators in Washington.',
      reason: 'No legal entity suffix is present.',
    },
    {
      name: 'lowercase prefix before suffix without capitalized company name',
      source: 'Editorial Draft',
      text: 'the company inc. and another llc were mentioned informally.',
      reason: 'Must start with uppercase letter \\b[A-Z].',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['B-COMPANY_NAME', 'ORG', 'ORGANIZATION', 'EMPLOYER', 'INSTITUTION'],
      ignoredLabels: ['CITY', 'PROVINCE'],
      keptDetections: ['St. Mary Metropolitan Hospital'],
      filteredOutDetections: [],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['Company', 'Organization', 'Vendor', 'Employer'] },
  ],
};
