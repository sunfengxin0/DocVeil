import type { RuleTestSuite } from '../../schema';

export const dobSuite: RuleTestSuite = {
  categoryId: 'dob',
  pack: 'both',
  title: 'Date of Birth (出生日期 / DOB)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'Chinese HR onboarding & notarized certificate birth date formats',
      source: '中国企事业单位员工入职登记表与公证文书',
      text: '员工基本信息：出生日期：1990年5月12日，配偶出生年月：1992年11月，另附档案记录生于1988-03-24。',
      expected: ['1990年5月12日', '1992年11月', '1988-03-24'],
      pack: 'zh',
      expectedSource: 'strong_rule',
    },
    {
      name: 'CMS clinical discharge summary & US HR form MM/DD/YYYY DOB',
      source: 'CMS Inpatient Discharge Summary & US I-9 Form Excerpt',
      text: 'Patient Date of Birth: 11/14/1952. Secondary contact DOB: 1984-07-04.',
      expected: ['11/14/1952', '1984-07-04'],
      pack: 'en',
      expectedSource: 'strong_rule',
    },
    {
      name: 'English Month DD, YYYY and DD Month YYYY birth dates',
      source: 'UK/US Background Check & Passport Verification Record',
      text: 'Applicant Born on May 12, 1990 in Seattle; co-applicant Birthdate: 29 Feb 2000.',
      expected: ['May 12, 1990', '29 Feb 2000'],
      pack: 'en',
      expectedSource: 'strong_rule',
    },
    {
      name: 'Chinese DOB with slash/dot separators and English DOB label',
      source: '涉外健康体检表',
      text: '受检人 生日：1995/08/19，外籍同事 DOB: 1987.12.01。',
      expected: ['1995/08/19', '1987.12.01'],
      pack: 'zh',
      expectedSource: 'strong_rule',
    },
  ],
  negatives: [
    {
      name: 'leap-year & calendar-invalid dates (Feb 29 non-leap, month 13, day 32)',
      source: 'Corrupted Birth Registry Records',
      text: 'DOB: 1999-02-29, Date of Birth: 1990-13-01, 出生日期：2001年04月31日.',
      reason: 'isPlausibleDate enforces real calendar month lengths and leap year rules.',
    },
    {
      name: 'out-of-range historical or far-future dates (< 1900 or > 2099)',
      source: 'Historical Archive & Placeholder Dates',
      text: 'Born on 1885-06-15; placeholder DOB: 2150-01-01; 出生日期：1899年12月31日.',
      reason: 'isPlausibleDate restricts years to 1900..2099.',
    },
    {
      name: 'general document / contract dates without DOB prefix',
      source: 'Contract Signing & Meeting Minutes',
      text: 'Contract effective date: 2026-04-15, signing on May 12, 2026, 签订日期：2026年5月12日.',
      reason: 'dob requires explicit birth-date context prefix.',
    },
  ],
  headerChecks: [
    { pack: 'zh', headers: ['出生日期', '生日'] },
    { pack: 'en', headers: ['DOB', 'Date of Birth'] },
  ],
};
