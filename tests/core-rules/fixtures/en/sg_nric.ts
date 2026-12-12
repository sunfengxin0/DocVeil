import type { RuleTestSuite } from '../../schema';

export const sgNricSuite: RuleTestSuite = {
  categoryId: 'sg_nric',
  pack: 'en',
  title: 'Singapore NRIC / FIN (S, T, F, G, M Mod-11 Check Letter)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Singapore S-prefix & T-prefix citizen/PR NRIC numbers',
      source: 'Singapore ICA / GovTech NRIC Validation Specification',
      text: 'Singapore Director NRIC: S9012345I; younger resident NRIC: T0123456G.',
      expected: ['S9012345I', 'T0123456G'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Singapore F-prefix & G-prefix Foreign Identification Numbers (FIN)',
      source: 'MOM Employment Pass Onboarding Record',
      text: 'Pass holder FIN: F9012345U; post-2000 FIN: G0123456R.',
      expected: ['F9012345U', 'G0123456R'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'Singapore M-prefix FIN introduced from 2022',
      source: 'Singapore MOM Post-2022 FIN Format Specification',
      text: 'New work pass holder Singapore ID: M0123456T.',
      expected: ['M0123456T'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'official S0814889I test sample with FIN/NRIC label',
      source: 'Singapore NRIC Public Test Reference',
      text: 'Verified applicant NRIC S0814889I in KYC dossier.',
      expected: ['S0814889I'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'NRIC/FIN failing Mod-11 check letter',
      source: 'Corrupted Check Letter Test',
      text: 'NRIC: S9012345A, FIN: T0123456A, FIN: M0123456A.',
      reason: 'isValidSgNricFin validates prefix-specific offset and lookup table.',
    },
    {
      name: 'valid NRIC/FIN token without NRIC / FIN / Singapore ID context',
      source: 'Warehouse Asset Tag Log',
      text: 'Inventory serial S9012345I and batch T0123456E shipped.',
      reason: 'Requires NRIC|FIN|Singapore ID context within ±24 chars.',
    },
    {
      name: 'invalid prefix letter (e.g. A/B/Z) or wrong digit count',
      source: 'Malformed NRIC Input',
      text: 'NRIC: A9012345I, NRIC: S901234I.',
      reason: 'Only [STFGM] prefixes with exact 7 digits + 1 letter match.',
    },
  ],
  headerChecks: [
    { pack: 'en', headers: ['NRIC', 'FIN'] },
  ],
};
