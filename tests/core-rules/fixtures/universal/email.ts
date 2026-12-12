import type { RuleTestSuite } from '../../schema';

export const emailSuite: RuleTestSuite = {
  categoryId: 'email',
  pack: 'both',
  title: 'Email Address (通用电子邮箱)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'corporate procurement notice contact emails (ZH/EN bilingual)',
      source: 'Public Procurement Notice & Vendor Onboarding Form',
      text: '项目采购联系邮箱：procurement.office@sinopec-example.cn，投标文件技术答疑请抄送 bid-support+2026@cloud-vendor.com.cn。',
      expected: [
        'procurement.office@sinopec-example.cn',
        'bid-support+2026@cloud-vendor.com.cn',
      ],
    },
    {
      name: 'SEC investor relations & legal counsel notice excerpt',
      source: 'SEC Form 8-K / Investor Relations Press Release Excerpt',
      text: 'For investor inquiries, contact ir.desk@northwind-corp.com or external counsel at m.henderson_esq@baker-law.co.uk prior to 5:00 PM EST.',
      expected: [
        'ir.desk@northwind-corp.com',
        'm.henderson_esq@baker-law.co.uk',
      ],
    },
    {
      name: 'Git commit author & RFC mail header style',
      source: 'Open Source Maintainer Commit & Advisory Header',
      text: 'Signed-off-by: Elena Rostova <elena.rostova@kernel-dev.org>\nSecurity-Contact: security-team@acme-systems.io',
      expected: [
        'elena.rostova@kernel-dev.org',
        'security-team@acme-systems.io',
      ],
    },
    {
      name: 'subdomain & multi-part TLD business emails inside table prose',
      source: 'International Supplier Directory Row',
      text: 'Vendor Portal Login: ap.emea@eu-west.logistics-example.co.jp | Escalation: ops_team%vip@mail.example.org',
      expected: [
        'ap.emea@eu-west.logistics-example.co.jp',
        'ops_team%vip@mail.example.org',
      ],
    },
  ],
  negatives: [
    {
      name: 'internal local hostnames without public TLD',
      source: 'Linux /etc/aliases & Local System Logs',
      text: 'Local delivery forwarded from root@localhost and postmaster@mailserver to admin@intranet.',
      reason: 'Email regex requires at least one dot and a 2+ char TLD.',
    },
    {
      name: 'social handles and npm scoped package names',
      source: 'Package Manifest & Social Mention Excerpt',
      text: 'Dependencies include @docveil/core and @types/node; reach out to @docveil_support on social channels.',
      reason: 'Leading @ handles and scoped packages have no local-part@domain.tld structure.',
    },
    {
      name: 'malformed incomplete email placeholders in form instructions',
      source: 'Web Form Validation Documentation',
      text: 'Invalid samples: alice@, @example.com, user@example.1, and plain text user(at)example.com.',
      reason: 'Regex rejects numeric TLDs and incomplete local/domain parts.',
    },
  ],
  nerChecks: {
    zh: {
      acceptedLabels: ['EMAIL', 'EMAIL_ADDRESS'],
      keptDetections: ['alice@example.cn'],
      filteredOutDetections: ['invalid-email-token'],
    },
    en: {
      acceptedLabels: ['EMAIL', 'EMAIL_ADDRESS'],
      keptDetections: ['alice@example.com'],
      filteredOutDetections: ['not-an-email'],
    },
  },
  headerChecks: [
    { pack: 'zh', headers: ['邮箱', '电子邮件', 'Email'] },
    { pack: 'en', headers: ['Email', 'E-mail'] },
  ],
};
