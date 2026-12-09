import { RULE_DEFINITIONS } from '@/i18n/messages';
import type {
  DocxParsedDocument,
  EntityCategory,
  ImportedGlossary,
  MappingEntry,
  RestoreSourceLayer,
} from '@/types';

export interface EffectiveRestoreEntry {
  placeholder: string;
  original: string;
  category: EntityCategory;
  source: RestoreSourceLayer;
}

export interface RestoreMatch {
  id: string;
  start: number;
  end: number;
  rawToken: string;
  canonicalPlaceholder: string;
  original: string | null;
  category: EntityCategory;
  matched: boolean;
  source?: RestoreSourceLayer;
}

export interface GroupedRestorePlaceholder {
  placeholder: string;
  original: string | null;
  category: EntityCategory;
  matched: boolean;
  count: number;
  source?: RestoreSourceLayer;
  hasCommentHit: boolean;
}

export interface DocxRestoreAnalysis {
  matches: RestoreMatch[];
  grouped: GroupedRestorePlaceholder[];
  commentMatchCount: number;
  matchedOccurrenceCount: number;
  unmatchedPlaceholderCount: number;
}

const BUILTIN_ZH_PREFIXES =
  '人名|机构|地址|邮箱|银行卡|护照|网址|密钥|金额|手机|身份证|信用代码|微信|QQ|车牌|固话|邮编|民族|电话|SSN|IBAN|税号|敏感词';
const BUILTIN_EN_PREFIXES =
  'PERSON_|ORG_|ADDRESS_|EMAIL_|CARD_|PASSPORT_|URL_|SECRET_|AMOUNT_|PHONE_|CN_ID_|USCC_|WECHAT_|QQ_|PLATE_|LANDLINE_|POSTCODE_|ETHNICITY_|SSN_|IBAN_|TAX_ID_|CUSTOM_';

const BUILTIN_TAG_PATTERN = new RegExp(
  `[\\[【]((?:${BUILTIN_ZH_PREFIXES}|${BUILTIN_EN_PREFIXES})\\d+)[\\]】]`,
  'g',
);

const PREFIX_CATEGORY_TABLE: Array<{ prefix: string; category: EntityCategory }> = [
  ...RULE_DEFINITIONS.flatMap((def) => [
    { prefix: def.zhPrefix, category: def.key },
    { prefix: def.enPrefix, category: def.key },
  ]),
  { prefix: '敏感词', category: 'custom' as const },
  { prefix: 'CUSTOM_', category: 'custom' as const },
].sort((a, b) => b.prefix.length - a.prefix.length);

type RestoreLookupInput = MappingEntry | EffectiveRestoreEntry;

function normalizeCanonicalPlaceholder(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('【') && trimmed.endsWith('】') && trimmed.length >= 2) {
    return `[${trimmed.slice(1, -1)}]`;
  }
  return trimmed;
}

/**
 * Infers EntityCategory from built-in Chinese/English placeholder prefixes
 * (e.g. [人名1] -> 'person', [ORG_2] -> 'organization'), falling back to 'custom'.
 */
export function inferCategoryFromPlaceholder(placeholder: string): EntityCategory {
  const canonical = normalizeCanonicalPlaceholder(placeholder);
  const inner =
    canonical.startsWith('[') && canonical.endsWith(']') && canonical.length >= 2
      ? canonical.slice(1, -1)
      : canonical;

  for (const { prefix, category } of PREFIX_CATEGORY_TABLE) {
    if (inner.startsWith(prefix)) {
      return category;
    }
  }
  return 'custom';
}

/**
 * Merges the three restore dictionary layers strictly in priority order:
 * inlineOverrides > importedGlossary > vaultEntries.
 * Pure read-only computation with zero side effects.
 */
export function buildEffectiveRestoreEntries(
  vaultEntries: MappingEntry[],
  importedGlossary: MappingEntry[] | null | undefined,
  inlineOverrides: Record<string, string>,
): EffectiveRestoreEntry[] {
  const merged = new Map<string, EffectiveRestoreEntry>();

  for (const entry of vaultEntries) {
    const placeholder = normalizeCanonicalPlaceholder(entry.placeholder);
    if (!placeholder) continue;
    merged.set(placeholder, {
      placeholder,
      original: entry.original,
      category: entry.category ?? inferCategoryFromPlaceholder(placeholder),
      source: 'mapping_vault',
    });
  }

  if (importedGlossary) {
    for (const entry of importedGlossary) {
      const placeholder = normalizeCanonicalPlaceholder(entry.placeholder);
      if (!placeholder) continue;
      merged.set(placeholder, {
        placeholder,
        original: entry.original,
        category: entry.category ?? inferCategoryFromPlaceholder(placeholder),
        source: 'imported_glossary',
      });
    }
  }

  for (const [rawPlaceholder, value] of Object.entries(inlineOverrides)) {
    const placeholder = normalizeCanonicalPlaceholder(rawPlaceholder);
    if (!placeholder || value.length === 0) continue;
    const existing = merged.get(placeholder);
    merged.set(placeholder, {
      placeholder,
      original: value,
      category: existing?.category ?? inferCategoryFromPlaceholder(placeholder),
      source: 'override',
    });
  }

  return [...merged.values()];
}

/**
 * Parses and validates an Export Glossary v2 JSON file
 * `{ version: 2, entries, columnTransforms }` into a session-scoped ImportedGlossary
 * without touching IndexedDB.
 */
export function parseImportedGlossaryJson(rawJson: string, fileName: string): ImportedGlossary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error(`Invalid JSON syntax in ${fileName}`);
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    (parsed as Record<string, unknown>).version !== 2 ||
    !Array.isArray((parsed as Record<string, unknown>).entries)
  ) {
    throw new Error(
      `Glossary JSON must be a v2 object { version: 2, entries, columnTransforms } (${fileName})`,
    );
  }

  const obj = parsed as Record<string, unknown>;
  const rawEntries = obj.entries as unknown[];
  const rawTransforms = Array.isArray(obj.columnTransforms)
    ? (obj.columnTransforms as unknown[])
    : [];
  const version = 2 as const;

  const now = Date.now();
  const entries: MappingEntry[] = [];
  const seenPlaceholders = new Set<string>();

  for (let i = 0; i < rawEntries.length; i += 1) {
    const item = rawEntries[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.placeholder !== 'string' || typeof rec.original !== 'string') continue;

    const placeholder = normalizeCanonicalPlaceholder(rec.placeholder);
    if (!placeholder || seenPlaceholders.has(placeholder)) continue;
    seenPlaceholders.add(placeholder);

    entries.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id : `imported-${now}-${i}`,
      original: rec.original,
      normalizedKey:
        typeof rec.normalizedKey === 'string' && rec.normalizedKey
          ? rec.normalizedKey
          : `custom:${rec.original}`,
      placeholder,
      category: (typeof rec.category === 'string' && rec.category
        ? rec.category
        : inferCategoryFromPlaceholder(placeholder)) as EntityCategory,
      createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : now,
    });
  }

  const columnTransforms = rawTransforms
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((rec, idx) => {
      const kind: 'affine_number' | 'date_shift' | null =
        rec.kind === 'affine_number' || rec.kind === 'date_shift' ? rec.kind : null;
      if (!kind || typeof rec.semanticHeader !== 'string') return null;
      return {
        id: typeof rec.id === 'string' && rec.id ? rec.id : `tx-${now}-${idx}`,
        semanticHeader: rec.semanticHeader,
        sheetName: typeof rec.sheetName === 'string' ? rec.sheetName : '',
        colIndex: typeof rec.colIndex === 'number' ? rec.colIndex : 0,
        kind,
        ...(typeof rec.a === 'number' ? { a: rec.a } : {}),
        ...(typeof rec.b === 'number' ? { b: rec.b } : {}),
        ...(typeof rec.decimals === 'number' ? { decimals: rec.decimals } : {}),
        ...(typeof rec.deltaDays === 'number' ? { deltaDays: rec.deltaDays } : {}),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (entries.length === 0 && columnTransforms.length === 0) {
    throw new Error(`No valid mapping entries or column transforms found in ${fileName}`);
  }

  return {
    fileName,
    version,
    entries,
    ...(columnTransforms.length > 0 ? { columnTransforms } : {}),
    importedAt: now,
  };
}

/**
 * Scans text for placeholders present in the effective restore dictionary
 * + unmatched built-in placeholders.
 * Normal brackets like [1], [Note], bare tags, or spaced tags like [ 人名1 ] are ignored.
 */
export function scanRestoreTokens(
  text: string,
  entries: RestoreLookupInput[],
  fullwidthCompat = true,
): RestoreMatch[] {
  const byPlaceholder = new Map<
    string,
    { original: string; category: EntityCategory; source: RestoreSourceLayer }
  >();
  for (const entry of entries) {
    const canonical = normalizeCanonicalPlaceholder(entry.placeholder);
    if (!canonical) continue;
    byPlaceholder.set(canonical, {
      original: entry.original,
      category: entry.category ?? inferCategoryFromPlaceholder(canonical),
      source: 'source' in entry ? entry.source : 'mapping_vault',
    });
  }

  const matches: RestoreMatch[] = [];
  const occupiedRanges: Array<{ start: number; end: number }> = [];

  const overlapsOccupied = (start: number, end: number) =>
    occupiedRanges.some((r) => start < r.end && end > r.start);

  // Sort longer placeholders first to prevent partial-substring shadowing
  const sortedEntries = [...byPlaceholder.entries()].sort((a, b) => b[0].length - a[0].length);

  // 1. Exact match all placeholders in effective dictionary (supports custom placeholders too)
  for (const [canonical, info] of sortedEntries) {
    const hasSquareBrackets =
      canonical.startsWith('[') && canonical.endsWith(']') && canonical.length >= 2;
    const inner = hasSquareBrackets ? canonical.slice(1, -1) : canonical;
    const variants =
      fullwidthCompat && hasSquareBrackets ? [canonical, `【${inner}】`] : [canonical];

    for (const token of variants) {
      let idx = text.indexOf(token);
      while (idx !== -1) {
        const end = idx + token.length;
        if (!overlapsOccupied(idx, end)) {
          occupiedRanges.push({ start: idx, end });
          matches.push({
            id: `${idx}:${end}`,
            start: idx,
            end,
            rawToken: token,
            canonicalPlaceholder: canonical,
            original: info.original,
            category: info.category,
            matched: true,
            source: info.source,
          });
        }
        idx = text.indexOf(token, end);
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
    const start = m.index;
    const end = start + rawToken.length;
    if (overlapsOccupied(start, end)) continue;
    occupiedRanges.push({ start, end });
    matches.push({
      id: `${start}:${end}`,
      start,
      end,
      rawToken,
      canonicalPlaceholder: canonical,
      original: null,
      category: inferCategoryFromPlaceholder(canonical),
      matched: false,
    });
  }

  return matches.sort((a, b) => a.start - b.start);
}

/**
 * Groups restore matches for a parsed .docx, pins unmatched placeholders to the top,
 * and counts hits inside Word comments (comments.xml) for non-blocking preview notices.
 */
export function analyzeDocxRestoreMatches(
  parsed: DocxParsedDocument,
  matches: RestoreMatch[],
): DocxRestoreAnalysis {
  const commentSegments = parsed.segments.filter((seg) => seg.section === 'comment');

  let commentMatchCount = 0;
  let matchedOccurrenceCount = 0;
  const map = new Map<string, GroupedRestorePlaceholder>();

  for (const match of matches) {
    if (match.matched) matchedOccurrenceCount += 1;

    const isCommentHit = commentSegments.some(
      (seg) => match.start >= seg.start && match.end <= seg.end,
    );
    if (isCommentHit) commentMatchCount += 1;

    const existing = map.get(match.canonicalPlaceholder);
    if (existing) {
      existing.count += 1;
      if (isCommentHit) existing.hasCommentHit = true;
    } else {
      map.set(match.canonicalPlaceholder, {
        placeholder: match.canonicalPlaceholder,
        original: match.original,
        category: match.category,
        matched: match.matched,
        count: 1,
        source: match.source,
        hasCommentHit: isCommentHit,
      });
    }
  }

  // Unmatched placeholders pinned to top; preserve encounter order within each group
  const grouped = [...map.values()].sort((a, b) => {
    if (a.matched !== b.matched) return a.matched ? 1 : -1;
    return 0;
  });

  const unmatchedPlaceholderCount = grouped.filter((g) => !g.matched).length;

  return {
    matches,
    grouped,
    commentMatchCount,
    matchedOccurrenceCount,
    unmatchedPlaceholderCount,
  };
}

/**
 * Helper to group restore matches in plain-text mode (unmatched pinned to top).
 */
export function groupRestoreMatches(matches: RestoreMatch[]): GroupedRestorePlaceholder[] {
  const map = new Map<string, GroupedRestorePlaceholder>();
  for (const m of matches) {
    const existing = map.get(m.canonicalPlaceholder);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(m.canonicalPlaceholder, {
        placeholder: m.canonicalPlaceholder,
        original: m.original,
        category: m.category,
        matched: m.matched,
        count: 1,
        source: m.source,
        hasCommentHit: false,
      });
    }
  }
  return [...map.values()].sort((a, b) => {
    if (a.matched !== b.matched) return a.matched ? 1 : -1;
    return 0;
  });
}
