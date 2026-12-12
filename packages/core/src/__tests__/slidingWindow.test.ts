import { describe, expect, it } from 'vitest';
import { SlidingWindowNerRunner, type TokenClassificationSpan } from '../engine';

describe('SlidingWindowNerRunner', () => {
  it('resolves spaced Chinese BERT WordPiece tokens and uncased mixed spans without start/end offsets', async () => {
    const runner = new SlidingWindowNerRunner();
    const text = '张伟在北京市海淀区现代城A座1502室签署合同，李娜备案。';

    const mockSpans: TokenClassificationSpan[] = [
      { entity_group: 'name', score: 0.97, word: '张 伟' },
      { entity_group: 'address', score: 0.99, word: '北 京 市 海 淀 区 现 代 城 a 座 1502 室' },
      { entity_group: 'name', score: 0.93, word: '李 娜' },
      { entity_group: 'address', score: 0.3, word: '低 分 噪 声' },
    ];

    const hits = await runner.detectWithClassifier(
      text,
      { person: true, organization: true, address: true },
      async () => mockSpans,
      (label) => (label === 'name' ? 'person' : label === 'address' ? 'address' : null),
    );

    expect(hits).toEqual([
      { start: 0, end: 2, original: '张伟', category: 'person', source: 'ner' },
      {
        start: 3,
        end: 19,
        original: '北京市海淀区现代城A座1502室',
        category: 'address',
        source: 'ner',
      },
      { start: 24, end: 26, original: '李娜', category: 'person', source: 'ner' },
    ]);
  });

  it('merges adjacent same-category sub-spans and trims trailing punctuation except periods', async () => {
    const runner = new SlidingWindowNerRunner();
    const text = 'Johnathan Miller works at Acme Robotics Inc., 742 Evergreen Terrace.';

    const mockSpans: TokenClassificationSpan[] = [
      { entity_group: 'GIVEN_NAME', score: 0.99, word: 'Johnathan', start: 0, end: 9 },
      { entity_group: 'SURNAME', score: 0.98, word: 'Miller', start: 10, end: 16 },
      { entity_group: 'COMPANY_NAME', score: 0.96, word: 'Acme Robotics Inc.,', start: 26, end: 45 },
      { entity_group: 'BUILDING_NUMBER', score: 0.95, word: '742', start: 46, end: 49 },
      { entity_group: 'STREET_NAME', score: 0.94, word: 'Evergreen Terrace', start: 50, end: 67 },
    ];

    const hits = await runner.detectWithClassifier(
      text,
      { person: true, organization: true, address: true },
      async () => mockSpans,
      (label) => {
        if (label === 'GIVEN_NAME' || label === 'SURNAME') return 'person';
        if (label === 'COMPANY_NAME') return 'organization';
        if (label === 'BUILDING_NUMBER' || label === 'STREET_NAME') return 'address';
        return null;
      },
    );

    expect(hits).toEqual([
      { start: 0, end: 16, original: 'Johnathan Miller', category: 'person', source: 'ner' },
      { start: 26, end: 44, original: 'Acme Robotics Inc.', category: 'organization', source: 'ner' },
      { start: 46, end: 67, original: '742 Evergreen Terrace', category: 'address', source: 'ner' },
    ]);
  });

  it('supports non-core CategoryIds and filters cached hits per enabledRules switches', async () => {
    const runner = new SlidingWindowNerRunner();
    const text = 'License D8472910, MRN HOSP-99421, DOB 05/12/1990.';

    const mockSpans: TokenClassificationSpan[] = [
      { entity_group: 'DRIVERS_LICENSE', score: 0.96, word: 'D8472910', start: 8, end: 16 },
      { entity_group: 'MEDICAL_RECORD_NUMBER', score: 0.94, word: 'HOSP-99421', start: 22, end: 32 },
      { entity_group: 'DATE_OF_BIRTH', score: 0.92, word: '05/12/1990', start: 38, end: 48 },
    ];

    const mapLabel = (label: string) => {
      if (label === 'DRIVERS_LICENSE') return 'driver_license';
      if (label === 'MEDICAL_RECORD_NUMBER') return 'medical_id';
      if (label === 'DATE_OF_BIRTH') return 'dob';
      return null;
    };

    const firstPass = await runner.detectWithClassifier(
      text,
      { driver_license: true, medical_id: false, dob: true },
      async () => mockSpans,
      mapLabel,
    );
    expect(firstPass.map((h) => `${h.category}:${h.original}`)).toEqual([
      'driver_license:D8472910',
      'dob:05/12/1990',
    ]);

    // Second pass reuses paragraph cache while reflecting newly enabled medical_id
    const secondPass = await runner.detectWithClassifier(
      text,
      { driver_license: true, medical_id: true, dob: false },
      async () => {
        throw new Error('should serve from paragraph cache');
      },
      mapLabel,
    );
    expect(secondPass.map((h) => `${h.category}:${h.original}`)).toEqual([
      'driver_license:D8472910',
      'medical_id:HOSP-99421',
    ]);
  });

  it('rejects mid-word ASCII subwords and ## continuations so Contact is never sliced mid-word', async () => {
    const runner = new SlidingWindowNerRunner();
    const mapLabel = (label: string) => {
      if (label === 'name') return 'person';
      if (label === 'company' || label === 'organization') return 'organization';
      return null;
    };

    const text =
      'Client: Acme Global LLC (Contact: Alice Johnson, alice.johnson@acmeglobal.com)';

    // Simulates BERT WordPiece subwords ("ac" inside Acme/Contact, "##me" continuation)
    // plus an explicit mid-word start/end span inside "Contact": none advance searchCursor,
    // so subsequent uncased "alice" + "johnson" still resolves to "Alice Johnson" (not the email).
    const mockSpans: TokenClassificationSpan[] = [
      { entity_group: 'company', score: 0.65, word: 'ac' },
      { entity_group: 'organization', score: 0.66, word: '##me' },
      { entity_group: 'organization', score: 0.88, word: 'ac', start: 29, end: 31 },
      { entity_group: 'name', score: 0.99, word: 'alice' },
      { entity_group: 'name', score: 0.99, word: 'johnson' },
    ];

    const hits = await runner.detectWithClassifier(
      text,
      { person: true, organization: true },
      async () => mockSpans,
      mapLabel,
    );

    expect(hits).toEqual([
      { start: 34, end: 47, original: 'Alice Johnson', category: 'person', source: 'ner' },
    ]);

    // When a valid boundary-aligned match follows a mid-word occurrence ("Contact" before "ac Corp"),
    // resolveWordOffsets skips the mid-word match and lands on the standalone word.
    const forwardText = 'Contact person at ac Corp';
    const forwardHits = await runner.detectWithClassifier(
      forwardText,
      { organization: true },
      async () => [{ entity_group: 'company', score: 0.72, word: 'ac' }],
      mapLabel,
    );
    expect(forwardHits).toEqual([
      { start: 18, end: 20, original: 'ac', category: 'organization', source: 'ner' },
    ]);
  });

  it('resolves Alice Johnson and 张三 in exact official sample contexts without mid-word drift', async () => {
    const runner = new SlidingWindowNerRunner();

    const enLine = 'Client: Acme Global LLC (Contact: Alice Johnson, alice.johnson@acmeglobal.com)';
    const enHits = await runner.detectWithClassifier(
      enLine,
      { person: true, organization: true, email: true },
      async () => [
        { entity_group: 'COMPANY_NAME', score: 0.9999, word: ' Acme Global LLC' },
        { entity_group: 'GIVEN_NAME', score: 0.9999, word: ' Alice' },
        { entity_group: 'SURNAME', score: 0.9999, word: ' Johnson' },
        { entity_group: 'EMAIL', score: 0.9999, word: ' alice.johnson@acmeglobal.com' },
      ],
      (label) => {
        if (label === 'GIVEN_NAME' || label === 'SURNAME') return 'person';
        if (label === 'COMPANY_NAME') return 'organization';
        if (label === 'EMAIL') return 'email';
        return null;
      },
    );
    expect(enHits).toEqual([
      { start: 8, end: 23, original: 'Acme Global LLC', category: 'organization', source: 'ner' },
      { start: 34, end: 47, original: 'Alice Johnson', category: 'person', source: 'ner' },
      {
        start: 49,
        end: 77,
        original: 'alice.johnson@acmeglobal.com',
        category: 'email',
        source: 'ner',
      },
    ]);

    const zhLine = '联系人：张三，手机 138-0013-8000，微信：zhangsan_dev，QQ：520085583';
    const zhHits = await runner.detectWithClassifier(
      zhLine,
      { person: true },
      async () => [{ entity_group: 'name', score: 0.85, word: '张 三' }],
      (label) => (label === 'name' ? 'person' : null),
    );
    expect(zhHits).toEqual([
      { start: 4, end: 6, original: '张三', category: 'person', source: 'ner' },
    ]);
  });
});
