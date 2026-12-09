import { describe, expect, it } from 'vitest';
import { expandManualMarks } from '@/engine/documents/manualMarks';
import { resolveConflicts } from '@/engine/merger';
import type { RawDetection } from '@/engine/rules';
import type { ManualMark } from '@/types';

describe('Manual mark cross-pill re-selection & override rules (ADR-0003)', () => {
  it('replaces a partially overlapping AI/NER span and leaves uncovered residue as plain text', () => {
    const text = '北京市朝阳区张三丰先生';
    const nerHits: RawDetection[] = [
      {
        start: 0,
        end: 6,
        original: '北京市朝阳区',
        category: 'address',
        source: 'ner',
      },
    ];
    const manualMarks: ManualMark[] = [
      {
        id: 'm1',
        text: '朝阳区张三丰',
        category: 'organization',
        applyAll: false,
        start: 3,
        end: 9,
      },
    ];

    const manualHits = expandManualMarks(text, manualMarks);
    const resolved = resolveConflicts([...nerHits, ...manualHits], new Set());

    expect(resolved).toHaveLength(1);
    expect(resolved[0]).toMatchObject({
      start: 3,
      end: 9,
      original: '朝阳区张三丰',
      category: 'organization',
      source: 'manual',
    });
  });

  it('lets a newer shorter manual mark override an older longer overlapping manual mark', () => {
    const text = '联系人：张三丰先生的手机';
    const manualMarks: ManualMark[] = [
      {
        id: 'm1',
        text: '张三丰先生',
        category: 'person',
        applyAll: false,
        start: 4,
        end: 9,
      },
      {
        id: 'm2',
        text: '张三丰',
        category: 'person',
        applyAll: false,
        start: 4,
        end: 7,
      },
    ];

    const manualHits = expandManualMarks(text, manualMarks);
    const resolved = resolveConflicts(manualHits, new Set());

    expect(resolved).toHaveLength(1);
    expect(resolved[0]).toMatchObject({
      start: 4,
      end: 7,
      original: '张三丰',
      source: 'manual',
    });
  });
});
