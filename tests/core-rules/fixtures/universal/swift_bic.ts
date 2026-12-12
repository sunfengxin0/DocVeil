import type { RuleTestSuite } from '../../schema';

export const swiftBicSuite: RuleTestSuite = {
  categoryId: 'swift_bic',
  pack: 'both',
  title: 'SWIFT / BIC Bank Identifier (SWIFT/BIC 代码)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Bank of America & JPMorgan Chase official US wire transfer SWIFT/BIC codes',
      source: 'Bank of America & JPMorgan Official Wire Transfer Instructions',
      text: 'Beneficiary Bank SWIFT / BIC Code: BOFAUS3N\nIntermediary Bank SWIFT: CHASUS33XXX',
      expected: ['BOFAUS3N', 'CHASUS33XXX'],
    },
    {
      name: 'Barclays UK & Deutsche Bank official 11-char BIC codes',
      source: 'European International Wire Instructions (Barclays / Deutsche Bank)',
      text: 'Receiving Bank BIC: BUKBGB22XXX, Correspondent BIC: DEUTDEFF500.',
      expected: ['BUKBGB22XXX', 'DEUTDEFF500'],
    },
    {
      name: 'Chinese state-owned banks SWIFT codes in cross-border remittance memo',
      source: '中国企业跨境人民币及外汇汇款指引',
      text: '境外收款银行代码（SWIFT）：ICBCCNBJ，中转行 BIC：BKCHCNBJ110，电汇附言请注明合同号。',
      expected: ['ICBCCNBJ', 'BKCHCNBJ110'],
      pack: 'zh',
    },
    {
      name: 'Japanese SMBC / Mizuho style 8-char SWIFT codes',
      source: 'Japanese Bank Foreign Remittance Guide',
      text: 'Remit via SWIFT: SMBCJPJT or Bank Code: MHCBJPJT for JPY settlements.',
      expected: ['SMBCJPJT', 'MHCBJPJT'],
      pack: 'en',
    },
  ],
  negatives: [
    {
      name: 'uppercase 8-letter English words without SWIFT/BIC context',
      source: 'Corporate Prose',
      text: 'STANDARD DOCUMENT SOFTWARE TERMINAL requires verification.',
      reason: 'Missing SWIFT/BIC/银行代码/电汇 context guard and/or invalid ISO country code.',
    },
    {
      name: 'invalid ISO 3166-1 alpha-2 country code at positions 5-6 even with SWIFT context',
      source: 'Malformed Wire Form',
      text: 'SWIFT Code: ABCDZZ99 and BIC: TESTXX11XXX.',
      reason: 'ZZ and XX are not valid ISO 3166-1 alpha-2 country codes in validator.',
    },
    {
      name: '9-char or 10-char codes (must be strictly 8 or 11 chars)',
      source: 'Truncated BIC Input',
      text: 'SWIFT: BOFAUS3N1 and BIC: DEUTDEFF50.',
      reason: 'ISO 9362 permits only 8 or 11 characters.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['SWIFT', '银行代码'] },
    { pack: 'en', headers: ['SWIFT', 'BIC'] },
  ],
};
