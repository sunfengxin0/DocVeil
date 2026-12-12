import { describe, expect, it } from 'vitest';
import {
  SlidingWindowNerRunner,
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
  it('enforces DocVeil / docveil brand and storage isolation with zero Chinese characters in UI and pack metadata', () => {
    expect(enEditionConfig.editionId).toBe('docveil');
    expect(enEditionConfig.brandName).toBe('DocVeil');
    expect(enEditionConfig.storagePrefix).toBe('docveil');
    expect(enEditionConfig.defaultLocale).toBe('en');
    expect(enEditionConfig.locales && Object.keys(enEditionConfig.locales)).toEqual(['en']);
    expect(packEn.allowFullwidthBrackets).toBe(false);

    expect(JSON.stringify(enMessages)).not.toMatch(/[\u4e00-\u9fff]/);
    expect(JSON.stringify(packEn)).not.toMatch(/[\u4e00-\u9fff]/);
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
      'Phone: +1 (415) 555-0199, Alt: 415-555-0199, Email: john.doe@acme.com, Salary: $145,000 USD',
      'In Acme Robotics Inc., Address: 742 Evergreen Terrace, 123 Main Street',
      'We joined the team yesterday without incorporating any legal suffix.',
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
    expect(resolved.some((r) => r.category === 'organization' && r.original === 'Acme Robotics Inc.')).toBe(true);
    expect(resolved.some((r) => r.category === 'intl_phone' && r.original === '415-555-0199')).toBe(true);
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

  it('detects all newly added P0 and P1 English/International & HIPAA rules cleanly', () => {
    const enabledRules: Record<string, boolean> = { custom: true };
    for (const cat of packEn.categories) {
      enabledRules[cat.id] = true;
    }

    const text = [
      'UK NINO: JY 12 34 56 C, NHS No: 943 476 5919, UK Tel: 07700 900123',
      'Canada SIN: 146-454-285, AU TFN: 865 414 088, AU ABN: 51 824 753 556, AU ACN: 004 085 616',
      'DE Steuer-IdNr: 86095742719, ES NIF: 12345678Z, IT CF: RSSMRA85T10A562S, PL PESEL: 90051212349',
      'Singapore NRIC: S9012345I, DL#: DL123456, Sort Code: 20-00-00, ABA Routing: 021000021',
      'Bank Account #: 9876543210, EIN: 12-3456789, VAT: BE0412345614',
      'Address ZIP: 94105-1234, UK Postcode: SW1A 1AA, Canada Postal Code: K1A 0B1',
      'NPI: 1234567893, DEA: AB1234563, MBI: 1EG4-TE5-MK72, MRN: MRN-884210, ICD-10: E11.9',
      'DOB: May 12, 1990, Hire Date: 2026-04-15, VIN: 1HGCM82633A004352, BIC: DEUTDEFF500',
      'CVV: 222, Exp: 08/29, IPv6: 2001:db8::1, MAC: 00:1A:2B:3C:4D:5E',
      'SSH key: -----BEGIN OPENSSH PRIVATE KEY----- b3BlbnNzaC1rZXktdjEAAAAA -----END OPENSSH PRIVATE KEY-----',
    ].join('\n');

    const raw = runRuleEngine(text, { enabledRules, whitelist: [], customTerms: [] }, packEn);
    const resolved = resolveConflicts(raw, new Set());
    const pairs = resolved.map((r) => `${r.category}:${r.original}`);

    expect(pairs).toContain('uk_id:JY 12 34 56 C');
    expect(pairs).toContain('uk_id:943 476 5919');
    expect(pairs).toContain('intl_phone:07700 900123');
    expect(pairs).toContain('ca_sin:146-454-285');
    expect(pairs).toContain('au_id:865 414 088');
    expect(pairs).toContain('au_id:51 824 753 556');
    expect(pairs).toContain('au_id:004 085 616');
    expect(pairs).toContain('eu_national_id:86095742719');
    expect(pairs).toContain('eu_national_id:12345678Z');
    expect(pairs).toContain('eu_national_id:RSSMRA85T10A562S');
    expect(pairs).toContain('eu_national_id:90051212349');
    expect(pairs).toContain('sg_nric:S9012345I');
    expect(pairs).toContain('driver_license:DL123456');
    expect(pairs).toContain('bank_routing:20-00-00');
    expect(pairs).toContain('bank_routing:021000021');
    expect(pairs).toContain('bank_routing:9876543210');
    expect(pairs).toContain('tax_id:12-3456789');
    expect(pairs).toContain('tax_id:BE0412345614');
    expect(pairs).toContain('postal_code:94105-1234');
    expect(pairs).toContain('postal_code:SW1A 1AA');
    expect(pairs).toContain('postal_code:K1A 0B1');
    expect(pairs).toContain('medical_id:1234567893');
    expect(pairs).toContain('medical_id:AB1234563');
    expect(pairs).toContain('medical_id:1EG4-TE5-MK72');
    expect(pairs).toContain('medical_id:MRN-884210');
    expect(pairs).toContain('icd10_code:E11.9');
    expect(pairs).toContain('dob:May 12, 1990');
    expect(pairs).toContain('date:2026-04-15');
    expect(pairs).toContain('vin:1HGCM82633A004352');
    expect(pairs).toContain('swift_bic:DEUTDEFF500');
    expect(pairs).toContain('card_security:222');
    expect(pairs).toContain('card_security:08/29');
    expect(pairs).toContain('network:2001:db8::1');
    expect(pairs).toContain('network:00:1A:2B:3C:4D:5E');
    expect(resolved.some((r) => r.category === 'secret' && r.original.includes('OPENSSH PRIVATE KEY'))).toBe(true);
  });

  it('infers English spreadsheet column policies and falls back empty headers to Col N', async () => {
    const csv = new TextEncoder().encode(
      'Full Name,Email,,Salary,DOB,Hire Date,MRN,ABA Routing\r\nAlice Smith,alice@acme.com,N/A,145000,1990-05-12,2026-01-01,MRN-1001,021000021\r\n',
    );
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
    expect(cols[4]).toMatchObject({ semanticHeader: 'DOB', policy: 'redact_column', category: 'dob' });
    expect(cols[5]).toMatchObject({
      semanticHeader: 'Hire Date',
      policy: 'redact_column',
      category: 'custom',
      transformKind: 'date_shift',
    });
    expect(cols[6]).toMatchObject({ semanticHeader: 'MRN', policy: 'redact_column', category: 'medical_id' });
    expect(cols[7]).toMatchObject({ semanticHeader: 'ABA Routing', policy: 'redact_column', category: 'bank_routing' });
  });

  it('maps nym-pii-multilingual-small labels complementarily into packEn categories and filters noisy hits', () => {
    expect(mapEnglishNerLabel('B-PER')).toBe('person');
    expect(mapEnglishNerLabel('I-GIVEN_NAME')).toBe('person');
    expect(mapEnglishNerLabel('I-SURNAME')).toBe('person');
    expect(mapEnglishNerLabel('B-COMPANY_NAME')).toBe('organization');
    expect(mapEnglishNerLabel('ORG')).toBe('organization');
    expect(mapEnglishNerLabel('STREET_ADDRESS')).toBe('address');
    expect(mapEnglishNerLabel('B-STREET_NAME')).toBe('address');
    expect(mapEnglishNerLabel('B-BUILDING_NUMBER')).toBe('address');

    // Complementary structured PII mappings (not discarded)
    expect(mapEnglishNerLabel('SSN')).toBe('us_ssn');
    expect(mapEnglishNerLabel('CREDIT_DEBIT_CARD')).toBe('bank_card');
    expect(mapEnglishNerLabel('CVV')).toBe('card_security');
    expect(mapEnglishNerLabel('EMAIL')).toBe('email');
    expect(mapEnglishNerLabel('PHONE_NUMBER')).toBe('intl_phone');
    expect(mapEnglishNerLabel('IBAN')).toBe('iban');
    expect(mapEnglishNerLabel('ROUTING_NUMBER')).toBe('bank_routing');
    expect(mapEnglishNerLabel('SWIFT_BIC')).toBe('swift_bic');
    expect(mapEnglishNerLabel('PASSPORT')).toBe('passport');
    expect(mapEnglishNerLabel('DRIVERS_LICENSE')).toBe('driver_license');
    expect(mapEnglishNerLabel('TAX_ID')).toBe('tax_id');
    expect(mapEnglishNerLabel('GOVERNMENT_ID')).toBe('eu_national_id');
    expect(mapEnglishNerLabel('MEDICAL_RECORD_NUMBER')).toBe('medical_id');
    expect(mapEnglishNerLabel('DATE_OF_BIRTH')).toBe('dob');
    expect(mapEnglishNerLabel('DATE')).toBe('date');
    expect(mapEnglishNerLabel('ZIP_CODE')).toBe('postal_code');
    expect(mapEnglishNerLabel('MAC_ADDRESS')).toBe('network');
    expect(mapEnglishNerLabel('URL')).toBe('network');
    expect(mapEnglishNerLabel('API_KEY')).toBe('secret');
    expect(mapEnglishNerLabel('PASSWORD')).toBe('secret');

    // Coarse geo & unmapped categories remain ignored
    expect(mapEnglishNerLabel('CITY')).toBeNull();
    expect(mapEnglishNerLabel('COUNTRY')).toBeNull();
    expect(mapEnglishNerLabel('STATE')).toBeNull();
    expect(mapEnglishNerLabel('USERNAME')).toBeNull();
    expect(mapEnglishNerLabel('AGE')).toBeNull();

    const rawHits: RawDetection[] = [
      { original: 'New York', category: 'address', start: 0, end: 8, source: 'ner' },
      { original: '742', category: 'address', start: 9, end: 12, source: 'ner' },
      { original: '742 Evergreen Terrace', category: 'address', start: 10, end: 31, source: 'ner' },
      { original: 'Clara Vance', category: 'person', start: 33, end: 44, source: 'ner' },
      { original: 'not-an-email', category: 'email', start: 45, end: 57, source: 'ner' },
      { original: 'abc', category: 'card_security', start: 58, end: 61, source: 'ner' },
      { original: 'D8472910', category: 'driver_license', start: 62, end: 70, source: 'ner' },
      { original: 'HOSP-99421', category: 'medical_id', start: 71, end: 81, source: 'ner' },
    ];
    const filtered = filterEnglishNerDetections(rawHits);
    expect(filtered.map((d) => `${d.category}:${d.original}`)).toEqual([
      'address:742 Evergreen Terrace',
      'person:Clara Vance',
      'driver_license:D8472910',
      'medical_id:HOSP-99421',
    ]);
  });

  it('merges deterministic rules and complementary NER hits cleanly (rules win overlaps, NER fills gaps)', () => {
    const text = 'SSN 123-45-6789, license D8472910 without prefix, chart HOSP-99421, born March 1985.';
    const enabledRules = { ...buildDefaultEnabledRules(packEn), medical_id: true };
    const ruleHits = runRuleEngine(text, { enabledRules, whitelist: [], customTerms: [] }, packEn);

    const ssnIdx = text.indexOf('123-45-6789');
    const dlIdx = text.indexOf('D8472910');
    const mrnIdx = text.indexOf('HOSP-99421');
    const dobIdx = text.indexOf('March 1985');

    const nerHits = filterEnglishNerDetections([
      { original: '123-45-6789', category: 'us_ssn', start: ssnIdx, end: ssnIdx + 11, source: 'ner' },
      { original: 'D8472910', category: 'driver_license', start: dlIdx, end: dlIdx + 8, source: 'ner' },
      { original: 'HOSP-99421', category: 'medical_id', start: mrnIdx, end: mrnIdx + 10, source: 'ner' },
      { original: 'March 1985', category: 'dob', start: dobIdx, end: dobIdx + 10, source: 'ner' },
    ]);

    const resolved = resolveConflicts([...ruleHits, ...nerHits], new Set());
    expect(resolved.find((r) => r.original === '123-45-6789')?.source).toBe('rule');
    expect(resolved.find((r) => r.original === 'D8472910')).toMatchObject({
      category: 'driver_license',
      source: 'ner',
    });
    expect(resolved.find((r) => r.original === 'HOSP-99421')).toMatchObject({
      category: 'medical_id',
      source: 'ner',
    });
    expect(resolved.find((r) => r.original === 'March 1985')).toMatchObject({
      category: 'dob',
      source: 'ner',
    });
  });

  it('preserves Alice Johnson on official sampleText and prevents mid-word Contact redaction', async () => {
    const sampleText = packEn.defaults.sampleText;
    const enabledRules = buildDefaultEnabledRules(packEn);
    const ruleHits = runRuleEngine(sampleText, { enabledRules, whitelist: [], customTerms: [] }, packEn);

    const runner = new SlidingWindowNerRunner();
    const nerRaw = await runner.detectWithClassifier(
      sampleText,
      enabledRules,
      async (slice) => {
        if (slice.includes('Alice Johnson')) {
          return [
            { entity_group: 'COMPANY_NAME', score: 0.99995, word: ' Acme Global LLC' },
            { entity_group: 'GIVEN_NAME', score: 0.99999, word: ' Alice' },
            { entity_group: 'SURNAME', score: 0.99992, word: ' Johnson' },
            { entity_group: 'EMAIL', score: 0.99999, word: ' alice.johnson@acmeglobal.com' },
            { entity_group: 'COMPANY_NAME', score: 0.85, word: 'ac' },
          ];
        }
        return [];
      },
      mapEnglishNerLabel,
      (hits) => filterEnglishNerDetections(hits),
    );

    const resolved = resolveConflicts([...ruleHits, ...nerRaw], new Set());
    expect(resolved.find((r) => r.original === 'Alice Johnson')).toMatchObject({
      category: 'person',
      source: 'ner',
    });
    expect(resolved.find((r) => r.original === 'Acme Global LLC')).toMatchObject({
      category: 'organization',
      source: 'rule',
    });
    expect(resolved.some((r) => r.original === 'ac')).toBe(false);
  });
});
