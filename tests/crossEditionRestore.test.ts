import { describe, expect, it } from 'vitest';
import {
  buildEffectiveRestoreEntries,
  getCategoryColor,
  getCategoryLabelFromPack,
  parseImportedGlossaryJson,
  parseSpreadsheetBuffer,
  restoreSpreadsheetPreviewRows,
  scanRestoreTokens,
  type MappingEntry,
} from '@docveil/core/engine';
import { packEn } from '@docveil/pack-en';
import { packZh } from '@docveil/pack-zh';

describe('Cross-Edition Export Glossary v2 Compatibility & Restore Isolation', () => {
  it('restores a ZH Export Glossary v2 inside the EN edition and falls back unknown categories gracefully', () => {
    const zhGlossaryJson = JSON.stringify({
      version: 2,
      entries: [
        {
          id: 'zh-1',
          original: '张伟',
          normalizedKey: 'person:张伟',
          placeholder: '[人名1]',
          category: 'person',
          createdAt: 1700000000000,
        },
        {
          id: 'zh-2',
          original: '13800138000',
          normalizedKey: 'cn_mobile:13800138000',
          placeholder: '[手机1]',
          category: 'cn_mobile',
          createdAt: 1700000000001,
        },
      ] satisfies MappingEntry[],
      columnTransforms: [],
    });

    const parsedInEn = parseImportedGlossaryJson(zhGlossaryJson, 'zh-glossary.json', packEn);
    const effectiveInEn = buildEffectiveRestoreEntries([], parsedInEn.entries, {}, packEn);

    // Exact match still restores [人名1] and [手机1] in EN edition even though prefixes come from packZh
    const restoredHits = scanRestoreTokens('Contact [人名1] at [手机1].', effectiveInEn, {
      fullwidthCompat: packEn.allowFullwidthBrackets,
      rulePack: packEn,
    });
    expect(restoredHits).toHaveLength(2);
    expect(restoredHits[0]).toMatchObject({ matched: true, original: '张伟', category: 'person' });
    expect(restoredHits[1]).toMatchObject({ matched: true, original: '13800138000', category: 'cn_mobile' });

    // Unknown regional category (`cn_mobile` in EN, `us_ssn` in ZH) falls back cleanly to custom styling & safe label
    const fallbackColorEn = getCategoryColor('cn_mobile', packEn);
    const customColorEn = getCategoryColor('custom', packEn);
    expect(fallbackColorEn).toEqual(customColorEn);
    expect(getCategoryLabelFromPack('cn_mobile', packEn, 'Custom Term')).toBe('Custom Term');

    const fallbackColorZh = getCategoryColor('us_ssn', packZh);
    const customColorZh = getCategoryColor('custom', packZh);
    expect(fallbackColorZh).toEqual(customColorZh);
    expect(getCategoryLabelFromPack('us_ssn', packZh, '自定义敏感词')).toBe('自定义敏感词');
  });

  it('scopes unmatched yellow warnings strictly to active RulePack prefixes and honors allowFullwidthBrackets', () => {
    const importedOnlyZh: MappingEntry[] = [
      {
        id: 'e1',
        original: 'Alice',
        normalizedKey: 'person:Alice',
        placeholder: '[人名1]',
        category: 'person',
        createdAt: 1,
      },
    ];
    const reply = 'Matched: 【人名1】 and [人名1]; Unmatched ZH: [人名9]; Unmatched EN: [PERSON_9] [SSN_2]';

    // In ZH edition: fullwidth 【人名1】 matches, unmatched [人名9] produces warning, EN tags are ignored
    const zhHits = scanRestoreTokens(reply, importedOnlyZh, {
      fullwidthCompat: packZh.allowFullwidthBrackets,
      rulePack: packZh,
    });
    expect(zhHits.map((h) => ({ raw: h.rawToken, matched: h.matched }))).toEqual([
      { raw: '【人名1】', matched: true },
      { raw: '[人名1]', matched: true },
      { raw: '[人名9]', matched: false },
    ]);

    // In EN edition (allowFullwidthBrackets=false): halfwidth [人名1] restores via glossary, 【人名1】 is untouched, EN unmatched tags warn
    const enHits = scanRestoreTokens(reply, importedOnlyZh, {
      fullwidthCompat: packEn.allowFullwidthBrackets,
      rulePack: packEn,
    });
    expect(enHits.map((h) => ({ raw: h.rawToken, matched: h.matched }))).toEqual([
      { raw: '[人名1]', matched: true },
      { raw: '[PERSON_9]', matched: false },
      { raw: '[SSN_2]', matched: false },
    ]);
  });

  it('honors rulePack.allowFullwidthBrackets in spreadsheet preview restoration when fullwidthCompat is omitted', async () => {
    const csv = new TextEncoder().encode('Notes\r\n"Call 【PERSON_1】 or [PERSON_1]"\r\n');
    const parsed = await parseSpreadsheetBuffer(csv.buffer, 'notes.csv', packEn);
    const entries: MappingEntry[] = [
      {
        id: 'en-1',
        original: 'Alice',
        normalizedKey: 'person:Alice',
        placeholder: '[PERSON_1]',
        category: 'person',
        createdAt: 1,
      },
    ];

    const enRestored = restoreSpreadsheetPreviewRows(parsed, { entries, rulePack: packEn });
    expect(enRestored[0].rows[1][0]).toBe('Call 【PERSON_1】 or Alice');

    const zhRestored = restoreSpreadsheetPreviewRows(parsed, { entries, rulePack: packZh });
    expect(zhRestored[0].rows[1][0]).toBe('Call Alice or Alice');
  });
});
