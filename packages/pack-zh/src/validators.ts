const ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2] as const;
const ID_CHECK_CODES = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'] as const;

function isValidDob(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

/**
 * China Resident ID validator (GB 11643-1999, 18-digit checksum & 15-digit DOB).
 */
export function isValidChineseIdCard(raw: string): boolean {
  const id = raw.replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{15}$/.test(id)) {
    const year = 1900 + Number(id.slice(6, 8));
    const month = Number(id.slice(8, 10));
    const day = Number(id.slice(10, 12));
    return isValidDob(year, month, day);
  }
  if (!/^\d{17}[\dX]$/.test(id)) return false;

  const year = Number(id.slice(6, 10));
  const month = Number(id.slice(10, 12));
  const day = Number(id.slice(12, 14));
  if (!isValidDob(year, month, day)) return false;

  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += Number(id[i]) * ID_WEIGHTS[i];
  }
  return ID_CHECK_CODES[sum % 11] === id[17];
}

const USCC_CHARS = '0123456789ABCDEFGHJKLMNPQRTUWXY';
const USCC_WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28] as const;

/**
 * China Unified Social Credit Code validator (GB 32100-2015).
 */
export function isValidUscc(raw: string): boolean {
  const code = raw.trim().toUpperCase();
  if (!/^[0-9A-HJ-NPQRTUWXY]{18}$/.test(code)) return false;

  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const val = USCC_CHARS.indexOf(code[i]);
    if (val < 0) return false;
    sum += val * USCC_WEIGHTS[i];
  }
  const checkIndex = (31 - (sum % 31)) % 31;
  return USCC_CHARS[checkIndex] === code[17];
}

const HKID_WEIGHTS = [9, 8, 7, 6, 5, 4, 3, 2] as const;

/**
 * Hong Kong Identity Card (HKID) weighted Mod-11 validator.
 */
export function isValidHkId(raw: string): boolean {
  const cleaned = raw.replace(/[\s()-]/g, '').toUpperCase();
  if (!/^[A-Z]{1,2}\d{6}[0-9A]$/.test(cleaned)) return false;

  const padded = cleaned.length === 8 ? ` ${cleaned}` : cleaned;
  let sum = 0;
  for (let i = 0; i < 8; i += 1) {
    const ch = padded[i];
    const val = ch === ' ' ? 36 : ch >= 'A' && ch <= 'Z' ? ch.charCodeAt(0) - 55 : Number(ch);
    sum += val * HKID_WEIGHTS[i];
  }
  const rem = sum % 11;
  const expected = rem === 0 ? '0' : rem === 1 ? 'A' : String(11 - rem);
  return expected === padded[8];
}

const ORG_CODE_WEIGHTS = [3, 7, 9, 10, 5, 8, 4, 2] as const;

/**
 * Legacy China Organization Code validator (GB 11714-1997, XXXXXXXX-X).
 */
export function isValidCnOrgCode(raw: string): boolean {
  const code = raw.trim().toUpperCase();
  if (!/^[0-9A-HJ-NP-RTUW-Y]{8}-[0-9X]$/.test(code)) return false;

  let sum = 0;
  for (let i = 0; i < 8; i += 1) {
    const ch = code[i];
    const val = ch >= '0' && ch <= '9' ? Number(ch) : ch.charCodeAt(0) - 55;
    sum += val * ORG_CODE_WEIGHTS[i];
  }
  const c9 = 11 - (sum % 11);
  const expected = c9 === 10 ? 'X' : c9 === 11 ? '0' : String(c9);
  return expected === code[9];
}

/**
 * Legacy 15-digit China Business Registration Number validator (ISO 7064 Mod 11, 10).
 */
export function isValidCnBizRegNo(raw: string): boolean {
  const code = raw.trim();
  if (!/^\d{15}$/.test(code)) return false;

  let p = 10;
  for (let i = 0; i < 14; i += 1) {
    let s = (p + Number(code[i])) % 10;
    if (s === 0) s = 10;
    p = (s * 2) % 11;
  }
  const expected = (11 - p) % 10;
  return expected === Number(code[14]);
}

const PATENT_WEIGHTS_12 = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5] as const;
const PATENT_WEIGHTS_8 = [2, 3, 4, 5, 6, 7, 8, 9] as const;

/**
 * China Patent / Application Number (CNIPA) checksum validator.
 * Supports 13-char post-2003 (YYYYTNNNNNNN.C) and 9-char legacy (YYTNNNNN.C) numbers.
 */
export function isValidCnPatentNo(raw: string): boolean {
  const body = raw.trim().toUpperCase().replace(/^ZL/, '');
  const parts = body.split('.');
  if (parts.length !== 2 || parts[1].length !== 1) return false;
  const [digits, check] = parts;

  if (/^(?:19|20)\d{2}[12389]\d{7}$/.test(digits)) {
    let sum = 0;
    for (let i = 0; i < 12; i += 1) {
      sum += Number(digits[i]) * PATENT_WEIGHTS_12[i];
    }
    const rem = sum % 11;
    const expected = rem === 10 ? 'X' : String(rem);
    return expected === check;
  }

  if (/^[89]\d[12389]\d{5}$/.test(digits)) {
    let sum = 0;
    for (let i = 0; i < 8; i += 1) {
      sum += Number(digits[i]) * PATENT_WEIGHTS_8[i];
    }
    const rem = sum % 11;
    const expected = rem === 10 ? 'X' : String(rem);
    return expected === check;
  }

  return false;
}
