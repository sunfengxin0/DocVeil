import { useEffect, useRef, useState } from 'react';
import { Tag, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RULE_DEFINITIONS } from '@/i18n/messages';
import type { SelectionAnchor } from '@/lib/reviewSelection';
import type { EntityCategory, Locale } from '@/types';

const POPOVER_WIDTH = 296;
const POPOVER_EST_HEIGHT = 148;

export function computeManualMarkPopoverPos(anchor: SelectionAnchor): { top: number; left: number } {
  const margin = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = anchor.left;
  if (left + POPOVER_WIDTH + margin > vw) {
    left = vw - POPOVER_WIDTH - margin;
  }
  left = Math.max(margin, left);

  let top = anchor.bottom + margin;
  if (top + POPOVER_EST_HEIGHT + margin > vh && anchor.top - POPOVER_EST_HEIGHT - margin > margin) {
    top = anchor.top - POPOVER_EST_HEIGHT - margin;
  }
  top = Math.min(Math.max(margin, top), Math.max(margin, vh - POPOVER_EST_HEIGHT - margin));

  return { top, left };
}

interface ManualMarkPopoverProps {
  text: string;
  anchor: SelectionAnchor;
  locale: Locale;
  onConfirm: (category: EntityCategory, applyAll: boolean) => void;
  onClose: () => void;
}

export function ManualMarkPopover({
  text,
  anchor,
  locale,
  onConfirm,
  onClose,
}: ManualMarkPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [category, setCategory] = useState<EntityCategory>('person');
  const [applyAll, setApplyAll] = useState(true);

  const pos = computeManualMarkPopoverPos(anchor);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (
        target.closest('[data-radix-popper-content-wrapper]') ||
        target.closest('[role="listbox"]')
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [onClose]);

  return (
    <div
      ref={popoverRef}
      style={{ top: pos.top, left: pos.left, width: POPOVER_WIDTH }}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed z-40 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-lg"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2 text-[13px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <Tag className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate font-medium text-foreground" title={text}>
            “{text}”
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          className="h-6 w-6 shrink-0"
          aria-label="Close"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      <Select
        value={category}
        onValueChange={(value) => setCategory(value as EntityCategory)}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {RULE_DEFINITIONS.map((r) => (
            <SelectItem key={r.key} value={r.key}>
              {locale === 'zh' ? r.zhLabel : r.enLabel}
            </SelectItem>
          ))}
          <SelectItem value="custom">
            {locale === 'zh' ? '自定义敏感词' : 'Custom Term'}
          </SelectItem>
        </SelectContent>
      </Select>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-[13px]">
        <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none">
          <Checkbox
            checked={applyAll}
            onCheckedChange={(checked) => setApplyAll(checked === true)}
          />
          <span>{locale === 'zh' ? '当前文档全文同词' : 'All in document'}</span>
        </label>
        <Button type="button" size="xs" onClick={() => onConfirm(category, applyAll)}>
          {locale === 'zh' ? '标记脱敏' : 'Redact'}
        </Button>
      </div>
    </div>
  );
}
