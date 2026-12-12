import { Pencil } from 'lucide-react';
import { getCategoryColor } from '../../../engine/categoryColors';
import { formatMessage, useEdition, useMessages } from '../../edition/context';
import { cn } from '../../lib/utils';
import type { RedactionSpan } from '../../../types';

interface RedactionPillProps {
  span: RedactionSpan;
  dimmed?: boolean;
  onToggle: (span: RedactionSpan) => void;
  onEdit: (span: RedactionSpan, anchorEl: HTMLElement) => void;
}

/**
 * Interactive inline redaction highlight shared across plain-text and structured .docx review panes.
 * Uses pure inline flow (`box-decoration-clone`) so long values and narrow table cells wrap smoothly.
 * Left-click toggles redaction; right-click opens the inline edit popover.
 */
export function RedactionPill({
  span,
  dimmed = false,
  onToggle,
  onEdit,
}: RedactionPillProps) {
  const { rulePack } = useEdition();
  const t = useMessages();
  const color = getCategoryColor(span.category, rulePack);

  const tooltip = span.enabled
    ? formatMessage(t.pillTooltipRedact, { original: span.original })
    : formatMessage(t.pillTooltipKeep, { placeholder: span.placeholder });

  return (
    <span
      role="button"
      tabIndex={0}
      data-span-id={span.id}
      title={tooltip}
      onClick={() => {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
          return;
        }
        onToggle(span);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onEdit(span, e.currentTarget);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle(span);
        } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          onEdit(span, e.currentTarget);
        }
      }}
      className={cn(
        'group/pill inline cursor-pointer rounded-sm px-1.5 py-0.5 leading-[1.45] transition-colors duration-150 [box-decoration-break:clone] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
        dimmed && 'opacity-30',
        span.enabled
          ? color.tint
          : 'bg-muted/50 text-muted-foreground underline decoration-dashed decoration-muted-foreground/50 underline-offset-4 hover:bg-muted/80',
      )}
    >
      {span.enabled ? (
        <>
          <span
            data-char-start={span.start}
            data-char-end={span.end}
            className="text-sm font-medium text-foreground"
          >
            {span.original}
          </span>
          <span className="whitespace-nowrap select-none">
            {'\u00A0'}
            <span
              data-redaction-placeholder="true"
              className={cn(
                'font-mono text-xs font-normal whitespace-nowrap align-baseline',
                color.placeholder,
              )}
            >
              {span.placeholder}
            </span>
          </span>
        </>
      ) : (
        <span
          data-char-start={span.start}
          data-char-end={span.end}
          className="text-sm text-foreground"
        >
          {span.original}
        </span>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          const pillEl = e.currentTarget.closest('[data-span-id]') as HTMLElement | null;
          if (pillEl) onEdit(span, pillEl);
        }}
        title={t.editOrWhitelistTitle}
        aria-label={t.editOrWhitelistTitle}
        className="ml-0 inline-flex h-4 w-0 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-sm align-middle text-muted-foreground opacity-0 transition-[width,margin,opacity] duration-150 select-none group-hover/pill:ml-1 group-hover/pill:w-4 group-hover/pill:opacity-100 group-focus-within/pill:ml-1 group-focus-within/pill:w-4 group-focus-within/pill:opacity-100 hover:bg-background/80 hover:text-foreground focus-visible:ml-1 focus-visible:w-4 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Pencil className="h-3 w-3" />
      </button>
    </span>
  );
}
