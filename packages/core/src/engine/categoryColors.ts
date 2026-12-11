import type { CategoryColorToken, CategoryId, RulePack } from '../types';

export interface CategoryColorScheme {
  /** Compact inline [placeholder] chip */
  tag: string;
  /** Soft inline background tint behind the whole span (no underline) */
  tint: string;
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

export const PALETTE = {
  indigo: {
    tag: 'bg-indigo-100/90 text-indigo-700 ring-1 ring-indigo-300/60',
    tint: 'bg-indigo-50/85 hover:bg-indigo-100/75',
    filterInactive:
      'bg-indigo-50/90 text-indigo-700 ring-1 ring-indigo-200/80 hover:bg-indigo-100/80',
    filterActive: 'bg-indigo-600 text-white ring-1 ring-indigo-600',
    dot: 'bg-indigo-500',
    text: 'text-indigo-700',
    docxFill: 'E0E7FF',
  },
  violet: {
    tag: 'bg-violet-100/90 text-violet-700 ring-1 ring-violet-300/60',
    tint: 'bg-violet-50/85 hover:bg-violet-100/75',
    filterInactive:
      'bg-violet-50/90 text-violet-700 ring-1 ring-violet-200/80 hover:bg-violet-100/80',
    filterActive: 'bg-violet-600 text-white ring-1 ring-violet-600',
    dot: 'bg-violet-500',
    text: 'text-violet-700',
    docxFill: 'EDE9FE',
  },
  blue: {
    tag: 'bg-blue-100/90 text-blue-700 ring-1 ring-blue-300/60',
    tint: 'bg-blue-50/85 hover:bg-blue-100/75',
    filterInactive: 'bg-blue-50/90 text-blue-700 ring-1 ring-blue-200/80 hover:bg-blue-100/80',
    filterActive: 'bg-blue-600 text-white ring-1 ring-blue-600',
    dot: 'bg-blue-500',
    text: 'text-blue-700',
    docxFill: 'DBEAFE',
  },
  emerald: {
    tag: 'bg-emerald-100/90 text-emerald-700 ring-1 ring-emerald-300/60',
    tint: 'bg-emerald-50/85 hover:bg-emerald-100/75',
    filterInactive:
      'bg-emerald-50/90 text-emerald-700 ring-1 ring-emerald-200/80 hover:bg-emerald-100/80',
    filterActive: 'bg-emerald-600 text-white ring-1 ring-emerald-600',
    dot: 'bg-emerald-500',
    text: 'text-emerald-700',
    docxFill: 'D1FAE5',
  },
  cyan: {
    tag: 'bg-cyan-100/90 text-cyan-800 ring-1 ring-cyan-300/60',
    tint: 'bg-cyan-50/85 hover:bg-cyan-100/75',
    filterInactive: 'bg-cyan-50/90 text-cyan-800 ring-1 ring-cyan-200/80 hover:bg-cyan-100/80',
    filterActive: 'bg-cyan-600 text-white ring-1 ring-cyan-600',
    dot: 'bg-cyan-500',
    text: 'text-cyan-800',
    docxFill: 'CFFAFE',
  },
  fuchsia: {
    tag: 'bg-fuchsia-100/90 text-fuchsia-700 ring-1 ring-fuchsia-300/60',
    tint: 'bg-fuchsia-50/85 hover:bg-fuchsia-100/75',
    filterInactive:
      'bg-fuchsia-50/90 text-fuchsia-700 ring-1 ring-fuchsia-200/80 hover:bg-fuchsia-100/80',
    filterActive: 'bg-fuchsia-600 text-white ring-1 ring-fuchsia-600',
    dot: 'bg-fuchsia-500',
    text: 'text-fuchsia-700',
    docxFill: 'FAE8FF',
  },
  rose: {
    tag: 'bg-rose-100/90 text-rose-700 ring-1 ring-rose-300/60',
    tint: 'bg-rose-50/85 hover:bg-rose-100/75',
    filterInactive: 'bg-rose-50/90 text-rose-700 ring-1 ring-rose-200/80 hover:bg-rose-100/80',
    filterActive: 'bg-rose-600 text-white ring-1 ring-rose-600',
    dot: 'bg-rose-500',
    text: 'text-rose-700',
    docxFill: 'FFE4E6',
  },
  amber: {
    tag: 'bg-amber-100/90 text-amber-800 ring-1 ring-amber-300/60',
    tint: 'bg-amber-50/85 hover:bg-amber-100/75',
    filterInactive:
      'bg-amber-50/90 text-amber-800 ring-1 ring-amber-200/80 hover:bg-amber-100/80',
    filterActive: 'bg-amber-600 text-white ring-1 ring-amber-600',
    dot: 'bg-amber-500',
    text: 'text-amber-800',
    docxFill: 'FEF3C7',
  },
  orange: {
    tag: 'bg-orange-100/90 text-orange-800 ring-1 ring-orange-300/60',
    tint: 'bg-orange-50/85 hover:bg-orange-100/75',
    filterInactive:
      'bg-orange-50/90 text-orange-800 ring-1 ring-orange-200/80 hover:bg-orange-100/80',
    filterActive: 'bg-orange-600 text-white ring-1 ring-orange-600',
    dot: 'bg-orange-500',
    text: 'text-orange-800',
    docxFill: 'FFEDD5',
  },
  pink: {
    tag: 'bg-pink-100/90 text-pink-700 ring-1 ring-pink-300/60',
    tint: 'bg-pink-50/85 hover:bg-pink-100/75',
    filterInactive: 'bg-pink-50/90 text-pink-700 ring-1 ring-pink-200/80 hover:bg-pink-100/80',
    filterActive: 'bg-pink-600 text-white ring-1 ring-pink-600',
    dot: 'bg-pink-500',
    text: 'text-pink-700',
    docxFill: 'FCE7F3',
  },
  slate: {
    tag: 'bg-slate-200/85 text-slate-700 ring-1 ring-slate-300/70',
    tint: 'bg-slate-100/85 hover:bg-slate-200/65',
    filterInactive:
      'bg-slate-100/90 text-slate-700 ring-1 ring-slate-200/90 hover:bg-slate-200/70',
    filterActive: 'bg-slate-700 text-white ring-1 ring-slate-700',
    dot: 'bg-slate-500',
    text: 'text-slate-700',
    docxFill: 'E2E8F0',
  },
} as const satisfies Record<CategoryColorToken, CategoryColorScheme>;

const CORE_FALLBACK_COLORS: Record<string, CategoryColorToken> = {
  person: 'indigo',
  organization: 'violet',
  address: 'blue',
  email: 'cyan',
  bank_card: 'amber',
  amount: 'amber',
  passport: 'rose',
  network: 'orange',
  secret: 'orange',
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
