import { isValidLuhn } from '@docveil/core/engine';

const IBAN_LENGTHS: Record<string, number> = {
  AD: 24, AE: 23, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24,
  DE: 22, DK: 18, EE: 20, ES: 24, FI: 18, FR: 27, GB: 22, GR: 27,
  HR: 21, HU: 28, IE: 22, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20,
  LV: 21, MC: 27, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24,
  SE: 24, SI: 19, SK: 24, SM: 27, TR: 26, UA: 29,
};

/**
 * International Bank Account Number validator (country length + ISO 7064 MOD-97).
 */
export function isValidIban(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const expectedLen = IBAN_LENGTHS[iban.slice(0, 2)];
  if (expectedLen && iban.length !== expectedLen) return false;

  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const ch = rearranged.charCodeAt(i);
    const expanded = ch >= 65 && ch <= 90 ? String(ch - 55) : rearranged[i];
    for (let j = 0; j < expanded.length; j++) {
      remainder = (remainder * 10 + Number(expanded[j])) % 97;
    }
  }
  return remainder === 1;
}

/**
 * US Social Security Number (SSN) & IRS Individual Taxpayer Identification Number (ITIN) validation.
 */
export function isValidUsSsn(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{9}$/.test(digits)) return false;
  const area = Number(digits.slice(0, 3));
  const group = Number(digits.slice(3, 5));
  const serial = Number(digits.slice(5, 9));
  if (area === 0 || area === 666 || group === 0 || serial === 0) return false;
  if (area >= 900) {
    // IRS ITINs use 9XX area with fourth/fifth digits in 50-65, 70-88, 90-92, or 94-99
    return (
      (group >= 50 && group <= 65) ||
      (group >= 70 && group <= 88) ||
      (group >= 90 && group <= 92) ||
      (group >= 94 && group <= 99)
    );
  }
  return true;
}

/**
 * North American Numbering Plan (NANP) 10-digit phone validator.
 */
export function isValidNanpPhone(raw: string): boolean {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length !== 10) return false;
  if (digits[0] < '2' || digits[3] < '2') return false;
  // Reject N11 service codes in area or exchange
  if (digits[1] === '1' && digits[2] === '1') return false;
  if (digits[4] === '1' && digits[5] === '1') return false;
  return true;
}

const INVALID_UK_NINO_PREFIXES = new Set(['BG', 'GB', 'NK', 'KN', 'TN', 'NT', 'ZZ']);

/**
 * UK National Insurance Number (NINO) validator per HMRC rules.
 */
export function isValidUkNino(raw: string): boolean {
  const s = raw.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]?$/.test(s)) return false;
  return !INVALID_UK_NINO_PREFIXES.has(s.slice(0, 2));
}

const NHS_WEIGHTS = [10, 9, 8, 7, 6, 5, 4, 3, 2] as const;

/**
 * UK National Health Service (NHS) 10-digit Mod-11 validator.
 */
export function isValidUkNhs(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{10}$/.test(digits)) return false;
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(digits[i]) * NHS_WEIGHTS[i];
  }
  const rem = sum % 11;
  let check = 11 - rem;
  if (check === 11) check = 0;
  if (check === 10) return false;
  return check === Number(digits[9]);
}

/**
 * Canadian Social Insurance Number (SIN) validator (9 digits, Luhn).
 */
export function isValidCaSin(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{9}$/.test(digits)) return false;
  if (digits[0] === '0' || digits[0] === '8') return false;
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    let d = Number(digits[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const AU_TFN_WEIGHTS_8 = [10, 7, 8, 4, 6, 3, 5, 1] as const;
const AU_TFN_WEIGHTS_9 = [1, 4, 3, 7, 5, 8, 6, 9, 10] as const;

/**
 * Australian Tax File Number (TFN) weighted Mod-11 validator (8 or 9 digits).
 */
export function isValidAuTfn(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (/^0+$/.test(digits)) return false;
  if (digits.length === 8 && /^\d{8}$/.test(digits)) {
    let sum = 0;
    for (let i = 0; i < 8; i += 1) sum += Number(digits[i]) * AU_TFN_WEIGHTS_8[i];
    return sum % 11 === 0;
  }
  if (digits.length === 9 && /^\d{9}$/.test(digits)) {
    let sum = 0;
    for (let i = 0; i < 9; i += 1) sum += Number(digits[i]) * AU_TFN_WEIGHTS_9[i];
    return sum % 11 === 0;
  }
  return false;
}

const AU_ABN_WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19] as const;

/**
 * Australian Business Number (ABN) 11-digit Mod-89 validator.
 */
export function isValidAuAbn(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{11}$/.test(digits) || digits[0] === '0') return false;

  let sum = (Number(digits[0]) - 1) * AU_ABN_WEIGHTS[0];
  for (let i = 1; i < 11; i += 1) {
    sum += Number(digits[i]) * AU_ABN_WEIGHTS[i];
  }
  return sum % 89 === 0;
}

const AU_ACN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 1] as const;

/**
 * Australian Company Number (ACN) 9-digit Mod-10 validator.
 */
export function isValidAuAcn(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{9}$/.test(digits) || /^0+$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 8; i += 1) {
    sum += Number(digits[i]) * AU_ACN_WEIGHTS[i];
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(digits[8]);
}

/**
 * German Tax Identification Number (Steuer-IdNr, 11 digits, ISO 7064 Mod 11, 10).
 */
export function isValidDeTaxId(raw: string): boolean {
  const digits = raw.replace(/[\s/-]/g, '');
  if (!/^\d{11}$/.test(digits) || digits[0] === '0') return false;

  const counts = new Array<number>(10).fill(0);
  for (let i = 0; i < 10; i += 1) {
    counts[Number(digits[i])] += 1;
  }
  const repeatedBuckets = counts.filter((c) => c >= 2);
  if (repeatedBuckets.length !== 1 || (repeatedBuckets[0] !== 2 && repeatedBuckets[0] !== 3)) {
    return false;
  }

  let prod = 10;
  for (let i = 0; i < 10; i += 1) {
    let sum = (Number(digits[i]) + prod) % 10;
    if (sum === 0) sum = 10;
    prod = (sum * 2) % 11;
  }
  let check = 11 - prod;
  if (check === 10) check = 0;
  return check === Number(digits[10]);
}

const ES_NIF_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

/**
 * Spanish NIF (DNI) & NIE Mod-23 validator.
 */
export function isValidEsNifNie(raw: string): boolean {
  const s = raw.replace(/[\s-]/g, '').toUpperCase();
  let numStr: string;
  if (/^\d{8}[A-Z]$/.test(s)) {
    numStr = s.slice(0, 8);
  } else if (/^[XYZ]\d{7}[A-Z]$/.test(s)) {
    const prefix = s[0] === 'X' ? '0' : s[0] === 'Y' ? '1' : '2';
    numStr = prefix + s.slice(1, 8);
  } else {
    return false;
  }
  const expected = ES_NIF_LETTERS[Number(numStr) % 23];
  return expected === s[8];
}

const IT_CF_ODD: Record<string, number> = {
  '0': 1, '1': 0, '2': 5, '3': 7, '4': 9, '5': 13, '6': 15, '7': 17, '8': 19, '9': 21,
  A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19, J: 21,
  K: 2, L: 4, M: 18, N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12, T: 14,
  U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
};

/**
 * Italian Codice Fiscale 16-character structural & Mod-26 check-letter validator.
 */
export function isValidItFiscalCode(raw: string): boolean {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{6}\d{2}[ABCDEHLMPRST]\d{2}[A-Z]\d{3}[A-Z]$/.test(s)) return false;

  let sum = 0;
  for (let i = 0; i < 15; i += 1) {
    const ch = s[i];
    if (i % 2 === 0) {
      // 1-based odd positions (index 0, 2, ..., 14)
      sum += IT_CF_ODD[ch];
    } else {
      // 1-based even positions (index 1, 3, ..., 13)
      sum += ch >= '0' && ch <= '9' ? Number(ch) : ch.charCodeAt(0) - 65;
    }
  }
  const expected = String.fromCharCode(65 + (sum % 26));
  return expected === s[15];
}

const PESEL_WEIGHTS = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3] as const;

/**
 * Polish PESEL 11-digit national ID validator (encoded birth date + weighted Mod-10).
 */
export function isValidPlPesel(raw: string): boolean {
  const s = raw.replace(/[\s-]/g, '');
  if (!/^\d{11}$/.test(s)) return false;

  const yy = Number(s.slice(0, 2));
  const rawMonth = Number(s.slice(2, 4));
  const day = Number(s.slice(4, 6));

  let century = 0;
  let month = 0;
  if (rawMonth >= 1 && rawMonth <= 12) {
    century = 1900;
    month = rawMonth;
  } else if (rawMonth >= 21 && rawMonth <= 32) {
    century = 2000;
    month = rawMonth - 20;
  } else if (rawMonth >= 41 && rawMonth <= 52) {
    century = 2100;
    month = rawMonth - 40;
  } else if (rawMonth >= 61 && rawMonth <= 72) {
    century = 2200;
    month = rawMonth - 60;
  } else if (rawMonth >= 81 && rawMonth <= 92) {
    century = 1800;
    month = rawMonth - 80;
  } else {
    return false;
  }

  const year = century + yy;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(s[i]) * PESEL_WEIGHTS[i];
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(s[10]);
}

const SG_WEIGHTS = [2, 7, 6, 5, 4, 3, 2] as const;
const SG_ST_TABLE = 'JZIHGFEDCBA';
const SG_FG_TABLE = 'XWUTRQPNMLK';
const SG_M_TABLE = 'XWUTRQPNJLK';

/**
 * Singapore NRIC / FIN validator (S, T, F, G, M prefixes).
 */
export function isValidSgNricFin(raw: string): boolean {
  const s = raw.trim().toUpperCase();
  if (!/^[STFGM]\d{7}[A-Z]$/.test(s)) return false;

  let sum = s[0] === 'T' || s[0] === 'G' ? 4 : s[0] === 'M' ? 3 : 0;
  for (let i = 0; i < 7; i += 1) {
    sum += Number(s[i + 1]) * SG_WEIGHTS[i];
  }
  const rem = sum % 11;
  const table = s[0] === 'S' || s[0] === 'T' ? SG_ST_TABLE : s[0] === 'M' ? SG_M_TABLE : SG_FG_TABLE;
  return table[rem] === s[8];
}

/**
 * US ABA Routing Transit Number 9-digit Fed prefix & 3-7-1 checksum validator.
 */
export function isValidUsAbaRouting(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{9}$/.test(digits) || /^0+$/.test(digits)) return false;

  const prefix = Number(digits.slice(0, 2));
  const validPrefix =
    (prefix >= 0 && prefix <= 12) ||
    (prefix >= 21 && prefix <= 32) ||
    (prefix >= 61 && prefix <= 72) ||
    prefix === 80;
  if (!validPrefix) return false;

  const d = digits.split('').map(Number);
  const sum = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8]);
  return sum % 10 === 0;
}

const VALID_EIN_PREFIXES = new Set([
  '01', '02', '03', '04', '05', '06',
  '10', '11', '12', '13', '14', '15', '16',
  '20', '21', '22', '23', '24', '25', '26', '27',
  '30', '31', '32', '33', '34', '35', '36', '37', '38', '39',
  '40', '41', '42', '43', '44', '45', '46', '47', '48',
  '50', '51', '52', '53', '54', '55', '56', '57', '58', '59',
  '60', '61', '62', '63', '64', '65', '66', '67', '68',
  '71', '72', '73', '74', '75', '76', '77',
  '80', '81', '82', '83', '84', '85', '86', '87', '88',
  '90', '91', '92', '93', '94', '95', '98', '99',
]);

/**
 * US Employer Identification Number (EIN) validator.
 */
export function isValidUsEin(raw: string): boolean {
  const s = raw.trim();
  if (!/^\d{2}-\d{7}$/.test(s)) return false;
  if (!VALID_EIN_PREFIXES.has(s.slice(0, 2))) return false;
  return s.slice(3) !== '0000000';
}

const EU_VAT_PATTERNS: Array<{ re: RegExp; check?: (body: string) => boolean }> = [
  { re: /^ATU\d{8}$/ },
  { re: /^BE[01]\d{9}$/, check: (b) => 97 - (Number(b.slice(2, 10)) % 97) === Number(b.slice(10, 12)) },
  { re: /^BG\d{9,10}$/ },
  { re: /^CY\d{8}[A-Z]$/ },
  { re: /^CZ\d{8,10}$/ },
  { re: /^DE[1-9]\d{8}$/ },
  { re: /^DK\d{8}$/ },
  { re: /^EE\d{9}$/ },
  { re: /^EL\d{9}$/ },
  { re: /^ES[A-Z0-9]\d{7}[A-Z0-9]$/ },
  { re: /^FI\d{8}$/ },
  { re: /^FR[A-HJ-NP-Z0-9]{2}\d{9}$/ },
  { re: /^GB(?:\d{9}|\d{12}|GD\d{3}|HA\d{3})$/ },
  { re: /^HR\d{11}$/ },
  { re: /^HU\d{8}$/ },
  { re: /^IE(?:\d{7}[A-W]{1,2}|\d[A-Z+*]\d{5}[A-W])$/ },
  { re: /^IT\d{11}$/ },
  { re: /^LT(?:\d{9}|\d{12})$/ },
  { re: /^LU\d{8}$/ },
  { re: /^LV\d{11}$/ },
  { re: /^MT\d{8}$/ },
  { re: /^NL\d{9}B\d{2}$/ },
  { re: /^PL\d{10}$/ },
  { re: /^PT\d{9}$/ },
  { re: /^RO\d{2,10}$/ },
  { re: /^SE\d{12}$/ },
  { re: /^SI\d{8}$/ },
  { re: /^SK\d{10}$/ },
  { re: /^CHE\d{9}(?:MWST|TVA|IVA)?$/ },
  { re: /^NO\d{9}MVA$/ },
];

/**
 * EU-27 + UK + Switzerland + Norway VAT registration number validator.
 */
export function isValidEuVat(raw: string): boolean {
  const s = raw.replace(/[\s.-]/g, '').toUpperCase();
  for (const rule of EU_VAT_PATTERNS) {
    if (rule.re.test(s)) {
      return rule.check ? rule.check(s) : true;
    }
  }
  return false;
}

/**
 * US National Provider Identifier (NPI) 10-digit Luhn validator (with 80840 healthcare prefix).
 */
export function isValidUsNpi(raw: string): boolean {
  const digits = raw.trim();
  if (!/^[12]\d{9}$/.test(digits)) return false;
  return isValidLuhn(`80840${digits}`);
}

/**
 * US Drug Enforcement Administration (DEA) registration number validator.
 */
export function isValidUsDea(raw: string): boolean {
  const s = raw.trim().toUpperCase();
  if (!/^[ABCDEFGHJKLMPRSTUX][A-Z9]\d{7}$/.test(s)) return false;
  const d = s.slice(2).split('').map(Number);
  const sum = d[0] + d[2] + d[4] + 2 * (d[1] + d[3] + d[5]);
  return sum % 10 === d[6];
}
