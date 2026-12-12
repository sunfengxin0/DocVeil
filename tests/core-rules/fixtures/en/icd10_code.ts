import type { RuleTestSuite } from '../../schema';

export const icd10CodeSuite: RuleTestSuite = {
  categoryId: 'icd10_code',
  pack: 'en',
  title: 'ICD-10-CM Diagnosis Code (HIPAA Clinical Coding)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'CMS inpatient discharge summary dotted ICD-10-CM codes (J44.1, J96.00, E78.5)',
      source: 'CMS Inpatient Clinical Discharge Summary Sample',
      text: 'FINAL DISCHARGE DIAGNOSES (ICD-10-CM): J44.1, J96.00, E78.5.',
      expected: ['J44.1', 'J96.00', 'E78.5'],
    },
    {
      name: '3-character category code without decimal (I10) under explicit ICD-10 / diagnosis context',
      source: 'CMS Clinical Summary & Outpatient Encounter Note',
      text: 'Primary ICD-10 diagnosis code: I10 (Essential hypertension); secondary diagnosis: E11 (Type 2 diabetes).',
      expected: ['I10', 'E11'],
    },
    {
      name: 'alphanumeric 7th-character injury / encounter extension ICD-10-CM codes with dx context',
      source: 'Orthopedic Emergency Claim Coding',
      text: 'Encounter dx: S72.001A, Z79.899 (long-term therapy).',
      expected: ['S72.001A', 'Z79.899'],
    },
    {
      name: 'multiple comma-separated ICD-10-CM codes within ±32 chars of diagnosis label',
      source: 'Insurance Prior Authorization Request',
      text: 'ICD-10-CM: E11.9, I25.10, N18.3.',
      expected: ['E11.9', 'I25.10', 'N18.3'],
    },
  ],
  negatives: [
    {
      name: '3-character code without decimal when only abbreviated "dx" context is present',
      source: 'Clinical Shorthand Guardrail',
      text: 'Patient dx: I10 and E11 noted in chart.',
      reason: 'Validator explicitly requires ICD-10 or diagnosis (not just dx) for decimal-less 3-char codes.',
    },
    {
      name: 'reserved U-chapter codes (U07.1) or non-ICD building/room/flight codes without context',
      source: 'Building Codes & Non-Clinical Text',
      text: 'Diagnosis code U07.1 excluded; flight A12.3 and gate B14.2 without clinical context.',
      reason: 'Regex covers [A-TV-Z] (excluding U) and requires ICD-10/diagnosis/dx context.',
    },
    {
      name: 'ICD-10-like codes outside ±32 char context window',
      source: 'Long Narrative Medical Note',
      text: 'Diagnosis section was reviewed earlier during admission and documented separately in the chart summary; note code E11.9.',
      reason: 'Context distance exceeds ±32 characters.',
    },
  ],
  headerChecks: [
    { pack: 'en', headers: ['ICD-10', 'Diagnosis Code'] },
  ],
};
