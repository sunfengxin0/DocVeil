/**
 * Universal checksum & structural validators shared across rule packs:
 * - Payment Card (Luhn algorithm)
 * - IPv4 & IPv6 & MAC address validation
 * - Vehicle Identification Number (ISO 3779 check digit)
 * - SWIFT / BIC (ISO 9362 + ISO 3166-1 alpha-2 country check)
 * - Bitcoin Bech32 / Taproot (BIP-173 / BIP-350)
 * - Plausible calendar date check
 */

export function isValidLuhn(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;
  // Reject all-identical digits (e.g. 0000000000000000)
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function isValidIpv4(raw: string): boolean {
  const parts = raw.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d{1,3}$/.test(p)) return false;
    if (p.length > 1 && p.startsWith('0')) return false;
    const num = Number(p);
    return num >= 0 && num <= 255;
  });
}

const MAC_COLON_ONLY_RE = /^(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;
const TIME_HMS_RE = /^\d{1,2}:[0-5]\d:[0-5]\d$/;

export function isValidIpv6(raw: string): boolean {
  const value = raw.trim();
  if (!value || !value.includes(':')) return false;
  // Exclude 6-octet colon MAC addresses and HH:MM:SS timestamps
  if (MAC_COLON_ONLY_RE.test(value) || TIME_HMS_RE.test(value)) return false;

  const doubleColonParts = value.split('::');
  if (doubleColonParts.length > 2) return false;

  const hasCompression = doubleColonParts.length === 2;
  const leftGroups = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const rightGroups = hasCompression && doubleColonParts[1] ? doubleColonParts[1].split(':') : [];

  if (leftGroups.some((g) => g === '') || rightGroups.some((g) => g === '')) {
    return false;
  }

  let hasEmbeddedIpv4 = false;
  const lastGroup = hasCompression
    ? rightGroups[rightGroups.length - 1]
    : leftGroups[leftGroups.length - 1];

  if (lastGroup && lastGroup.includes('.')) {
    if (!isValidIpv4(lastGroup)) return false;
    hasEmbeddedIpv4 = true;
  }

  const hexLeft = !hasCompression && hasEmbeddedIpv4 ? leftGroups.slice(0, -1) : leftGroups;
  const hexRight = hasCompression && hasEmbeddedIpv4 ? rightGroups.slice(0, -1) : rightGroups;
  const allHexGroups = [...hexLeft, ...hexRight];

  if (allHexGroups.some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) {
    return false;
  }

  const totalHextets = allHexGroups.length + (hasEmbeddedIpv4 ? 2 : 0);
  if (hasCompression) {
    if (totalHextets > 7) return false;
    // Guard against trivial strings like "::" or "a::1" unless at least 2 hex groups or a 3+ char group (e.g. fe80::1)
    if (allHexGroups.length === 0) return false;
    if (allHexGroups.length === 1 && allHexGroups[0].length < 3 && !hasEmbeddedIpv4) return false;
    return true;
  }

  return totalHextets === 8;
}

export function isValidMacAddress(raw: string): boolean {
  const value = raw.trim();
  return /^(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(value) ||
    /^(?:[0-9A-Fa-f]{2}-){5}[0-9A-Fa-f]{2}$/.test(value);
}

const VIN_TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2] as const;

export function hasVinCharacterMix(raw: string): boolean {
  const vin = raw.trim().toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return false;
  const letterCount = (vin.match(/[A-HJ-NPR-Z]/g) ?? []).length;
  const digitCount = 17 - letterCount;
  return letterCount >= 1 && digitCount >= 4;
}

export function isValidVin(raw: string): boolean {
  const vin = raw.trim().toUpperCase();
  if (!hasVinCharacterMix(vin)) return false;

  let sum = 0;
  for (let i = 0; i < 17; i += 1) {
    const ch = vin[i];
    const val = ch >= '0' && ch <= '9' ? Number(ch) : VIN_TRANSLIT[ch];
    if (val === undefined) return false;
    sum += val * VIN_WEIGHTS[i];
  }
  const rem = sum % 11;
  const expected = rem === 10 ? 'X' : String(rem);
  return vin[8] === expected;
}

const ISO_COUNTRY_CODES: Set<string> = (() => {
  const codes = new Set<string>();
  const raw =
    'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ ' +
    'BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
    'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ ' +
    'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
    'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY ' +
    'HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
    'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY ' +
    'MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ ' +
    'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY ' +
    'QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ ' +
    'TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ ' +
    'VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW';
  for (const code of raw.split(' ')) {
    if (code.length === 2) codes.add(code);
  }
  return codes;
})();

export function isValidSwiftBic(raw: string): boolean {
  const code = raw.trim().toUpperCase();
  const match = /^[A-Z]{4}([A-Z]{2})([A-Z2-9][A-NP-Z0-9])([A-Z0-9]{3})?$/.exec(code);
  if (!match) return false;
  return ISO_COUNTRY_CODES.has(match[1]);
}

const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32_GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3] as const;

function bech32Polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i += 1) {
      if ((top >> i) & 1) chk ^= BECH32_GEN[i];
    }
  }
  return chk;
}

function bech32HrpExpand(hrp: string): number[] {
  const ret: number[] = [];
  for (let i = 0; i < hrp.length; i += 1) ret.push(hrp.charCodeAt(i) >> 5);
  ret.push(0);
  for (let i = 0; i < hrp.length; i += 1) ret.push(hrp.charCodeAt(i) & 31);
  return ret;
}

export function isValidBech32Btc(raw: string): boolean {
  const addr = raw.trim();
  if (addr.length < 14 || addr.length > 90) return false;
  if (addr !== addr.toLowerCase()) return false;
  if (!addr.startsWith('bc1')) return false;

  const dataPart = addr.slice(3);
  if (dataPart.length < 7) return false;

  const data: number[] = [];
  for (let i = 0; i < dataPart.length; i += 1) {
    const idx = BECH32_CHARSET.indexOf(dataPart[i]);
    if (idx < 0) return false;
    data.push(idx);
  }

  const witnessVer = data[0];
  if (witnessVer > 16) return false;

  const polymod = bech32Polymod([...bech32HrpExpand('bc'), ...data]);
  const expectedConst = witnessVer === 0 ? 1 : 0x2bc830a3;
  if (polymod !== expectedConst) return false;

  // Verify converted 5-bit -> 8-bit program length
  const prog5 = data.slice(1, -6);
  const byteLen = Math.floor((prog5.length * 5) / 8);
  const leftoverBits = (prog5.length * 5) % 8;
  if (leftoverBits >= 5) return false;
  if (witnessVer === 0 && byteLen !== 20 && byteLen !== 32) return false;
  if (byteLen < 2 || byteLen > 40) return false;

  return true;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function isValidCalendarYmd(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

export function isPlausibleDate(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;

  // YYYY年M月D日 / YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  let m = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(s);
  if (m) {
    return isValidCalendarYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // YYYY年M月 (year + month without day, common in Chinese DOB/resumes)
  m = /^(\d{4})[-/.年](\d{1,2})月?$/.exec(s);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    return year >= 1900 && year <= 2099 && month >= 1 && month <= 12;
  }

  // MM/DD/YYYY or DD/MM/YYYY (or hyphenated)
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    return isValidCalendarYmd(y, a, b) || isValidCalendarYmd(y, b, a);
  }

  // Month DD, YYYY
  m = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (m) {
    const month = MONTH_MAP[m[1].toLowerCase()];
    if (!month) return false;
    return isValidCalendarYmd(Number(m[3]), month, Number(m[2]));
  }

  // DD Month YYYY
  m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(s);
  if (m) {
    const month = MONTH_MAP[m[2].toLowerCase()];
    if (!month) return false;
    return isValidCalendarYmd(Number(m[3]), month, Number(m[1]));
  }

  return false;
}
