import { describe, expect, it } from 'vitest';
import {
  buildDefaultEnabledRules,
  parseSpreadsheetBuffer,
  resolveConflicts,
  runRuleEngine,
  type RawDetection,
} from '@docveil/core/engine';
import {
  enEditionConfig,
  enMessages,
  filterEnglishNerDetections,
  mapEnglishNerLabel,
  packEn,
} from '../index';

describe('English RulePack (@docveil/pack-en) & DocVeil Edition seam', () => {
  it('enforces DocVeil / docveil brand and storage isolation with zero Chinese characters in UI messages', () => {
    expect(enEditionConfig.editionId).toBe('docveil');
    expect(enEditionConfig.brandName).toBe('DocVeil');
    expect(enEditionConfig.storagePrefix).toBe('docveil');
    expect(enEditionConfig.defaultLocale).toBe('en');
    expect(enEditionConfig.locales && Object.keys(enEditionConfig.locales)).toEqual(['en']);
    expect(packEn.allowFullwidthBrackets).toBe(false);

    const allMessageJson = JSON.stringify(enMessages);
    expect(allMessageJson).not.toMatch(/[\u4e00-\u9fff]/);
  });

  it('detects US/EU, International Phone, English Street Address & Org rules while excluding China rules', () => {
    const enabledRules = {
      ...buildDefaultEnabledRules(packEn),
      amount: true,
      tax_id: true,
      custom: true,
    };

    const text = [
      'SSN: 123-45-6789, IBAN: DE89 3704 0044 0532 0130 00, VAT: DE123456789',
      'Phone: +1 (415) 555-0199, Email: john.doe@acme.com, Salary: $145,000 USD',
      'Employer: Acme Robotics Inc., Address: 742 Evergreen Terrace, 123 Main Street',
      'China samples: 13800138000, 11010519491231002X, 91350100M000100Y43, 京A·88888, 汉族',
    ].join('\n');

    const raw = runRuleEngine(text, { enabledRules, whitelist: [], customTerms: [] }, packEn);
    const resolved = resolveConflicts(raw, new Set());
    const cats = new Set(resolved.map((r) => r.category));

    expect(cats.has('us_ssn')).toBe(true);
    expect(cats.has('iban')).toBe(true);
    expect(cats.has('tax_id')).toBe(true);
    expect(cats.has('intl_phone')).toBe(true);
    expect(cats.has('email')).toBe(true);
    expect(cats.has('amount')).toBe(true);
    // English organizations are handled by the multilingual NER layer without regex false positives
    expect(cats.has('organization')).toBe(false);
    expect(resolved.some((r) => r.category === 'address' && r.original === '742 Evergreen Terrace')).toBe(true);
    expect(resolved.some((r) => r.category === 'address' && r.original === '123 Main Street')).toBe(true);

    // Zero China categories exist in packEn
    expect(cats.has('cn_mobile')).toBe(false);
    expect(cats.has('cn_id_card')).toBe(false);
    expect(cats.has('cn_uscc')).toBe(false);
    expect(cats.has('cn_plate')).toBe(false);
    expect(cats.has('cn_ethnicity')).toBe(false);
    expect(resolved.some((r) => r.original === '13800138000')).toBe(false);
    expect(resolved.some((r) => r.original === '11010519491231002X')).toBe(false);
    expect(resolved.some((r) => r.original === '汉族')).toBe(false);
  });

  it('infers English spreadsheet column policies and falls back empty headers to Col N', async () => {
    const csv = new TextEncoder().encode('Full Name,Email,,Salary\r\nAlice Smith,alice@acme.com,N/A,145000\r\n');
    const parsed = await parseSpreadsheetBuffer(csv.buffer, 'employees.csv', packEn);
    const cols = parsed.sheets[0].columns;

    expect(cols[0]).toMatchObject({ semanticHeader: 'Full Name', policy: 'redact_column', category: 'person' });
    expect(cols[1]).toMatchObject({ semanticHeader: 'Email', policy: 'redact_column', category: 'email' });
    expect(cols[2]).toMatchObject({ semanticHeader: 'Col 3' });
    expect(cols[3]).toMatchObject({
      semanticHeader: 'Salary',
      policy: 'redact_column',
      category: 'amount',
      transformKind: 'affine_number',
    });
  });

  it('maps nym-pii-multilingual-small labels cleanly and filters coarse standalone geo names', () => {
    expect(mapEnglishNerLabel('B-PER')).toBe('person');
    expect(mapEnglishNerLabel('I-GIVEN_NAME')).toBe('person');
    expect(mapEnglishNerLabel('I-SURNAME')).toBe('person');
    expect(mapEnglishNerLabel('B-COMPANY_NAME')).toBe('organization');
    expect(mapEnglishNerLabel('ORG')).toBe('organization');
    expect(mapEnglishNerLabel('STREET_ADDRESS')).toBe('address');
    expect(mapEnglishNerLabel('B-STREET_NAME')).toBe('address');
    expect(mapEnglishNerLabel('B-BUILDING_NUMBER')).toBe('address');
    expect(mapEnglishNerLabel('CITY')).toBeNull();
    expect(mapEnglishNerLabel('USERNAME')).toBeNull();
    expect(mapEnglishNerLabel('SSN')).toBeNull();
    expect(mapEnglishNerLabel('CREDIT_DEBIT_CARD')).toBeNull();
    expect(mapEnglishNerLabel('EMAIL')).toBeNull();

    const rawHits: RawDetection[] = [
      { original: 'New York', category: 'address', start: 0, end: 8, source: 'ner' },
      { original: '742', category: 'address', start: 9, end: 12, source: 'ner' },
      { original: '742 Evergreen Terrace', category: 'address', start: 10, end: 31, source: 'ner' },
      { original: 'Clara Vance', category: 'person', start: 33, end: 44, source: 'ner' },
    ];
    const filtered = filterEnglishNerDetections(rawHits);
    expect(filtered.map((d) => d.original)).toEqual(['742 Evergreen Terrace', 'Clara Vance']);
  });
});
