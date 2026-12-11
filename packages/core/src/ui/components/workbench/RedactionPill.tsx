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
        'mx-0.5 inline cursor-pointer rounded-sm px-1 py-0.5 leading-[1.45] transition-colors duration-150 [box-decoration-break:clone] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
        dimmed && 'opacity-30',
        span.enabled
          ? color.tint
          : 'border border-dashed border-border bg-muted/45 text-foreground hover:bg-muted/80',
      )}
    >
      {span.enabled ? (
        <>
          <span
            data-redaction-placeholder="true"
            className={cn(
              'mr-1 inline-block rounded-sm px-1 py-0 font-mono text-[13px] font-medium whitespace-nowrap align-baseline leading-[1.35] select-none',
              color.tag,
            )}
          >
            {span.placeholder}
          </span>
          <span
            data-char-start={span.start}
            data-char-end={span.end}
            className="text-[13px] text-muted-foreground"
          >
            {span.original}
          </span>
        </>
      ) : (
        <span
          data-char-start={span.start}
          data-char-end={span.end}
          className="text-[13px] text-foreground"
        >
          {span.original}
        </span>
      )}
    </span>
  );
}
