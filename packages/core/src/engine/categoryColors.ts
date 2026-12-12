import type { CategoryColorToken, CategoryId, RulePack } from '../types';

export interface CategoryColorScheme {
  /** Compact inline [placeholder] chip */
  tag: string;
  /** Soft inline background tint behind the whole span (no underline) */
  tint: string;
  /** Weakened inline [placeholder] text placed after the original value (no box/border) */
  placeholder: string;
  /** Stronger inline highlight with subtle bottom rule for Restore preview */
  restoreHighlight: string;
  /** Category filter pill when inactive */
  filterInactive: string;
  /** Category filter pill when active/selected */
  filterActive: string;
  /** Small indicator dot for filter pills and entity list headers */
  dot: string;
  /** Text accent for entity list placeholder */
  text: string;
  /** 6-char uppercase hex fill (no #) for preview-only OOXML <w:shd w:fill="..."/> */
  docxFill: string;
}

const INK_BLUE = {
  tag: 'bg-[#e6eff6] text-[#1a4363]',
  tint: 'bg-[#e8f1f8] hover:bg-[#dceaf4]',
  placeholder: 'text-[#3b6180]',
  restoreHighlight: 'bg-[#dce9f5] text-[#143752] border-b border-[#2b628c]/45 font-medium',
  filterInactive: 'bg-[#eaf2f8] text-[#1a4363] hover:bg-[#dceaf4]',
  filterActive: 'bg-[#1f4b6e] text-white',
  dot: 'bg-[#2b628c]',
  text: 'text-[#1a4363]',
  docxFill: 'DCE8F2',
} as const satisfies CategoryColorScheme;

const GARNET_TERRACOTTA = {
  tag: 'bg-[#f6e6e5] text-[#8d2d2a]',
  tint: 'bg-[#f7e9e8] hover:bg-[#f0dcd9]',
  placeholder: 'text-[#8c4340]',
  restoreHighlight: 'bg-[#f4dfdd] text-[#7a2320] border-b border-[#b44743]/45 font-medium',
  filterInactive: 'bg-[#f8eceb] text-[#8d2d2a] hover:bg-[#f1dedc]',
  filterActive: 'bg-[#9c3633] text-white',
  dot: 'bg-[#b44743]',
  text: 'text-[#8d2d2a]',
  docxFill: 'F5E1E0',
} as const satisfies CategoryColorScheme;

const WARM_OCHRE = {
  tag: 'bg-[#f6ebd7] text-[#7c4c0e]',
  tint: 'bg-[#f8efe0] hover:bg-[#f2e3ca]',
  placeholder: 'text-[#7d5520]',
  restoreHighlight: 'bg-[#f4e4c7] text-[#663d09] border-b border-[#b0701c]/45 font-medium',
  filterInactive: 'bg-[#f9f0e0] text-[#7c4c0e] hover:bg-[#f3e3c8]',
  filterActive: 'bg-[#8f5912] text-white',
  dot: 'bg-[#b0701c]',
  text: 'text-[#7c4c0e]',
  docxFill: 'F6EBD4',
} as const satisfies CategoryColorScheme;

const SAGE_PINE = {
  tag: 'bg-[#e3f0ea] text-[#1b5e41]',
  tint: 'bg-[#e7f3ec] hover:bg-[#daeae1]',
  placeholder: 'text-[#2f664d]',
  restoreHighlight: 'bg-[#dceee4] text-[#144c33] border-b border-[#2d825b]/45 font-medium',
  filterInactive: 'bg-[#eaf4ee] text-[#1b5e41] hover:bg-[#dcece3]',
  filterActive: 'bg-[#1f6a49] text-white',
  dot: 'bg-[#2d825b]',
  text: 'text-[#1b5e41]',
  docxFill: 'DCEEE8',
} as const satisfies CategoryColorScheme;

export const PALETTE = {
  indigo: INK_BLUE,
  violet: INK_BLUE,
  blue: INK_BLUE,
  emerald: SAGE_PINE,
  cyan: SAGE_PINE,
  fuchsia: GARNET_TERRACOTTA,
  rose: GARNET_TERRACOTTA,
  amber: WARM_OCHRE,
  orange: WARM_OCHRE,
  pink: GARNET_TERRACOTTA,
  slate: SAGE_PINE,
} as const satisfies Record<CategoryColorToken, CategoryColorScheme>;

const CORE_FALLBACK_COLORS: Record<string, CategoryColorToken> = {
  person: 'indigo',
  organization: 'violet',
  address: 'blue',
  email: 'cyan',
  bank_card: 'amber',
  card_security: 'amber',
  amount: 'amber',
  passport: 'rose',
  network: 'orange',
  secret: 'orange',
  vin: 'blue',
  swift_bic: 'amber',
  dob: 'indigo',
  date: 'slate',
  crypto: 'amber',
  custom: 'pink',
};

const packColorCache = new WeakMap<RulePack, Map<string, CategoryColorScheme>>();

function getPackColorMap(rulePack: RulePack): Map<string, CategoryColorScheme> {
  let cached = packColorCache.get(rulePack);
  if (!cached) {
    cached = new Map();
    for (const cat of rulePack.categories) {
      cached.set(cat.id, PALETTE[cat.color] ?? PALETTE.pink);
    }
    packColorCache.set(rulePack, cached);
  }
  return cached;
}

export function getCategoryColor(
  category: CategoryId,
  rulePack?: RulePack | null,
): CategoryColorScheme {
  if (rulePack) {
    const found = getPackColorMap(rulePack).get(category);
    if (found) return found;
  }
  const fallbackToken = CORE_FALLBACK_COLORS[category] ?? 'pink';
  return PALETTE[fallbackToken];
}
