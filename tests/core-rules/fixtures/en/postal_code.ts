import type { RuleTestSuite } from '../../schema';

export const postalCodeSuite: RuleTestSuite = {
  categoryId: 'postal_code',
  pack: 'en',
  title: 'Postal & ZIP Codes (US ZIP / ZIP+4, UK Postcode, Canada Postal Code)',
  detectionMode: 'deterministic',
  positives: [
    {
      name: 'US ZIP+4 with state/address context & 5-digit ZIP with explicit label',
      source: 'SEC Form 10-K Office Address & USPS Mailing Standard',
      text: 'San Francisco Office, CA 94105-1234; New York HQ ZIP Code: 10005; Regional Postal Code: 98101.',
      expected: ['94105-1234', '10005', '98101'],
    },
    {
      name: 'UK Royal Mail postcodes (London SW1A, W1B, E14) from official wire instructions',
      source: 'Barclays UK Wire Transfer Instructions (W1B 4HA / E14 5HP / SW1A 1AA)',
      text: 'UK Address Postcode: SW1A 1AA, London beneficiary postal code: W1B 4HA, Bank UK E14 5HP.',
      expected: ['SW1A 1AA', 'W1B 4HA', 'E14 5HP'],
    },
    {
      name: 'Canadian postal codes (excluding DFIOQUWZ per Canada Post spec)',
      source: 'Canada Post Corporate & Government Mailing Examples (K1A 0B1 / M5V 2T6)',
      text: 'Ottawa Canada Postal Code: K1A 0B1; Toronto CA office address M5V 2T6.',
      expected: ['K1A 0B1', 'M5V 2T6'],
    },
    {
      name: 'compact UK & Canadian postal codes without middle space',
      source: 'Address Standardization CSV Feed',
      text: 'London postcode SW1A2AA; Montreal Canada address H3B4W8.',
      expected: ['SW1A2AA', 'H3B4W8'],
    },
  ],
  negatives: [
    {
      name: 'bare 5-digit numbers without ZIP Code / Postal Code prefix',
      source: 'Order Quantities & Invoice Totals',
      text: 'Shipped 10005 units to warehouse 98101.',
      reason: '5-digit US ZIP requires explicit ZIP (Code)? or Postal Code prefix.',
    },
    {
      name: 'Canadian postal codes using forbidden letters D, F, I, O, Q, U, W, Z',
      source: 'Canada Post Character Exclusion Rules',
      text: 'Canada Postal Code: D1A 0B1, Canada Postal Code: F1A 0B1, Canada Postal Code: K1D 0B1, Canada Postal Code: K1A 0B1W.',
      reason: 'Canada Postal Code regex strictly excludes D, F, I, O, Q, U (and W/Z first pos).',
    },
    {
      name: 'malformed US ZIP+4 digit lengths or UK/CA codes without address/postal context',
      source: 'Malformed Input & Non-Postal Codes',
      text: 'Bad ZIP+4: CA 1234-5678, CA 12345-678; bare product SKUs SW1A 1AA and K1A 0B1.',
      reason: 'ZIP+4 enforces 5-4 digits; UK/CA postcodes require postal/address/country context.',
    },
  ],
  nerChecks: {
    en: {
      acceptedLabels: ['ZIP', 'ZIPCODE', 'ZIP_CODE', 'POSTAL_CODE', 'POSTCODE'],
      keptDetections: ['94105-1234', 'SW1A 1AA'],
      filteredOutDetections: ['ABCDE'],
    },
  },
  headerChecks: [
    { pack: 'en', headers: ['ZIP Code', 'Postal Code', 'Postcode'] },
  ],
};
