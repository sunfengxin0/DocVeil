import type { RuleTestSuite } from '../../schema';

export const enPersonSuite: RuleTestSuite = {
  categoryId: 'person',
  pack: 'en',
  title: 'English Person Name (NER + Spreadsheet Header Inference)',
  detectionMode: 'ner_only',
  positives: [
    {
      name: 'CMS clinical discharge summary patient & attending physicians',
      source: 'CMS Inpatient Clinical Discharge Summary Template',
      text: 'Patient Name: Margaret E. Vance, Attending Physician: Dr. Arthur Pendelton, Primary Care: Sarah Jenkins, MD.',
      expected: ['Margaret E. Vance', 'Arthur Pendelton', 'Sarah Jenkins'],
    },
    {
      name: 'international wire transfer beneficiary & intermediary contact names',
      source: 'Bank of America / Barclays Wire Transfer Instructions Excerpt',
      text: 'Beneficiary Name: Johnathan Vance, Counterparty Signatory: Elena Rostova, Email: elena@northwind.io.',
      expected: ['Johnathan Vance', 'Elena Rostova'],
    },
    {
      name: 'SEC Form 10-K executive officer roster excerpt',
      source: 'SEC Form 10-K Executive Compensation Section Excerpt',
      text: 'Chief Executive Officer: Clara Vance; Chief Financial Officer: Marcus Holloway.',
      expected: ['Clara Vance', 'Marcus Holloway'],
    },
    {
      name: 'European / UK HR onboarding form with hyphenated surname',
      source: 'UK/EU HR Right-to-Work Form',
      text: 'Employee Full Name: Charlotte Baker-Smith, Line Manager: Oliver Grant.',
      expected: ['Charlotte Baker-Smith', 'Oliver Grant'],
    },
  ],
  negatives: [
    {
      name: 'Title-Case legal & medical boilerplate yields zero deterministic regex matches',
      source: 'Standard Legal NDA & Clinical Template',
      text: 'Plaintiff, Defendant, Attending Physician, Chief Financial Officer, and Authorized Representative agree to confidentiality.',
      reason: 'person relies strictly on local NER and never triggers deterministic regex matches.',
    },
    {
      name: 'corporate names and street names do not leak into person category',
      source: 'SEC Form 10-K & Address Excerpt',
      text: 'Sample Corporation Inc., 100 Financial Plaza, 742 Evergreen Terrace.',
      reason: 'Company suffixes and streets match organization and address, not person.',
    },
    {
      name: 'structured IDs and emails do not trigger person',
      source: 'Compliance Verification Log',
      text: 'Email: alice.johnson@acmeglobal.com, SSN: 123-45-6789, NPI: 1234567893.',
      reason: 'Deterministic rules handle structured PII directly.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['B-PER', 'I-GIVEN_NAME', 'I-SURNAME', 'PERSON', 'FULL_NAME'],
      ignoredLabels: ['CITY', 'COUNTRY', 'STATE', 'USERNAME', 'AGE', 'O', '[PAD]'],
      keptDetections: ['Clara Vance', 'Arthur Pendelton'],
      filteredOutDetections: [],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['Full Name', 'Employee Name', 'Contact Person', 'Name'] },
  ],
};
