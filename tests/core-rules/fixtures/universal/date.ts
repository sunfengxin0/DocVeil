import type { RuleTestSuite } from '../../schema';

export const dateSuite: RuleTestSuite = {
  categoryId: 'date',
  pack: 'both',
  title: 'Calendar Date (普通日期)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Chinese public bidding & State Council notice dates',
      source: '政府采购招标公告正文摘录',
      text: '潜在投标人应于2026年9月20日至2026年9月27日获取文件，并于2026年10月15日递交投标文件，归档月份2026年10月。',
      expected: ['2026年9月20日', '2026年9月27日', '2026年10月15日', '2026年10月'],
      pack: 'zh',
    },
    {
      name: 'SEC Form 10-K & clinical discharge ISO/US slash dates',
      source: 'SEC Form 10-K & CMS Discharge Summary Excerpt',
      text: 'For the fiscal year ended December 31, 2026; admission date 10/12/2026, follow-up on 2026-10-27 and 10 Nov 2026.',
      expected: ['December 31, 2026', '10/12/2026', '2026-10-27', '10 Nov 2026'],
      pack: 'en',
    },
    {
      name: 'leap day Feb 29 in valid leap years (2024 / 2000)',
      source: 'Financial Settlement Calendar',
      text: 'Leap settlement on 2024-02-29 and historical benchmark 2000/02/29.',
      expected: ['2024-02-29', '2000/02/29'],
    },
    {
      name: 'DOB overlap priority yields to dob category while non-DOB stays date',
      source: 'HR Personnel File Excerpt',
      text: 'Hire Date: 2026-04-15, DOB: 1990-05-12.',
      expected: ['2026-04-15'],
      forbidden: ['1990-05-12'],
      pack: 'en',
    },
  ],
  negatives: [
    {
      name: 'impossible calendar dates (Feb 30, Apr 31, non-leap Feb 29)',
      source: 'Corrupted Spreadsheet Dates',
      text: 'Invalid entries: 2025-02-29, 2026-04-31, 2026年13月01日, February 30, 2026.',
      reason: 'isPlausibleDate validates real Gregorian calendar dates.',
    },
    {
      name: 'years outside 1900..2099',
      source: 'Historical Chronicle',
      text: 'Founded on 1898-05-04 and charter expires 2105-01-01.',
      reason: 'Year must fall within 1900..2099.',
    },
    {
      name: 'software versions and dotted IP-like numeric triples',
      source: 'Release Tag History',
      text: 'Released tag 2026.04.15 or 1.2.3.',
      reason: 'English/ZH general date patterns do not match dot-separated triples or short version tags.',
    },
  ],
};
