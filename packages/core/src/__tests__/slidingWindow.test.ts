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
});
