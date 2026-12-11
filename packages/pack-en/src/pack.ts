import {
  createAmountRule,
  createBankCardRule,
  createEmailRule,
  createNetworkRule,
  createPassportRule,
  createSecretRule,
  type CategorySpec,
  type HeaderKeywordRuleSpec,
  type RuleGroupSpec,
  type RulePack,
} from '@docveil/core/engine';
import { DEFAULT_EN_MODEL_ID, EnglishNerProvider } from './ner';
import { isValidIban, isValidUsSsn } from './validators';

const EN_GROUPS: RuleGroupSpec[] = [
  { id: 'semantic', label: 'Group A: Semantic Entities (Local PII NER)', order: 1 },
  { id: 'universal', label: 'Group B: Universal & Secrets', order: 2 },
  { id: 'international', label: 'Group C: US, EU & International', order: 3 },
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
    description: 'Companies (Inc., LLC, Ltd., Corp.) & public institutions',
    placeholderPrefix: 'ORG_',
    defaultEnabled: true,
    color: 'violet',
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
  createPassportRule({
    label: 'Passport',
    description: 'ICAO passport numbers with context guard',
    placeholderPrefix: 'PASSPORT_',
    contextPattern: /\b(?:passport|pass\s*no\.?)\b/i,
  }),
  createNetworkRule({
    label: 'URL & IP',
    description: 'HTTP(S) URLs and valid IPv4 addresses (excludes version numbers)',
    placeholderPrefix: 'URL_',
    urlStopChars: `\\s"'<>()\\[\\]{},;!?`,
  }),
  createSecretRule({
    label: 'API Key & Secret',
    description: 'API keys (sk-, ghp_, AKIA), JWTs, and bearer credentials',
    placeholderPrefix: 'SECRET_',
  }),
  createAmountRule({
    label: 'Monetary Amount',
    description: 'Amounts with currency symbols or codes ($, €, £, USD, EUR, GBP)',
    placeholderPrefix: 'AMOUNT_',
    pattern:
      /(?:[$€£]\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s*(?:k|K|M|B))?|\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*(?:USD|EUR|GBP|CAD|AUD|CHF)\b)/g,
  }),

  // Group C: International / US & EU
  {
    id: 'intl_phone',
    groupId: 'international',
    label: 'Phone Number',
    description: 'E.164 international (+1/+44/+33/+49) & North American phone formats',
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
          /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\(\d{3}\)\s?\d{3}[-\s]\d{4})(?!\d)/g,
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
        pattern: /\b[A-Z]{2}\d{2}(?:[\s]?[A-Z0-9]{4}){2,7}(?:[\s]?[A-Z0-9]{1,4})?\b/g,
        validator: (val) => isValidIban(val),
      },
    ],
  },
  {
    id: 'tax_id',
    groupId: 'international',
    label: 'EIN / EU VAT',
    description: 'US EIN and EU VAT numbers with context guard',
    placeholderPrefix: 'TAX_ID_',
    defaultEnabled: false,
    color: 'rose',
    textOnlyInSpreadsheet: true,
    regexRules: [
      {
        category: 'tax_id',
        source: 'rule',
        pattern: /\b(?:\d{2}-\d{7}|(?:DE|FR|GB|IT|ES|NL|BE|AT|PL|SE)[A-Z0-9]{8,12})\b/g,
        contextPattern: /\b(?:EIN|VAT|TIN|Tax\s*ID)\b/i,
        contextWindow: 24,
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
    pattern: /(iban|routing[\s_-]?(?:no|number)?)/i,
    policy: 'redact_column',
    category: 'iban',
  },
  {
    pattern: /(bank[\s_-]?card|card[\s_-]?no|account[\s_-]?no|credit[\s_-]?card)/i,
    policy: 'redact_column',
    category: 'bank_card',
  },
  {
    pattern: /(tax[\s_-]?id|ein|vat[\s_-]?id|tin)/i,
    policy: 'redact_column',
    category: 'tax_id',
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
    pattern: /(street|address|zip[\s_-]?code|postal[\s_-]?code)/i,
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
    pattern: /(dob|date[\s_-]?of[\s_-]?birth|birthday|hire[\s_-]?date|start[\s_-]?date|end[\s_-]?date|\bdate\b)/i,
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
  defaultModelBaseUrl: `https://huggingface.co/${DEFAULT_EN_MODEL_ID}/resolve/main`,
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
Address: 742 Evergreen Terrace, Apt 4B
Phone: +1 (415) 555-0199, SSN: 123-45-6789
IBAN: DE89 3704 0044 0532 0130 00, Payment Card: 4532 0151 1283 0366
API Key: sk-proj-1234567890abcdefghijklmnop, Server: 192.168.10.24`,
  },
};
