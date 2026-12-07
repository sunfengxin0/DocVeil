import type { MappingEntry } from '@/types';

export interface RestoreMatch {
  id: string;
  start: number;
  end: number;
  rawToken: string;
  canonicalPlaceholder: string;
  original: string | null;
  matched: boolean;
}

const BUILTIN_ZH_PREFIXES =
  '人名|机构|地址|邮箱|银行卡|护照|网址|密钥|金额|手机|身份证|信用代码|微信|QQ|车牌|固话|邮编|民族|电话|SSN|IBAN|税号|敏感词';
const BUILTIN_EN_PREFIXES =
  'PERSON_|ORG_|ADDRESS_|EMAIL_|CARD_|PASSPORT_|URL_|SECRET_|AMOUNT_|PHONE_|CN_ID_|USCC_|WECHAT_|QQ_|PLATE_|LANDLINE_|POSTCODE_|ETHNICITY_|SSN_|IBAN_|TAX_ID_|CUSTOM_';

const BUILTIN_TAG_PATTERN = new RegExp(
  `[\\[【]((?:${BUILTIN_ZH_PREFIXES}|${BUILTIN_EN_PREFIXES})\\d+)[\\]】]`,
  'g',
);

/**
 * Scans text for placeholders present in the mapping vault + unmatched built-in placeholders.
 * Normal brackets like [1], [Note], or Markdown links are ignored.
 */
export function scanRestoreTokens(
  text: string,
  entries: MappingEntry[],
  fullwidthCompat = true,
): RestoreMatch[] {
  const byPlaceholder = new Map<string, MappingEntry>();
  for (const entry of entries) {
    byPlaceholder.set(entry.placeholder, entry);
  }

  const matches: RestoreMatch[] = [];
  const occupied = new Set<string>();

  // 1. Exact match all placeholders in vault (supports custom placeholders too)
  for (const entry of entries) {
    const inner = entry.placeholder.slice(1, -1);
    const variants = fullwidthCompat ? [entry.placeholder, `【${inner}】`] : [entry.placeholder];
    for (const token of variants) {
      let idx = text.indexOf(token);
      while (idx !== -1) {
        const key = `${idx}:${idx + token.length}`;
        if (!occupied.has(key)) {
          occupied.add(key);
          matches.push({
            id: key,
            start: idx,
            end: idx + token.length,
            rawToken: token,
            canonicalPlaceholder: entry.placeholder,
            original: entry.original,
            matched: true,
          });
        }
        idx = text.indexOf(token, idx + token.length);
      }
    }
  }

  // 2. Built-in unmatched placeholder detection
  BUILTIN_TAG_PATTERN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BUILTIN_TAG_PATTERN.exec(text)) !== null) {
    const rawToken = m[0];
    if (!fullwidthCompat && (rawToken.startsWith('【') || rawToken.endsWith('】'))) {
      continue;
    }
    const canonical = `[${m[1]}]`;
    if (byPlaceholder.has(canonical)) continue;
    const key = `${m.index}:${m.index + rawToken.length}`;
    if (occupied.has(key)) continue;
    occupied.add(key);
    matches.push({
      id: key,
      start: m.index,
      end: m.index + rawToken.length,
      rawToken,
      canonicalPlaceholder: canonical,
      original: null,
      matched: false,
    });
  }

  return matches.sort((a, b) => a.start - b.start);
}
