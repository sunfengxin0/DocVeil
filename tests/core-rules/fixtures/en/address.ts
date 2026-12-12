import type { RuleTestSuite } from '../../schema';

export const enAddressSuite: RuleTestSuite = {
  categoryId: 'address',
  pack: 'en',
  title: 'English Street Address (Street/Ave/Blvd/Terrace/Suite)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'wire transfer instructions beneficiary & bank street addresses',
      source: 'Bank of America & Barclays Official Wire Transfer Instructions',
      text: 'Beneficiary: 123 Financial Way, Suite 400, New York, NY 10001; Bank: 100 Seaport Street, Boston, MA; UK: 45 Regent Street, London; 1 Churchill Place, London.',
      expected: [
        '123 Financial Way, Suite 400',
        '100 Seaport Street',
        '45 Regent Street',
        '1 Churchill Place',
      ],
    },
    {
      name: 'directional prefix & apartment/unit street addresses',
      source: 'US Residential Lease & KYC Verification Record',
      text: 'Primary: 742 Evergreen Terrace, Apt 4B; Office: 1600 N. Pennsylvania Avenue, Ste 210; Warehouse: 880 W. Sunset Blvd.',
      expected: [
        '742 Evergreen Terrace, Apt 4B',
        '1600 N. Pennsylvania Avenue, Ste 210',
        '880 W. Sunset Blvd',
      ],
    },
    {
      name: 'Road, Drive, Lane, Court, Parkway & Circle suffixes',
      source: 'Corporate Campus Directory',
      text: 'Headquarters at 10 Infinite Loop Rd. and annex at 4500 Innovation Pkwy., Unit 12, or 22 Oakwood Ct.',
      expected: [
        '10 Infinite Loop Rd',
        '4500 Innovation Pkwy., Unit 12',
        '22 Oakwood Ct',
      ],
    },
    {
      name: 'US ZIP+4 combined with street address (both rules coexist cleanly)',
      source: 'SEC / IRS Correspondence Header',
      text: 'Mail to 500 Market Street, San Francisco, CA 94105-1234.',
      expected: ['500 Market Street'],
    },
  ],
  negatives: [
    {
      name: 'standalone cities, states, and countries without street number',
      source: 'SEC Form 10-K Jurisdiction Header',
      text: 'Incorporated in Delaware; offices in New York, Washington, D.C., London, and United Kingdom.',
      reason: 'Regex requires leading house/building number + street suffix.',
    },
    {
      name: 'street names in prose without leading house number',
      source: 'Travel Directions',
      text: 'Walk down Regent Street toward Main Avenue and cross Financial Way.',
      reason: 'Regex requires \\b\\d{1,6}\\s+ leading street number.',
    },
    {
      name: 'bare numbers without street suffix',
      source: 'Order Line Items',
      text: 'Order 742 items and 1600 units for 100 servers.',
      reason: 'Requires Street/Ave/Rd/Blvd/Dr/Way/Place/Terrace/etc. suffix.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['STREET_ADDRESS', 'B-STREET_NAME', 'B-BUILDING_NUMBER', 'MAILING_ADDRESS'],
      ignoredLabels: ['CITY', 'COUNTRY', 'STATE'],
      keptDetections: ['742 Evergreen Terrace', '100 Seaport Street'],
      filteredOutDetections: ['New York', '742', 'London'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['Street', 'Address', 'Mailing Address'] },
  ],
};
