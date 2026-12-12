import type { RuleTestSuite } from '../../schema';

export const medicalIdSuite: RuleTestSuite = {
  categoryId: 'medical_id',
  pack: 'en',
  title: 'Medical & Health IDs (US NPI, DEA, Medicare MBI, MRN, Member ID)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'CMS clinical discharge summary US NPI (80840+Luhn) & Medicare MBI',
      source: 'CMS Inpatient Clinical Discharge Summary & Medicare MBI Spec',
      text: 'Attending Physician NPI: 1234567893; Group NPI: 1245319599; Medicare Beneficiary Identifier (MBI): 1EG4-TE5-MK72 and MBI: 1EG4TE5MK73.',
      expected: ['1234567893', '1245319599', '1EG4-TE5-MK72', '1EG4TE5MK73'],
    },
    {
      name: 'US DEA practitioner registration numbers (valid registrant letter + surname initial + checksum)',
      source: 'US DOJ DEA Registration Number Checksum Specification',
      text: 'Prescribing DEA: AB1234563 (Dr. Brown); Hospital DEA registration: FJ1234563.',
      expected: ['AB1234563', 'FJ1234563'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Hospital MRN, Patient ID & Health Plan Member / Policy / Subscriber IDs',
      source: 'HIPAA PHI Clinical Intake & Insurance Claim Form',
      text: 'Medical Record Number: MRN-88429103; Patient ID: PT998877; Member ID: MEM-445566; Policy No.: POL778899; Subscriber ID: SUB-112233.',
      expected: ['MRN-88429103', 'PT998877', 'MEM-445566', 'POL778899', 'SUB-112233'],
      expectedSource: 'rule',
    },
    {
      name: 'NPI starting with digit 2 (organizational Type 2 NPI) with National Provider context',
      source: 'CMS NPPES Type-2 Organization NPI Record',
      text: 'Facility National Provider ID: 2000000002 verified active.',
      expected: ['2000000002'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: '10-digit numbers not starting with 1 or 2 or failing NPI 80840 Luhn check',
      source: 'Invalid NPI & Phone-like Digits',
      text: 'NPI: 9876543210 (invalid prefix 9), NPI: 1234567890 (invalid Luhn), DEA: AB1234564 (bad DEA checksum), DEA: ZB1234563 (invalid prefix Z).',
      reason: 'NPI requires [12]\\d{9} + 80840 Luhn; DEA requires valid registrant prefix and weighted mod-10.',
    },
    {
      name: 'Medicare MBI containing forbidden vowels/ambiguous letters (S, L, O, I, B, Z)',
      source: 'CMS MBI Character Exclusion Rules',
      text: 'MBI: 1EG4-SO5-MK72, MBI: 1IL4-TE5-MK72, MBI: 0EG4-TE5-MK72.',
      reason: 'CMS excludes 0 and ambiguous letters B, I, L, O, S, Z in MBI.',
    },
    {
      name: 'MRN/Member ID placeholders with fewer than 3 digits or bare numbers without context',
      source: 'Incomplete Intake Form',
      text: 'MRN: PENDING, Patient ID: NEW-12, bare 1234567893.',
      reason: 'MRN rule requires >= 3 digits; NPI/DEA/MBI require clinical context.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['MEDICAL_RECORD_NUMBER', 'MRN'],
      keptDetections: ['MRN-88429103', 'HOSP-99421'],
      filteredOutDetections: ['NEW'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['MRN', 'NPI', 'DEA', 'MBI'] },
  ],
};
