import type { RuleTestSuite } from '../../schema';

export const euNationalIdSuite: RuleTestSuite = {
  categoryId: 'eu_national_id',
  pack: 'en',
  title: 'EU National IDs (DE Steuer-IdNr, ES NIF/NIE, IT Codice Fiscale, PL PESEL)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'German Steuer-IdNr (11-digit ISO 7064 Mod 11,10)',
      source: 'BZSt / ELSTER Steuer-IdNr Compliance Test Vectors',
      text: 'German employee Steuer-IdNr: 86095742719; secondary Tax ID: 65929970489.',
      expected: ['86095742719', '65929970489'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Spanish DNI/NIF and NIE (Mod-23 letter lookup)',
      source: 'Spanish AEAT NIF / NIE Official Mod-23 Format',
      text: 'Spanish citizen NIF: 12345678Z; foreign resident NIE: X1234567L; second NIE: Y-1234567-X.',
      expected: ['12345678Z', 'X1234567L', 'Y-1234567-X'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Italian Codice Fiscale (16-char Mod-26 standalone strong rule)',
      source: 'Agenzia delle Entrate Codice Fiscale Test Vectors',
      text: 'Italian tax subjects RSSMRA85T10A562S and RSSMRA92D03L246A passed KYC verification.',
      expected: ['RSSMRA85T10A562S', 'RSSMRA92D03L246A'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Polish PESEL (11-digit century-encoded DOB + Mod-10)',
      source: 'Polish PESEL Registry Specification Test Vectors',
      text: 'Poland payroll PESEL: 90051212349 (1990-05-12) and PESEL: 44051401359 (1944-05-14).',
      expected: ['90051212349', '44051401359'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'German BZSt dummy 0-leading ID (02476291358) & wrong frequency/checksum IDs',
      source: 'BZSt Official Dummy Placeholder & Malformed DE Tax IDs',
      text: 'Steuer-IdNr: 02476291358 (leading 0 rejected), Tax ID: 86095742718 (bad check), Tax ID: 12345678901 (no repeated digit).',
      reason: 'isValidDeTaxId rejects leading 0, requires exact 2-or-3 frequency rule, and validates Mod 11,10.',
    },
    {
      name: 'Spanish NIF/NIE & Italian Codice Fiscale & Polish PESEL with invalid check chars or missing context',
      source: 'Invalid EU Checksum Vectors',
      text: 'NIF: 12345678A, NIE: X1234567A, IT CF: RSSMRA85T10A562A, PESEL: 90051212340, bare 86095742719.',
      reason: 'All fail Mod-23 / Mod-26 / Mod-10 checksums or lack required DE/ES/PL context.',
    },
    {
      name: 'Polish PESEL with invalid calendar month (e.g. 15) or Feb 30',
      source: 'Invalid PESEL Date Encoding',
      text: 'PESEL: 90151212349, PESEL: 90023012349.',
      reason: 'isValidPlPesel decodes century-adjusted birth date and validates calendar day.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['GOVERNMENT_ID'],
      keptDetections: ['86095742719'],
      filteredOutDetections: ['ABC'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['PESEL', 'Codice Fiscale', 'Steuer-IdNr'] },
  ],
};
