import {
  createAmountRule,
  createBankCardRule,
  createCardSecurityRule,
  createCryptoRule,
  createDateRule,
  createDobRule,
  createEmailRule,
  createNetworkRule,
  createPassportRule,
  createSecretRule,
  createSwiftBicRule,
  createVinRule,
  type CategorySpec,
  type HeaderKeywordRuleSpec,
  type RuleGroupSpec,
  type RulePack,
} from '@docveil/core/engine';
import { EnglishNerProvider } from './ner';
import {
  isValidAuAbn,
  isValidAuAcn,
  isValidAuTfn,
  isValidCaSin,
  isValidDeTaxId,
  isValidEsNifNie,
  isValidEuVat,
  isValidIban,
  isValidItFiscalCode,
  isValidNanpPhone,
  isValidPlPesel,
  isValidSgNricFin,
  isValidUkNhs,
  isValidUkNino,
  isValidUsAbaRouting,
  isValidUsDea,
  isValidUsEin,
  isValidUsNpi,
  isValidUsSsn,
} from './validators';

const EN_ORG_LEADING_WORDS = new Set([
  'the', 'a', 'an', 'at', 'in', 'by', 'from', 'with', 'for', 'to', 'on', 'as', 'of',
]);

function trimEnglishOrgLeadingPrefix(value: string): { trimLeft: number; trimRight: number } {
  const words = value.split(/[ \t]+/);
  if (words.length >= 3 && EN_ORG_LEADING_WORDS.has(words[0].toLowerCase())) {
    const match = /^\S+[ \t]+/.exec(value);
    if (match) {
      return { trimLeft: match[0].length, trimRight: 0 };
    }
  }
  return { trimLeft: 0, trimRight: 0 };
}

const EN_GROUPS: RuleGroupSpec[] = [
  { id: 'semantic', label: 'People, organizations & addresses', order: 1 },
  { id: 'universal', label: 'Universal IDs, network & credentials', order: 2 },
  {
    id: 'international',
    label: 'Regional IDs & banking (US, UK, EU, CA, AU, SG)',
    order: 3,
  },
  { id: 'healthcare', label: 'Healthcare & clinical (HIPAA / PHI)', order: 4 },
];

const EN_CATEGORIES: CategorySpec[] = [
  // Group A: Semantic
  {
    id: 'person',
    groupId: 'semantic',
    label: 'Person Name',
    description: 'Local NER detection for personal names across English and European text',
    placeholderPrefix: 'PERSON_',
    defaultEnabled: true,
    color: 'indigo',
  },
  {
    id: 'organization',
    groupId: 'semantic',
    label: 'Organization',
    description:
      'Companies with legal suffixes (Inc., LLC, Ltd., Corp., GmbH, PLC) & NER institutions',
    placeholderPrefix: 'ORG_',
    defaultEnabled: true,
    color: 'violet',
    regexRules: [
      {
        category: 'organization',
        source: 'rule',
        pattern:
          /\b[A-Z][A-Za-z0-9&'.-]*(?:[ \t]+(?:[A-Z][A-Za-z0-9&'.-]*|of|for|and|the|&)){0,4}[ \t]+(?:Inc\.?|LLC|L\.L\.C\.|Ltd\.?|Limited|Corp\.?|Corporation|Co\.,?[ \t]*Ltd\.?|LLP|PLC|GmbH|Pty[ \t]+Ltd\.?|S\.A\.S\.?|B\.V\.|N\.V\.)(?=\s|$|[,.;:!?)\]])/g,
        trimMatch: trimEnglishOrgLeadingPrefix,
      },
    ],
  },
  {
    id: 'address',
    groupId: 'semantic',
    label: 'Street Address',
    description: 'Specific street/building/unit addresses without over-masking standalone cities',
    placeholderPrefix: 'ADDRESS_',
    defaultEnabled: true,
    color: 'blue',
    regexRules: [
      {
        category: 'address',
        source: 'rule',
        pattern:
          /\b\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,4}\s+(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Lane|Ln\.?|Way|Court|Ct\.?|Terrace|Place|Pl\.?|Parkway|Pkwy\.?|Circle|Cir\.?)(?:,\s*(?:Apt|Suite|Ste|Unit|#)\s*[A-Za-z0-9-]+)?\b/gi,
      },
    ],
  },

  // Group B: Universal & Secrets
  createEmailRule({
    label: 'Email',
    description: 'Standard email addresses',
    placeholderPrefix: 'EMAIL_',
  }),
  createBankCardRule({
    label: 'Payment Card',
    description: '13–19 digit card numbers verified with Luhn checksum',
    placeholderPrefix: 'CARD_',
  }),
  createCardSecurityRule({
    label: 'Card CVV & Expiry',
    description: 'Card verification codes (CVV/CVC/CID) and expiration dates with context guard',
    placeholderPrefix: 'CVV_',
  }),
  createPassportRule({
    label: 'Passport',
    description: 'ICAO passport numbers with context guard',
    placeholderPrefix: 'PASSPORT_',
    contextPattern: /\b(?:passport|pass\s*no\.?)\b/i,
  }),
  createNetworkRule({
    label: 'URL, IP & MAC',
    description: 'HTTP(S) URLs, IPv4 (excludes versions), IPv6, and MAC hardware addresses',
    placeholderPrefix: 'URL_',
    urlStopChars: `\\s"'<>()\\[\\]{},;!?`,
  }),
  createSecretRule({
    label: 'Secrets, Keys & Auth',
    description:
      'PEM/SSH/PGP private keys, DB URIs, cloud/AI API keys, JWTs, Basic/Bearer auth & passwords',
    placeholderPrefix: 'SECRET_',
  }),
  createVinRule({
    label: 'Vehicle VIN',
    description: '17-char Vehicle Identification Numbers (ISO 3779 check digit & EU context)',
    placeholderPrefix: 'VIN_',
    contextPattern: /\b(?:VIN|Vehicle\s+ID(?:entification)?)\b/i,
  }),
  createSwiftBicRule({
    label: 'SWIFT / BIC',
    description: '8 or 11 character ISO 9362 bank identifier codes with context guard',
    placeholderPrefix: 'BIC_',
    contextPattern: /\b(?:SWIFT|BIC|Bank\s+Code)\b/i,
  }),
  createDobRule({
    label: 'Date of Birth',
    description: 'Personal birth dates anchored by DOB / Date of Birth / Born context',
    placeholderPrefix: 'DOB_',
    pattern:
      /\b(?:DOB|Date\s+of\s+Birth|Birth\s*date|Born(?:\s+on)?)\s*[:：]?\s*((?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}))/gi,
  }),
  createDateRule({
    label: 'Calendar Date',
    description: 'General calendar dates in text (enable when timeline dates must be masked)',
    placeholderPrefix: 'DATE_',
    pattern:
      /\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})\b/g,
  }),
  createCryptoRule({
    label: 'Crypto Address',
    description: 'Bitcoin Bech32/Taproot (BIP-173/350) and contextual BTC/ETH/TRON addresses',
    placeholderPrefix: 'CRYPTO_',
    contextPattern: /\b(?:bitcoin|btc|ethereum|eth|usdt|trc20|erc20|wallet|crypto|address)\b/i,
  }),
  createAmountRule({
    label: 'Monetary Amount',
    description: 'Amounts with currency symbols or codes ($, €, £, USD, EUR, GBP)',
    placeholderPrefix: 'AMOUNT_',
    pattern:
      /(?:[$€£]\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s*(?:k|K|M|B))?|\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*(?:USD|EUR|GBP|CAD|AUD|CHF)\b)/g,
  }),

  // Group C: Regional IDs & Banking
  {
    id: 'intl_phone',
    groupId: 'international',
    label: 'Phone Number',
    description: 'E.164 international (+1/+44/+33/+49), NANP, and UK local phone formats',
    placeholderPrefix: 'PHONE_',
    defaultEnabled: true,
    color: 'emerald',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `intl_phone:${original.replace(/[\s.-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'intl_phone',
        source: 'rule',
        pattern:
          /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?\d{3,4}[\s.-]?\d{3,4}|(?:\d{1,4}[\s.-]?){2,5}\d{2,4})|\(\d{3}\)\s?\d{3}[-\s]\d{4})(?!\d)/g,
        validator: (val) => {
          const len = val.replace(/\D/g, '').length;
          return len >= 8 && len <= 15;
        },
      },
      {
        category: 'intl_phone',
        source: 'rule',
        pattern: /(?<!\d)[2-9]\d{2}([-.\s])\d{3}\1\d{4}(?!\d)/g,
        validator: (val) => isValidNanpPhone(val),
      },
      {
        category: 'intl_phone',
        source: 'rule',
        pattern:
          /(?<!\d)0(?:7\d{3}[\s-]?\d{3}[\s-]?\d{3}|2\d[\s-]?\d{4}[\s-]?\d{4}|1\d{2,3}[\s-]?\d{3}[\s-]?\d{3,4})(?!\d)/g,
        contextPattern: /\b(?:phone|tel|telephone|mobile|cell|call)\b/i,
        contextWindow: 24,
      },
    ],
  },
  {
    id: 'us_ssn',
    groupId: 'international',
    label: 'US SSN / ITIN',
    description: 'XXX-XX-XXXX with area validation and context guard for unhyphenated digits',
    placeholderPrefix: 'SSN_',
    defaultEnabled: true,
    color: 'rose',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `us_ssn:${original.replace(/[\s.-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'us_ssn',
        source: 'rule',
        pattern: /(?<!\d)\d{3}-\d{2}-\d{4}(?!\d)/g,
        validator: (val) => isValidUsSsn(val),
      },
      {
        category: 'us_ssn',
        source: 'rule',
        pattern: /(?<!\d)\d{9}(?!\d)/g,
        contextPattern: /\b(?:SSN|ITIN|Social\s+Security)\b/i,
        contextWindow: 24,
        validator: (val) => isValidUsSsn(val),
      },
    ],
  },
  {
    id: 'uk_id',
    groupId: 'international',
    label: 'UK NINO & NHS',
    description: 'UK National Insurance Numbers (HMRC format) and 10-digit Mod-11 NHS numbers',
    placeholderPrefix: 'UK_ID_',
    defaultEnabled: true,
    color: 'rose',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `uk_id:${original.replace(/[\s-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'uk_id',
        source: 'strong_rule',
        pattern:
          /\b[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z](?:\s?\d{2}){3}\s?[A-D]\b/gi,
        validator: (val) => isValidUkNino(val),
      },
      {
        category: 'uk_id',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{3}[\s-]?\d{3}[\s-]?\d{4}(?!\d)/g,
        contextPattern: /\b(?:NHS|National\s+Health)\b/i,
        contextWindow: 24,
        validator: (val) => isValidUkNhs(val),
      },
    ],
  },
  {
    id: 'ca_sin',
    groupId: 'international',
    label: 'Canada SIN',
    description: '9-digit Canadian Social Insurance Numbers with Luhn checksum & context guard',
    placeholderPrefix: 'CA_SIN_',
    defaultEnabled: true,
    color: 'rose',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `ca_sin:${original.replace(/[\s-]/g, '')}`,
    regexRules: [
      {
        category: 'ca_sin',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{3}[\s-]?\d{3}[\s-]?\d{3}(?!\d)/g,
        contextPattern: /\b(?:SIN|Social\s+Insurance)\b/i,
        contextWindow: 24,
        validator: (val) => isValidCaSin(val),
      },
    ],
  },
  {
    id: 'au_id',
    groupId: 'international',
    label: 'Australia TFN / ABN / ACN',
    description: 'Australian Tax File, Business, and Company Numbers with weighted checksums',
    placeholderPrefix: 'AU_ID_',
    defaultEnabled: true,
    color: 'rose',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `au_id:${original.replace(/[\s-]/g, '')}`,
    regexRules: [
      {
        category: 'au_id',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{2}[\s-]?\d{3}[\s-]?\d{3}[\s-]?\d{3}(?!\d)/g,
        contextPattern: /\b(?:ABN|Australian\s+Business)\b/i,
        contextWindow: 24,
        validator: (val) => isValidAuAbn(val),
      },
      {
        category: 'au_id',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{3}[\s-]?\d{3}[\s-]?\d{2,3}(?!\d)/g,
        contextPattern: /\b(?:TFN|Tax\s+File)\b/i,
        contextWindow: 24,
        validator: (val) => isValidAuTfn(val),
      },
      {
        category: 'au_id',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{3}[\s-]?\d{3}[\s-]?\d{3}(?!\d)/g,
        contextPattern: /\b(?:ACN|Australian\s+Company)\b/i,
        contextWindow: 24,
        validator: (val) => isValidAuAcn(val),
      },
    ],
  },
  {
    id: 'eu_national_id',
    groupId: 'international',
    label: 'EU National IDs (DE/ES/IT/PL)',
    description:
      'German Steuer-IdNr, Spanish NIF/NIE, Italian Codice Fiscale, and Polish PESEL with checksums',
    placeholderPrefix: 'EU_ID_',
    defaultEnabled: true,
    color: 'rose',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `eu_national_id:${original.replace(/[\s-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'eu_national_id',
        source: 'strong_rule',
        pattern: /\b[A-Z]{6}\d{2}[ABCDEHLMPRST]\d{2}[A-Z]\d{3}[A-Z]\b/gi,
        validator: (val) => isValidItFiscalCode(val),
      },
      {
        category: 'eu_national_id',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{11}(?!\d)/g,
        contextPattern: /\b(?:Steuer-?IdNr\.?|Steueridentifikationsnummer|Tax\s*ID)\b/i,
        contextWindow: 28,
        validator: (val) => isValidDeTaxId(val),
      },
      {
        category: 'eu_national_id',
        source: 'strong_rule',
        pattern: /\b(?:[XYZ]-?\d{7}-?[A-Z]|\d{8}-?[A-Z])\b/gi,
        contextPattern: /\b(?:NIF|NIE|DNI)\b/i,
        contextWindow: 24,
        validator: (val) => isValidEsNifNie(val),
      },
      {
        category: 'eu_national_id',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{11}(?!\d)/g,
        contextPattern: /\bPESEL\b/i,
        contextWindow: 24,
        validator: (val) => isValidPlPesel(val),
      },
    ],
  },
  {
    id: 'sg_nric',
    groupId: 'international',
    label: 'Singapore NRIC / FIN',
    description: 'Singapore NRIC and FIN numbers verified with Mod-11 check letter',
    placeholderPrefix: 'SG_ID_',
    defaultEnabled: true,
    color: 'rose',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `sg_nric:${original.trim().toUpperCase()}`,
    regexRules: [
      {
        category: 'sg_nric',
        source: 'strong_rule',
        pattern: /\b[STFGM]\d{7}[A-Z]\b/gi,
        contextPattern: /\b(?:NRIC|FIN|Singapore\s+ID)\b/i,
        contextWindow: 24,
        validator: (val) => isValidSgNricFin(val),
      },
    ],
  },
  {
    id: 'driver_license',
    groupId: 'international',
    label: "Driver's License",
    description: 'US/CA/UK driver license numbers and UK DVLA 16-char codes with context guard',
    placeholderPrefix: 'DL_',
    defaultEnabled: true,
    color: 'blue',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `driver_license:${original.replace(/[\s-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'driver_license',
        source: 'rule',
        pattern: /\b[A-Z9]{5}\d[0156]\d(?:[0-2]\d|3[01])\d[A-Z9]{2}\d[A-Z]{2}\b/gi,
        contextPattern: /\b(?:driver'?s?\s*licen[cs]e|driving\s*licen[cs]e|DVLA|DL)\b/i,
        contextWindow: 28,
      },
      {
        category: 'driver_license',
        source: 'rule',
        pattern:
          /\b(?:driver'?s?\s*licen[cs]e(?:\s*(?:no\.?|number|#))?|driving\s*licen[cs]e(?:\s*(?:no\.?|number|#))?|DL\s*(?:no\.?|#))\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{5,17})(?![A-Z0-9-])/gi,
        captureGroup: 1,
        validator: (val) => /\d{4,}/.test(val),
      },
    ],
  },
  {
    id: 'iban',
    groupId: 'international',
    label: 'IBAN',
    description: 'Validated via country length & ISO 7064 MOD-97 checksum',
    placeholderPrefix: 'IBAN_',
    defaultEnabled: true,
    color: 'amber',
    strongSampling: true,
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `iban:${original.trim().toLowerCase()}`,
    regexRules: [
      {
        category: 'iban',
        source: 'strong_rule',
        pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g,
        validator: (val) => isValidIban(val),
      },
    ],
  },
  {
    id: 'bank_routing',
    groupId: 'international',
    label: 'Bank Routing & Account',
    description: 'US ABA Routing (checksum), UK Sort Codes, and domestic bank account numbers',
    placeholderPrefix: 'BANK_ACCT_',
    defaultEnabled: true,
    color: 'amber',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `bank_routing:${original.replace(/[\s-]/g, '')}`,
    regexRules: [
      {
        category: 'bank_routing',
        source: 'strong_rule',
        pattern: /(?<!\d)\d{9}(?!\d)/g,
        contextPattern: /\b(?:ABA|routing(?:\s*(?:no\.?|number))?|RTN|MICR)\b/i,
        contextWindow: 28,
        validator: (val) => isValidUsAbaRouting(val),
      },
      {
        category: 'bank_routing',
        source: 'rule',
        pattern: /\b(?:sort\s*code)\s*[:#]?\s*(\d{2}-\d{2}-\d{2})(?!\d)/gi,
        captureGroup: 1,
      },
      {
        category: 'bank_routing',
        source: 'rule',
        pattern:
          /\b(?:bank\s*account(?:\s*(?:no\.?|number|#))?|account\s*(?:no\.?|number|#)|checking\s*(?:account|acct))\s*[:#]?\s*(\d{6,17})(?!\d)/gi,
        captureGroup: 1,
      },
    ],
  },
  {
    id: 'tax_id',
    groupId: 'international',
    label: 'US EIN & EU/UK/CH/NO VAT',
    description: 'US EIN (IRS prefix check) & EU-27/GB/CH/NO VAT numbers with context guard',
    placeholderPrefix: 'TAX_ID_',
    defaultEnabled: false,
    color: 'rose',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `tax_id:${original.replace(/[\s.-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'tax_id',
        source: 'rule',
        pattern: /\b\d{2}-\d{7}\b/g,
        contextPattern: /\b(?:EIN|Tax\s*ID|TIN|Federal\s+ID)\b/i,
        contextWindow: 24,
        validator: (val) => isValidUsEin(val),
      },
      {
        category: 'tax_id',
        source: 'rule',
        pattern:
          /\b(?:(?:AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|GB|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|NO)[A-Z0-9+*]{2,14}|CHE[\s.-]?\d{3}[\s.-]?\d{3}[\s.-]?\d{3}(?:\s?(?:MWST|TVA|IVA))?)\b/gi,
        contextPattern: /\b(?:VAT|GST|TIN|Tax\s*ID)\b/i,
        contextWindow: 24,
        validator: (val) => isValidEuVat(val),
      },
    ],
  },
  {
    id: 'postal_code',
    groupId: 'international',
    label: 'Postal / ZIP Code',
    description: 'US ZIP+4, contextual US 5-digit ZIP, UK Postcodes, and Canadian postal codes',
    placeholderPrefix: 'POSTAL_',
    defaultEnabled: false,
    color: 'blue',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'postal_code',
        source: 'rule',
        pattern: /(?<!\d)\d{5}-\d{4}(?!\d)/g,
        contextPattern: /\b(?:ZIP|postal|address|st\.?|ave\.?|rd\.?|blvd\.?|[A-Z]{2})\b/i,
        contextWindow: 28,
      },
      {
        category: 'postal_code',
        source: 'rule',
        pattern: /\b(?:ZIP(?:\s*Code)?|Postal\s*Code)\s*[:#]?\s*(\d{5})(?!\d)/gi,
        captureGroup: 1,
      },
      {
        category: 'postal_code',
        source: 'rule',
        pattern: /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[ABD-HJLNP-UW-Z]{2}\b/gi,
        contextPattern: /\b(?:postcode|postal\s*code|UK|London|address)\b/i,
        contextWindow: 28,
      },
      {
        category: 'postal_code',
        source: 'rule',
        pattern: /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][\s-]?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi,
        contextPattern: /\b(?:postal\s*code|Canada|CA|address)\b/i,
        contextWindow: 28,
      },
    ],
  },

  // Group D: Healthcare & Clinical (HIPAA / PHI)
  {
    id: 'medical_id',
    groupId: 'healthcare',
    label: 'Medical & Health ID',
    description: 'US NPI (Luhn), DEA registration, Medicare MBI, MRN, and health plan member IDs',
    placeholderPrefix: 'MED_ID_',
    defaultEnabled: false,
    color: 'pink',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `medical_id:${original.replace(/[\s-]/g, '').toUpperCase()}`,
    regexRules: [
      {
        category: 'medical_id',
        source: 'strong_rule',
        pattern: /(?<!\d)[12]\d{9}(?!\d)/g,
        contextPattern: /\b(?:NPI|National\s+Provider)\b/i,
        contextWindow: 24,
        validator: (val) => isValidUsNpi(val),
      },
      {
        category: 'medical_id',
        source: 'strong_rule',
        pattern: /\b[ABCDEFGHJKLMPRSTUX][A-Z9]\d{7}\b/gi,
        contextPattern: /\b(?:DEA|Drug\s+Enforcement)\b/i,
        contextWindow: 24,
        validator: (val) => isValidUsDea(val),
      },
      {
        category: 'medical_id',
        source: 'rule',
        pattern:
          /\b[1-9][AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y]{2}\d{2}\b/gi,
        contextPattern: /\b(?:MBI|Medicare)\b/i,
        contextWindow: 24,
      },
      {
        category: 'medical_id',
        source: 'rule',
        pattern:
          /\b(?:MRN|Medical\s+Record(?:\s*(?:No\.?|Number|#))?|Patient\s*ID|Member\s*ID|Policy\s*(?:No\.?|Number|#)|Subscriber\s*ID)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{4,20})(?![A-Z0-9-])/gi,
        captureGroup: 1,
        validator: (val) => /\d{3,}/.test(val),
      },
    ],
  },
  {
    id: 'icd10_code',
    groupId: 'healthcare',
    label: 'ICD-10 Diagnosis Code',
    description: 'WHO / US ICD-10-CM diagnostic codes with clinical context guard',
    placeholderPrefix: 'ICD10_',
    defaultEnabled: false,
    color: 'pink',
    textOnlyInSpreadsheet: true,
    normalizeKey: (original) => `icd10_code:${original.trim().toUpperCase()}`,
    regexRules: [
      {
        category: 'icd10_code',
        source: 'rule',
        pattern: /\b([A-TV-Z]\d{2}(?:\.[0-9A-Za-z]{1,4})?)\b/g,
        contextPattern: /\b(?:ICD-?10(?:-CM)?|diagnosis(?:\s+code)?|dx)\b/i,
        contextWindow: 32,
        validator: (val, fullText, start) => {
          if (val.includes('.')) return true;
          const snippet = fullText.slice(Math.max(0, start - 32), Math.min(fullText.length, start + val.length + 32));
          return /\b(?:ICD-?10(?:-CM)?|diagnosis(?:\s+code)?)\b/i.test(snippet);
        },
      },
    ],
  },
];

const EN_HEADER_KEYWORD_RULES: HeaderKeywordRuleSpec[] = [
  {
    pattern: /(ssn|social[\s_-]?security|itin)/i,
    policy: 'redact_column',
    category: 'us_ssn',
  },
  {
    pattern: /(nino|national[\s_-]?insurance|nhs)/i,
    policy: 'redact_column',
    category: 'uk_id',
  },
  {
    pattern: /(\bsin\b|social[\s_-]?insurance)/i,
    policy: 'redact_column',
    category: 'ca_sin',
  },
  {
    pattern: /(\btfn\b|\babn\b|\bacn\b|tax[\s_-]?file)/i,
    policy: 'redact_column',
    category: 'au_id',
  },
  {
    pattern: /(pesel|codice[\s_-]?fiscale|steuer)/i,
    policy: 'redact_column',
    category: 'eu_national_id',
  },
  {
    pattern: /(nric|\bfin\b)/i,
    policy: 'redact_column',
    category: 'sg_nric',
  },
  {
    pattern: /(driver[\s'_-]?s?[\s_-]?licen[cs]e|driving[\s_-]?licen[cs]e|\bdvla\b)/i,
    policy: 'redact_column',
    category: 'driver_license',
  },
  {
    pattern: /(iban)/i,
    policy: 'redact_column',
    category: 'iban',
  },
  {
    pattern: /(routing[\s_-]?(?:no|number)?|\baba\b|sort[\s_-]?code|bank[\s_-]?account)/i,
    policy: 'redact_column',
    category: 'bank_routing',
  },
  {
    pattern: /(swift|bic)/i,
    policy: 'redact_column',
    category: 'swift_bic',
  },
  {
    pattern: /(cvv|cvc|card[\s_-]?exp|expir)/i,
    policy: 'redact_column',
    category: 'card_security',
  },
  {
    pattern: /(payment[\s_-]?card|bank[\s_-]?card|card[\s_-]?no|account[\s_-]?no|credit[\s_-]?card)/i,
    policy: 'redact_column',
    category: 'bank_card',
  },
  {
    pattern: /(tax[\s_-]?id|ein|vat[\s_-]?id|tin)/i,
    policy: 'redact_column',
    category: 'tax_id',
  },
  {
    pattern: /(\bvin\b|vehicle[\s_-]?id)/i,
    policy: 'redact_column',
    category: 'vin',
  },
  {
    pattern: /(mrn|npi|dea|\bmbi\b|medical[\s_-]?record|patient[\s_-]?id|member[\s_-]?id)/i,
    policy: 'redact_column',
    category: 'medical_id',
  },
  {
    pattern: /(icd[\s_-]?10|diagnosis[\s_-]?code)/i,
    policy: 'redact_column',
    category: 'icd10_code',
  },
  {
    pattern: /(mobile|cell[\s_-]?phone|telephone|phone|tel\b|contact[\s_-]?no)/i,
    policy: 'redact_column',
    category: 'intl_phone',
  },
  {
    pattern: /(e-?mail)/i,
    policy: 'redact_column',
    category: 'email',
  },
  {
    pattern: /(full[\s_-]?name|first[\s_-]?name|last[\s_-]?name|contact[\s_-]?person|employee[\s_-]?name|customer[\s_-]?name|^name$)/i,
    policy: 'redact_column',
    category: 'person',
  },
  {
    pattern: /(company|organization|organisation|org[\s_-]?name|employer|vendor|client[\s_-]?name)/i,
    policy: 'redact_column',
    category: 'organization',
  },
  {
    pattern: /(zip[\s_-]?code|postal[\s_-]?code|postcode)/i,
    policy: 'redact_column',
    category: 'postal_code',
  },
  {
    pattern: /(crypto|wallet[\s_-]?address|bitcoin|ethereum)/i,
    policy: 'redact_column',
    category: 'crypto',
  },
  {
    pattern: /(street|address)/i,
    policy: 'redact_column',
    category: 'address',
  },
  {
    pattern: /(passport)/i,
    policy: 'redact_column',
    category: 'passport',
  },
  {
    pattern: /(password|passwd|secret|token|api[\s_-]?key)/i,
    policy: 'redact_column',
    category: 'secret',
  },
  {
    pattern: /(amount|salary|wage|price|revenue|cost|budget|balance|compensation|bonus)/i,
    policy: 'redact_column',
    category: 'amount',
    transformKind: 'affine_number',
  },
  {
    pattern: /(dob|date[\s_-]?of[\s_-]?birth|birthday)/i,
    policy: 'redact_column',
    category: 'dob',
  },
  {
    pattern: /(hire[\s_-]?date|start[\s_-]?date|end[\s_-]?date|\bdate\b)/i,
    policy: 'redact_column',
    category: 'custom',
    transformKind: 'date_shift',
  },
  {
    pattern: /(remark|remarks|note|notes|description|comment|comments|summary|memo)/i,
    policy: 'content_scan',
    category: 'custom',
  },
];

export const packEn: RulePack = {
  id: 'en',
  groups: EN_GROUPS,
  categories: EN_CATEGORIES,
  spreadsheet: {
    headerKeywordRules: EN_HEADER_KEYWORD_RULES,
    fallbackColumnPrefix: 'Col ',
  },
  createNerProvider: () => new EnglishNerProvider(),
  defaultModelBaseUrl: '/models/en-ner',
  builtinPlaceholderPrefixes: [
    ...EN_CATEGORIES.map((c) => c.placeholderPrefix),
    'CUSTOM_',
  ],
  customPlaceholderPrefix: 'CUSTOM_',
  unknownPlaceholderPrefix: 'ENTITY_',
  allowFullwidthBrackets: false,
  defaults: {
    whitelistRaw: '# One term per line; lines starting with # are comments\nPlaintiff\nDefendant',
    customTermsRaw: '# One custom sensitive term per line\n',
    sampleText: `Client: Acme Global LLC (Contact: Alice Johnson, alice.johnson@acmeglobal.com)
Address: 742 Evergreen Terrace, Apt 4B, DOB: 1990-05-12
Phone: +1 (415) 555-0199, SSN: 123-45-6789, UK NINO: JY 12 34 56 C
IBAN: DE89 3704 0044 0532 0130 00, Payment Card: 4532 0151 1283 0366 (CVV: 222, Exp: 08/29)
API Key: sk-proj-1234567890abcdefghijklmnop, Server: 192.168.10.24`,
  },
};
