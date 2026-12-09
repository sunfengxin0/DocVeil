import { runRuleEngine } from '@/engine/rules';
import type {
  ColumnPolicyType,
  ColumnWarning,
  EntityCategory,
  FormatPreservingKind,
  HeaderRegion,
  ParsedSpreadsheetSheet,
  SpreadsheetColumnConfig,
  SpreadsheetMergeRange,
} from '@/types';

const SAMPLE_ROW_LIMIT = 100;

const STRONG_SAMPLING_RULES: Record<EntityCategory, boolean> = {
  person: false,
  organization: false,
  address: false,
  email: true,
  bank_card: true,
  passport: false,
  network: false,
  secret: false,
  amount: false,
  cn_mobile: true,
  cn_id_card: true,
  cn_uscc: true,
  wechat: false,
  qq: false,
  cn_plate: false,
  cn_landline: false,
  cn_postcode: false,
  cn_ethnicity: false,
  intl_phone: false,
  us_ssn: true,
  iban: true,
  tax_id: false,
  custom: false,
};

interface HeaderKeywordRule {
  pattern: RegExp;
  policy: ColumnPolicyType;
  category: EntityCategory;
  transformKind?: FormatPreservingKind;
}

const HEADER_KEYWORD_RULES: HeaderKeywordRule[] = [
  {
    pattern: /(身份证|证件号|身份证号|id[\s_-]?card|national[\s_-]?id)/i,
    policy: 'redact_column',
    category: 'cn_id_card',
  },
  {
    pattern: /(银行卡|卡号|收款账号|银行账号|bank[\s_-]?card|account[\s_-]?no)/i,
    policy: 'redact_column',
    category: 'bank_card',
  },
  {
    pattern: /(统一社会信用代码|信用代码|纳税人识别号|uscc|tax[\s_-]?id)/i,
    policy: 'redact_column',
    category: 'cn_uscc',
  },
  {
    pattern: /(手机号|手机|移动电话|联系电话|联系方式|mobile|cell[\s_-]?phone)/i,
    policy: 'redact_column',
    category: 'cn_mobile',
  },
  {
    pattern: /(咨询电话|座机|固话|办公电话|电话|tel|telephone|phone)/i,
    policy: 'redact_column',
    category: 'cn_landline',
  },
  {
    pattern: /(邮箱|电子邮件|email|e-mail)/i,
    policy: 'redact_column',
    category: 'email',
  },
  {
    pattern: /(姓名|人名|联系人|负责人|收款人|经办人|法定代表人|法人|员工姓名|客户姓名|name|full[\s_-]?name|contact[\s_-]?person)/i,
    policy: 'redact_column',
    category: 'person',
  },
  {
    pattern: /(用人单位名称|单位名称|公司名称|企业名称|机构名称|客户名称|供应商|所属单位|工作单位|company|organization|org[\s_-]?name|employer)/i,
    policy: 'redact_column',
    category: 'organization',
  },
  {
    pattern: /(家庭住址|居住地址|详细地址|联系地址|通讯地址|收货地址|地址|address)/i,
    policy: 'redact_column',
    category: 'address',
  },
  {
    pattern: /(微信号|微信|wechat)/i,
    policy: 'redact_column',
    category: 'wechat',
  },
  {
    pattern: /(车牌号|车牌|license[\s_-]?plate)/i,
    policy: 'redact_column',
    category: 'cn_plate',
  },
  {
    pattern: /(护照|passport)/i,
    policy: 'redact_column',
    category: 'passport',
  },
  {
    pattern: /(iban)/i,
    policy: 'redact_column',
    category: 'iban',
  },
  {
    pattern: /(ssn|social[\s_-]?security)/i,
    policy: 'redact_column',
    category: 'us_ssn',
  },
  {
    pattern: /(密码|密钥|token|secret|api[\s_-]?key|password)/i,
    policy: 'redact_column',
    category: 'secret',
  },
  {
    pattern: /(金额|工资|薪资|年薪|月薪|收入|支出|预算|合同额|单价|总价|费用|余额|amount|salary|price|revenue|cost|budget|balance)/i,
    policy: 'redact_column',
    category: 'amount',
    transformKind: 'affine_number',
  },
  {
    pattern: /(出生日期|入职日期|离职日期|签订日期|日期|时间|date|birthday|hire[\s_-]?date)/i,
    policy: 'redact_column',
    category: 'custom',
    transformKind: 'date_shift',
  },
  {
    pattern: /(备注|说明|详情|描述|其他条件|工作内容|简介|意见|批注|remark|remarks|note|notes|description|comment|comments|summary)/i,
    policy: 'content_scan',
    category: 'custom',
  },
];

export function cleanHeaderLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Collapse whitespace around CJK characters completely; keep single space between Latin words
  return trimmed
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])\s+([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])/g, '$1$2')
    .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, '$1$2')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const ISO_DATE_RE = /^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;
const PURE_NUMBER_RE = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/;

export function isDateLikeString(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  return ISO_DATE_RE.test(v);
}

export function isNumericString(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  return PURE_NUMBER_RE.test(v);
}

function looksLikeDataCell(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (isDateLikeString(v)) return true;
  if (isNumericString(v)) return true;
  // Long codes or IDs or phone numbers or emails
  if (/^\d{6,}$/.test(v)) return true;
  if (/^1[3-9]\d{9}$/.test(v)) return true;
  if (/^0\d{2,3}-\d{7,8}$/.test(v)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return true;
  // Long prose cell (> 40 chars) is almost certainly data, not a column header
  if (v.length > 40) return true;
  return false;
}

/**
 * Heuristically detects the header region (startRow..endRow, 0-indexed inclusive)
 * for both .xlsx (using merge spans + type inflection) and .csv (using sparse multi-level rows + type inflection).
 */
export function detectHeaderRegion(
  rows: string[][],
  merges: SpreadsheetMergeRange[],
): HeaderRegion {
  if (rows.length === 0) {
    return { startRow: -1, endRow: -1 };
  }

  const maxColCount = rows.slice(0, 20).reduce((max, r) => Math.max(max, r.length), 0);
  if (maxColCount === 0) {
    return { startRow: -1, endRow: -1 };
  }

  // 1. Check merges overlapping the top rows (rows 0..8)
  let maxHeaderEndFromMerges = -1;
  const topMerges = merges.filter((m) => m.startRow <= 6 && m.endRow <= 10);
  if (topMerges.length > 0) {
    // Expand contiguous merge region starting from row 0
    let frontier = 0;
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of topMerges) {
        if (m.startRow <= frontier && m.endRow > frontier) {
          // Verify that the row being absorbed doesn't look like data
          const rowVals = rows[m.endRow] ?? [];
          const nonEmpty = rowVals.filter((v) => v.trim().length > 0);
          const dataLikeCount = nonEmpty.filter(looksLikeDataCell).length;
          if (nonEmpty.length === 0 || dataLikeCount / nonEmpty.length < 0.35) {
            frontier = m.endRow;
            changed = true;
          }
        }
      }
    }
    if (frontier > 0) {
      maxHeaderEndFromMerges = frontier;
    }
  }

  // 2. Analyze first N rows for header-like vs data-like signals
  const scanLimit = Math.min(rows.length, 15);
  const rowStats = [];
  for (let r = 0; r < scanLimit; r += 1) {
    const row = rows[r] ?? [];
    let nonEmpty = 0;
    let dataLike = 0;
    let shortText = 0;
    for (let c = 0; c < row.length; c += 1) {
      const val = (row[c] ?? '').trim();
      if (!val) continue;
      nonEmpty += 1;
      if (looksLikeDataCell(val)) {
        dataLike += 1;
      } else if (val.length <= 24) {
        shortText += 1;
      }
    }
    const fillRatio = maxColCount > 0 ? nonEmpty / maxColCount : 0;
    const dataRatio = nonEmpty > 0 ? dataLike / nonEmpty : 0;
    const shortTextRatio = nonEmpty > 0 ? shortText / nonEmpty : 0;
    rowStats.push({ r, nonEmpty, dataLike, fillRatio, dataRatio, shortTextRatio });
  }

  // Check if row 0 is already data (headerless table)
  if (
    maxHeaderEndFromMerges < 0 &&
    rowStats[0] &&
    rowStats[0].nonEmpty > 0 &&
    rowStats[0].dataRatio >= 0.4
  ) {
    return { startRow: -1, endRow: -1 };
  }

  let endRow = Math.max(0, maxHeaderEndFromMerges);

  // If no merges already determined a multi-row header, check CSV/unmerged multi-level headers:
  // Top rows that are sparse (empty cells from merged header export) OR pure short text
  // immediately preceding the first dense data-like row.
  if (maxHeaderEndFromMerges < 0 && rows.length > 1) {
    let firstDataRow = -1;
    for (let r = 1; r < scanLimit; r += 1) {
      const st = rowStats[r];
      if (st.nonEmpty === 0) continue;
      if (st.dataRatio >= 0.15 || (st.fillRatio >= 0.8 && st.dataLike >= 1)) {
        firstDataRow = r;
        break;
      }
    }

    if (firstDataRow > 1) {
      // Check if rows 0..firstDataRow-1 are all pure-text / sparse header rows
      let allHeaderLike = true;
      for (let r = 0; r < firstDataRow; r += 1) {
        const st = rowStats[r];
        if (st.dataRatio > 0.1) {
          allHeaderLike = false;
          break;
        }
      }
      if (allHeaderLike && firstDataRow <= 6) {
        endRow = firstDataRow - 1;
      }
    } else if (firstDataRow === -1) {
      // All-text table (e.g. only names & cities, no numbers): default to single header row 0
      // unless row 0 is much sparser than row 1 (title banner row)
      if (rowStats[0].fillRatio < 0.4 && rowStats[1] && rowStats[1].fillRatio >= 0.7) {
        endRow = 1;
      } else {
        endRow = 0;
      }
    }
  }

  // Clamp endRow to valid range
  endRow = Math.min(endRow, rows.length - 1);
  return { startRow: 0, endRow };
}

/**
 * Resolves the effective header matrix within headerRegion (expanding merged cells,
 * and propagating left-to-right group labels for unmerged CSV multi-row headers).
 */
function buildExpandedHeaderGrid(
  rows: string[][],
  merges: SpreadsheetMergeRange[],
  headerRegion: HeaderRegion,
  colCount: number,
): string[][] {
  if (headerRegion.startRow < 0 || headerRegion.endRow < headerRegion.startRow) {
    return [];
  }
  const height = headerRegion.endRow - headerRegion.startRow + 1;
  const grid: string[][] = Array.from({ length: height }, (_, idx) => {
    const src = rows[headerRegion.startRow + idx] ?? [];
    return Array.from({ length: colCount }, (_, c) => cleanHeaderLabel(src[c] ?? ''));
  });

  // 1. Expand explicit .xlsx merges
  for (const m of merges) {
    if (m.endRow < headerRegion.startRow || m.startRow > headerRegion.endRow) continue;
    const rawVal = cleanHeaderLabel(rows[m.startRow]?.[m.startCol] ?? '');
    if (!rawVal) continue;
    const rStart = Math.max(m.startRow, headerRegion.startRow) - headerRegion.startRow;
    const rEnd = Math.min(m.endRow, headerRegion.endRow) - headerRegion.startRow;
    const cStart = Math.max(0, m.startCol);
    const cEnd = Math.min(colCount - 1, m.endCol);
    for (let r = rStart; r <= rEnd; r += 1) {
      for (let c = cStart; c <= cEnd; c += 1) {
        if (!grid[r][c]) {
          grid[r][c] = rawVal;
        }
      }
    }
  }

  // 2. For multi-row headers without explicit merges (e.g. CSV), forward-fill parent group headers
  // on non-bottom rows when a cell is empty and there is a non-empty child cell below it.
  if (merges.length === 0 && height > 1) {
    for (let r = 0; r < height - 1; r += 1) {
      let currentGroup = '';
      for (let c = 0; c < colCount; c += 1) {
        if (grid[r][c]) {
          currentGroup = grid[r][c];
        } else if (currentGroup) {
          // Only carry group header if a lower row has a sub-header in this column
          let hasLowerLabel = false;
          for (let lr = r + 1; lr < height; lr += 1) {
            if (grid[lr][c]) {
              hasLowerLabel = true;
              break;
            }
          }
          if (hasLowerLabel) {
            grid[r][c] = currentGroup;
          }
        }
      }
    }
  }

  return grid;
}

export function inferColumnPolicies(
  rows: string[][],
  merges: SpreadsheetMergeRange[],
  headerRegion: HeaderRegion,
  colCount: number,
  dateColumnsHint: Record<number, boolean> = {},
  headerCellOverrides: Record<number, number> = {},
): SpreadsheetColumnConfig[] {
  const expandedHeader = buildExpandedHeaderGrid(rows, merges, headerRegion, colCount);
  const height = expandedHeader.length;
  const dataStartRow = headerRegion.endRow >= 0 ? headerRegion.endRow + 1 : 0;

  // Step 1: Resolve leaf semantic headers
  const leafHeaders: string[] = [];
  for (let c = 0; c < colCount; c += 1) {
    const overrideRow = headerCellOverrides[c];
    if (
      typeof overrideRow === 'number' &&
      overrideRow >= headerRegion.startRow &&
      overrideRow <= headerRegion.endRow
    ) {
      const localR = overrideRow - headerRegion.startRow;
      const val = expandedHeader[localR]?.[c] || cleanHeaderLabel(rows[overrideRow]?.[c] ?? '');
      leafHeaders.push(val || `列${c + 1}`);
      continue;
    }

    let picked = '';
    for (let r = height - 1; r >= 0; r -= 1) {
      if (expandedHeader[r]?.[c]) {
        picked = expandedHeader[r][c];
        break;
      }
    }
    leafHeaders.push(picked || `列${c + 1}`);
  }

  // Step 2: Disambiguate duplicate leaf headers by prepending nearest distinct parent row label
  const counts = new Map<string, number>();
  for (const h of leafHeaders) {
    counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  const semanticHeaders = leafHeaders.map((leaf, c) => {
    if ((counts.get(leaf) ?? 0) <= 1 || headerCellOverrides[c] !== undefined || height <= 1) {
      return leaf;
    }
    for (let r = height - 2; r >= 0; r -= 1) {
      const parent = expandedHeader[r]?.[c];
      if (parent && parent !== leaf) {
        return `${parent}/${leaf}`;
      }
    }
    return leaf;
  });

  // Step 3: Infer column types, keyword policies, and strong-rule sampling check
  const sampleEnd = Math.min(rows.length, dataStartRow + SAMPLE_ROW_LIMIT);
  const columns: SpreadsheetColumnConfig[] = [];

  for (let c = 0; c < colCount; c += 1) {
    const semanticHeader = semanticHeaders[c];
    let numCount = 0;
    let dateCount = 0;
    let textCount = 0;
    let nonEmptyCount = 0;

    let warning: ColumnWarning | undefined;
    const sampleValues: string[] = [];

    for (let r = dataStartRow; r < sampleEnd; r += 1) {
      const val = (rows[r]?.[c] ?? '').trim();
      if (!val) continue;
      nonEmptyCount += 1;
      sampleValues.push(val);

      if (dateColumnsHint[c] || isDateLikeString(val)) {
        dateCount += 1;
      } else if (isNumericString(val)) {
        numCount += 1;
      } else {
        textCount += 1;
      }
    }

    let detectedType: SpreadsheetColumnConfig['detectedType'] = 'empty';
    if (nonEmptyCount > 0) {
      if (dateCount / nonEmptyCount >= 0.7) detectedType = 'date';
      else if (numCount / nonEmptyCount >= 0.7) detectedType = 'number';
      else if (textCount / nonEmptyCount >= 0.7) detectedType = 'text';
      else detectedType = 'mixed';
    }

    // Signal 1: Semantic header keyword match
    let policy: ColumnPolicyType = 'keep';
    let category: EntityCategory = 'custom';
    let transformKind: FormatPreservingKind | undefined;

    for (const rule of HEADER_KEYWORD_RULES) {
      if (rule.pattern.test(semanticHeader)) {
        policy = rule.policy;
        category = rule.category;
        transformKind = rule.transformKind;
        break;
      }
    }

    if (!transformKind) {
      if (detectedType === 'number') transformKind = 'affine_number';
      else if (detectedType === 'date') transformKind = 'date_shift';
    }

    // Signal 2: Strong-rule sampling check on first N data rows
    if (sampleValues.length > 0 && policy === 'keep') {
      const categoryCounts = new Map<EntityCategory, { count: number; sample: string }>();
      for (const val of sampleValues) {
        const hits = runRuleEngine(val, {
          enabledRules: STRONG_SAMPLING_RULES,
          whitelist: [],
          customTerms: [],
        });
        for (const hit of hits) {
          const prev = categoryCounts.get(hit.category);
          if (prev) {
            prev.count += 1;
          } else {
            categoryCounts.set(hit.category, { count: 1, sample: hit.original });
          }
        }
      }

      if (categoryCounts.size > 0) {
        let topCat: EntityCategory | null = null;
        let topInfo = { count: 0, sample: '' };
        for (const [cat, info] of categoryCounts.entries()) {
          if (info.count > topInfo.count) {
            topCat = cat;
            topInfo = info;
          }
        }
        if (topCat) {
          warning = {
            category: topCat,
            sampleCount: topInfo.count,
            sampleValue: topInfo.sample,
          };
          // If majority of column values match the strong rule, redact entire column;
          // if only mixed/occasional rows match (e.g. ID card hidden inside 招考数量), recommend content_scan!
          if (topInfo.count / nonEmptyCount >= 0.6) {
            policy = 'redact_column';
            category = topCat;
          } else {
            policy = 'content_scan';
          }
        }
      }
    }

    columns.push({
      colIndex: c,
      semanticHeader,
      ...(headerCellOverrides[c] !== undefined
        ? { headerCellOverrideRow: headerCellOverrides[c] }
        : {}),
      policy,
      category,
      ...(category === 'custom' ? { customPrefix: semanticHeader } : {}),
      ...(transformKind ? { transformKind } : {}),
      ...(warning ? { warning } : {}),
      detectedType,
    });
  }

  return columns;
}

export function recalculateSheetColumns(
  sheet: ParsedSpreadsheetSheet,
  nextHeaderRegion: HeaderRegion,
  overrides: Record<number, number> = {},
): ParsedSpreadsheetSheet {
  const columns = inferColumnPolicies(
    sheet.rows,
    sheet.merges,
    nextHeaderRegion,
    sheet.colCount,
    sheet.dateColumnsHint,
    overrides,
  );
  return {
    ...sheet,
    headerRegion: nextHeaderRegion,
    columns,
  };
}
