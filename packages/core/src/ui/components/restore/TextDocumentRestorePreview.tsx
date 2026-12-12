import { useMemo } from 'react';
import { Image as ImageIcon, ShieldAlert } from 'lucide-react';
import {
  buildRestoredTextWithHighlights,
  parseTextString,
  type RestoredSpanHighlight,
} from '../../../engine/documents/textDocumentProcessor';
import type { EffectiveRestoreEntry } from '../../../engine/restore';
import { getCategoryColor } from '../../../engine/categoryColors';
import { useEdition, useMessages } from '../../edition/context';
import { cn } from '../../lib/utils';
import type {
  MarkdownBlockNode,
  MarkdownInlineNode,
  ParsedTextDocument,
  RulePack,
} from '../../../types';

interface TextDocumentRestorePreviewProps {
  textParsed: ParsedTextDocument;
  entries: EffectiveRestoreEntry[];
  disabledPlaceholders: Set<string>;
  fullwidthCompat: boolean;
  highlightRestored: boolean;
}

function renderHighlightedSlice(
  text: string,
  start: number,
  end: number,
  highlights: RestoredSpanHighlight[],
  enabled: boolean,
  keyPrefix: string,
  rulePack?: RulePack | null,
): React.ReactNode {
  if (end <= start) return null;
  if (!enabled || highlights.length === 0) {
    return text.slice(start, end);
  }

  const hits = highlights.filter((h) => h.end > start && h.start < end);
  if (hits.length === 0) return text.slice(start, end);

  const nodes: React.ReactNode[] = [];
  let cursor = start;

  for (let i = 0; i < hits.length; i += 1) {
    const h = hits[i];
    const hStart = Math.max(start, h.start);
    const hEnd = Math.min(end, h.end);
    if (hStart < cursor) continue;

    if (hStart > cursor) {
      nodes.push(<span key={`${keyPrefix}-p-${cursor}`}>{text.slice(cursor, hStart)}</span>);
    }

    nodes.push(
      <span
        key={`${keyPrefix}-h-${hStart}-${i}`}
        className={cn(
          'rounded-xs px-0.5 transition-colors',
          getCategoryColor(h.category, rulePack).restoreHighlight,
        )}
      >
        {text.slice(hStart, hEnd)}
      </span>,
    );
    cursor = hEnd;
  }

  if (cursor < end) {
    nodes.push(<span key={`${keyPrefix}-t-${cursor}`}>{text.slice(cursor, end)}</span>);
  }
  return nodes;
}

/**
 * Read-only Restore preview for .md (rendered Markdown with optional category highlight tints)
 * and .txt (plain text with optional category highlight tints).
 */
export function TextDocumentRestorePreview({
  textParsed,
  entries,
  disabledPlaceholders,
  fullwidthCompat,
  highlightRestored,
}: TextDocumentRestorePreviewProps) {
  const { rulePack } = useEdition();
  const t = useMessages();
  const { restoredText, highlights, restoredParsed } = useMemo(() => {
    const res = buildRestoredTextWithHighlights(textParsed.rawText, {
      entries,
      disabledPlaceholders,
      fullwidthCompat,
      rulePack,
    });
    const parsed = parseTextString(
      res.restoredText,
      textParsed.kind,
      textParsed.encoding,
      textParsed.lineEnding,
    );
    return { ...res, restoredParsed: parsed };
  }, [textParsed, entries, disabledPlaceholders, fullwidthCompat, rulePack]);

  if (restoredParsed.kind === 'txt') {
    return (
      <div className="mx-auto max-w-4xl pb-8">
        <div className="rounded-xl border border-border bg-card px-6 py-5 shadow-xs">
          <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-foreground">
            {renderHighlightedSlice(
              restoredText,
              0,
              restoredText.length,
              highlights,
              highlightRestored,
              'txt-restore',
              rulePack,
            )}
          </pre>
        </div>
      </div>
    );
  }

  const renderInline = (nodes: MarkdownInlineNode[], prefix: string): React.ReactNode =>
    nodes.map((node, idx) => {
      const key = `${prefix}-i-${idx}`;
      switch (node.type) {
        case 'text':
          return (
            <span key={key}>
              {renderHighlightedSlice(
                restoredText,
                node.start,
                node.end,
                highlights,
                highlightRestored,
                key,
                rulePack,
              )}
            </span>
          );
        case 'code_inline':
          return (
            <code
              key={key}
              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground"
            >
              {renderHighlightedSlice(
                restoredText,
                node.start,
                node.end,
                highlights,
                highlightRestored,
                key,
                rulePack,
              )}
            </code>
          );
        case 'strong':
          return (
            <strong key={key} className="font-semibold">
              {renderInline(node.children, key)}
            </strong>
          );
        case 'em':
          return (
            <em key={key} className="italic">
              {renderInline(node.children, key)}
            </em>
          );
        case 'strike':
          return (
            <del key={key} className="line-through">
              {renderInline(node.children, key)}
            </del>
          );
        case 'link':
          return (
            <span
              key={key}
              title={node.href}
              className="text-primary underline decoration-primary/45 underline-offset-2"
            >
              {renderInline(node.children, key)}
            </span>
          );
        case 'image': {
          if (node.imageKind === 'data') {
            return (
              <span key={key} className="my-2 inline-flex max-w-full flex-col gap-1">
                <img
                  src={node.src}
                  alt={node.alt}
                  className="max-h-80 max-w-full rounded-md border border-border object-contain"
                />
                {node.alt && <span className="text-[13px] text-muted-foreground">{node.alt}</span>}
              </span>
            );
          }
          const isRemote = node.imageKind === 'remote';
          return (
            <span
              key={key}
              className="my-2 flex max-w-lg flex-col gap-1 rounded-lg border border-dashed border-border bg-muted/40 px-3.5 py-2.5 text-[13px] text-muted-foreground"
            >
              <span className="flex items-center gap-2">
                {isRemote ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-warning" />
                ) : (
                  <ImageIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span className="font-medium text-foreground">
                  {isRemote ? t.mdExternalImagePlaceholder : t.mdLocalImagePlaceholder}
                </span>
              </span>
              {node.altEnd > node.altStart && (
                <span className="text-foreground">
                  {renderHighlightedSlice(
                    restoredText,
                    node.altStart,
                    node.altEnd,
                    highlights,
                    highlightRestored,
                    `${key}-alt`,
                    rulePack,
                  )}
                </span>
              )}
              {node.srcEnd > node.srcStart && (
                <span className="break-all font-mono text-[13px]">
                  {renderHighlightedSlice(
                    restoredText,
                    node.srcStart,
                    node.srcEnd,
                    highlights,
                    highlightRestored,
                    `${key}-src`,
                    rulePack,
                  )}
                </span>
              )}
            </span>
          );
        }
        case 'softbreak':
        case 'hardbreak':
          return <br key={key} />;
      }
    });

  const renderBlocks = (blocks: MarkdownBlockNode[], prefix: string): React.ReactNode =>
    blocks.map((block, idx) => {
      const key = `${prefix}-b-${idx}`;
      switch (block.type) {
        case 'heading': {
          const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
          return (
            <Tag
              key={key}
              className={cn(
                'break-words text-foreground',
                block.level === 1 && 'mt-5 mb-2.5 border-b border-border pb-1.5 text-xl font-bold tracking-tight first:mt-0',
                block.level === 2 && 'mt-4 mb-2 text-lg font-bold tracking-tight first:mt-0',
                block.level === 3 && 'mt-3.5 mb-1.5 text-base font-semibold first:mt-0',
                block.level >= 4 && 'mt-3 mb-1 text-sm font-semibold first:mt-0',
              )}
            >
              {renderInline(block.children, key)}
            </Tag>
          );
        }
        case 'paragraph':
          return (
            <p key={key} className="my-2 break-words text-sm leading-7 text-foreground first:mt-0 last:mb-0">
              {renderInline(block.children, key)}
            </p>
          );
        case 'code_block':
          return (
            <div key={key} className="my-3 overflow-hidden rounded-lg border border-border bg-muted/50">
              {block.language && (
                <div className="border-b border-border bg-muted/70 px-3 py-1 font-mono text-[13px] text-muted-foreground">
                  {block.language}
                </div>
              )}
              <pre className="overflow-x-auto px-3.5 py-2.5 font-mono text-[13px] leading-6 text-foreground">
                <code>
                  {renderHighlightedSlice(
                    restoredText,
                    block.start,
                    block.end,
                    highlights,
                    highlightRestored,
                    key,
                    rulePack,
                  )}
                </code>
              </pre>
            </div>
          );
        case 'blockquote':
          return (
            <blockquote
              key={key}
              className="my-3 rounded-r-md border-l-3 border-primary/45 bg-muted/30 py-1.5 pr-3 pl-4 text-foreground/90"
            >
              {renderBlocks(block.blocks, key)}
            </blockquote>
          );
        case 'list': {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag
              key={key}
              start={block.ordered ? block.startNumber : undefined}
              className={cn(
                'my-2 space-y-1 pl-6 text-sm leading-7 text-foreground',
                block.ordered ? 'list-decimal' : 'list-disc',
              )}
            >
              {block.items.map((li, liIdx) => (
                <li
                  key={`${key}-li-${liIdx}`}
                  className={cn(li.checked !== undefined && 'list-none -ml-4 flex items-start gap-2')}
                >
                  {li.checked !== undefined && (
                    <input
                      type="checkbox"
                      checked={li.checked}
                      readOnly
                      tabIndex={-1}
                      className="mt-2 h-3.5 w-3.5 shrink-0 accent-primary"
                    />
                  )}
                  <div className="min-w-0 flex-1">{renderBlocks(li.blocks, `${key}-li-${liIdx}`)}</div>
                </li>
              ))}
            </ListTag>
          );
        }
        case 'table':
          return (
            <div key={key} className="my-3 overflow-x-auto rounded-md border border-border">
              <table className="w-full border-collapse text-left text-[13px]">
                {block.headers.length > 0 && (
                  <thead>
                    <tr className="border-b border-border bg-muted/60">
                      {block.headers.map((cell, cIdx) => (
                        <th
                          key={`${key}-th-${cIdx}`}
                          style={cell.align ? { textAlign: cell.align } : undefined}
                          className="min-w-[100px] border-r border-border px-3 py-2 font-semibold last:border-r-0"
                        >
                          {renderInline(cell.children, `${key}-th-${cIdx}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={`${key}-tr-${rIdx}`} className="border-b border-border last:border-b-0">
                      {row.map((cell, cIdx) => (
                        <td
                          key={`${key}-td-${rIdx}-${cIdx}`}
                          style={cell.align ? { textAlign: cell.align } : undefined}
                          className="min-w-[100px] border-r border-border px-3 py-2 align-top last:border-r-0"
                        >
                          {renderInline(cell.children, `${key}-td-${rIdx}-${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        case 'hr':
          return <hr key={key} className="my-4 border-border" />;
      }
    });

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-8">
      {restoredParsed.frontmatter && (
        <div className="rounded-lg border border-border bg-muted/35 px-4 py-3">
          <div className="mb-1.5 text-[13px] font-semibold tracking-wide text-muted-foreground uppercase">
            {t.mdFrontmatterTitle}
          </div>
          <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-6 text-foreground">
            {renderHighlightedSlice(
              restoredText,
              restoredParsed.frontmatter.contentStart,
              restoredParsed.frontmatter.contentEnd,
              highlights,
              highlightRestored,
              'md-fm-restore',
              rulePack,
            )}
          </pre>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card px-6 py-5 shadow-xs">
        {renderBlocks(restoredParsed.blocks, 'restore-md')}
      </div>
    </div>
  );
}
