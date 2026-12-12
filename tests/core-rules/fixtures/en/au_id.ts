import type { RuleTestSuite } from '../../schema';

export const auIdSuite: RuleTestSuite = {
  categoryId: 'au_id',
  pack: 'en',
  title: 'Australia TFN, ABN & ACN (ATO / ASIC Checksums)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'official ATO/ABR 11-digit ABN (51 824 753 556) & corporate ABN variants',
      source: 'Australian Taxation Office (ATO) / ABR Official Example 51 824 753 556',
      text: 'Australian Business Number (ABN): 51 824 753 556 (ATO official example); supplier ABN: 53-004-085-616.',
      expected: ['51 824 753 556', '53-004-085-616'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'ASIC 9-digit ACN (Australian Company Number) Mod-10 verified',
      source: 'ASIC Company Registration & Invoice Header',
      text: 'Australian Company Number ACN: 004 085 616; subsidiary ACN: 000-000-019.',
      expected: ['004 085 616', '000-000-019'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'ATO 9-digit and legacy 8-digit Tax File Numbers (TFN) Mod-11 verified',
      source: 'Australian Payroll TFN Declaration Form',
      text: 'Employee TFN: 865 414 088 (9-digit); legacy pensioner Tax File Number: 123-456-77.',
      expected: ['865 414 088', '123-456-77'],
      expectedSource: 'strong_rule',
    },
    {
      name: 'compact unspaced ABN, ACN & TFN with explicit labels',
      source: 'ATO Single Touch Payroll (STP) Payload',
      text: 'ABN: 51824753556, ACN: 004085616, TFN: 865414088.',
      expected: ['51824753556', '004085616', '865414088'],
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'ATO official dummy / non-checksum TFN placeholders (111 111 111, 333 333 333, 444 444 444, 000 000 000)',
      source: 'ATO Official Placeholder TFN Codes Documentation',
      text: 'TFN: 000 000 000, TFN: 111 111 111, TFN: 333 333 333, TFN: 444 444 444, ABN: 51 824 753 557, ACN: 004 085 617.',
      reason: 'All fail Mod-89 / Mod-11 / Mod-10 checksums (or all-zero check) except 111/333/444 which fail Mod-11.',
    },
    {
      name: 'valid ATO/ASIC numbers without ABN/ACN/TFN context',
      source: 'Generic Reference Codes',
      text: 'Reference numbers: 51 824 753 556, 004 085 616, 865 414 088.',
      reason: 'All 3 sub-rules require ABN/ACN/TFN context within ±24 chars.',
    },
    {
      name: 'ABN starting with 0 or all-zero ACN',
      source: 'Malformed Australian Registry Input',
      text: 'ABN: 01 824 753 556, ACN: 000 000 000.',
      reason: 'isValidAuAbn rejects leading 0; isValidAuAcn rejects all zeros.',
    },
  ],
  headerChecks: [
    { pack: 'en', headers: ['TFN', 'ABN', 'ACN'] },
  ],
};
