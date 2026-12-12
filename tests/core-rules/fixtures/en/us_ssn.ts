import type { RuleTestSuite } from '../../schema';

export const usSsnSuite: RuleTestSuite = {
  categoryId: 'us_ssn',
  pack: 'en',
  title: 'US Social Security Number & IRS ITIN',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'standard hyphenated US SSNs in HR W-4 & payroll onboarding forms',
      source: 'US IRS Form W-4 & Payroll Audit Sample',
      text: 'Employee SSN: 123-45-6789; Spouse Tax Filing: 456-78-9012; Dependent: 789-01-2345.',
      expected: ['123-45-6789', '456-78-9012', '789-01-2345'],
    },
    {
      name: 'IRS ITIN numbers (9XX area with valid 4th-5th digit ranges 50-65, 70-88, 90-92, 94-99)',
      source: 'IRS Publication 1915 ITIN Format Specification',
      text: 'Non-resident contractor ITIN: 900-70-1234, backup payee: 912-50-9988, spouse: 955-94-0001.',
      expected: ['900-70-1234', '912-50-9988', '955-94-0001'],
    },
    {
      name: 'unhyphenated 9-digit SSN with explicit SSN / Social Security context',
      source: 'Background Screening & Benefits Enrollment Export',
      text: 'Primary applicant SSN: 123456789; co-signer Social Security: 456789012.',
      expected: ['123456789', '456789012'],
    },
    {
      name: 'unhyphenated 9-digit ITIN with ITIN context label',
      source: 'IRS W-8BEN / 1099 Tax Withholding Form',
      text: 'Foreign vendor ITIN 900701234 verified for treaty withholding.',
      expected: ['900701234'],
    },
  ],
  negatives: [
    {
      name: 'SSA forbidden area/group/serial zeros and area 666',
      source: 'SSA Publication & Invalid SSN Test Vectors',
      text: 'Forbidden SSNs: 000-12-3456, 666-12-3456, 123-00-4567, 123-45-0000.',
      reason: 'isValidUsSsn rejects area 000/666, group 00, and serial 0000.',
    },
    {
      name: '9XX ITINs with invalid group numbers (e.g. 01-49, 66-69, 89, 93)',
      source: 'IRS ITIN Invalid Group Ranges',
      text: 'Invalid ITINs: 900-12-3456, 900-68-1234, 900-89-1234, 900-93-1234.',
      reason: 'isValidUsSsn enforces official IRS ITIN 4th-5th digit ranges.',
    },
    {
      name: 'bare 9-digit numbers without SSN/ITIN/Social Security context',
      source: 'Order ID & Zip/Routing Logs',
      text: 'Order reference 123456789 and tracking ID 456789012 processed.',
      reason: 'Unhyphenated 9-digit rule requires explicit SSN/ITIN/Social Security context.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['SSN', 'US_SSN'],
      keptDetections: ['123-45-6789'],
      filteredOutDetections: ['123'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['SSN', 'Social Security', 'ITIN'] },
  ],
};
