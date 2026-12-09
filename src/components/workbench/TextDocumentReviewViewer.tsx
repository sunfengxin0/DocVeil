import { useMemo } from 'react';
import {
  AlertCircle,
  Image as ImageIcon,
  Link2,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { RedactionPill } from '@/components/workbench/RedactionPill';
import { cn } from '@/lib/utils';
import type {
  DocxBatchItem,
  EntityCategory,
  Locale,
  MarkdownBlockNode,
  MarkdownInlineNode,
  RedactionSpan,
} from '@/types';

interface TextDocumentReviewViewerProps {
  item: DocxBatchItem;
  locale: Locale;
  selectedCategory: EntityCategory | 'all';
  onToggleSpan: (span: RedactionSpan) => void;
  onEditSpan: (span: RedactionSpan, anchorEl: HTMLElement) => void;
}

function getOverlappingSpans(
  sortedSpans: RedactionSpan[],
  start: number,
  end: number,
): RedactionSpan[] {
  if (end <= start || sortedSpans.length === 0) return [];
  const hits: RedactionSpan[] = [];
  for (const sp of sortedSpans) {
    if (sp.end <= start) continue;
    if (sp.start >= end) break;
    hits.push(sp);
  }
  return hits;
}

/**
 * Renders a contiguous slice [start, end) of `rawText` with embedded interactive
 * RedactionPills and exact `data-char-start`/`data-char-end` attributes for drag-selection.
 */
function renderRangeWithPills(
  rawText: string,
  start: number,
  end: number,
  sortedSpans: RedactionSpan[],
  options: {
    locale: Locale;
    selectedCategory: EntityCategory | 'all';
    onToggleSpan: (span: RedactionSpan) => void;
    onEditSpan: (span: RedactionSpan, anchorEl: HTMLElement) => void;
    inlineGroupId?: string;
    keyPrefix: string;
  },
): React.ReactNode {
  if (end <= start) return null;
  const overlapping = getOverlappingSpans(sortedSpans, start, end);

  if (overlapping.length === 0) {
    return (
      <span
        data-char-start={start}
        data-char-end={end}
        data-inline-group={options.inlineGroupId}
      >
        {rawText.slice(start, end)}
      </span>
    );
  }

  const nodes: React.ReactNode[] = [];
  let cursor = start;

  for (const sp of overlapping) {
    const segStart = Math.max(start, sp.start);
    const segEnd = Math.min(end, sp.end);
    if (segStart < cursor) continue;

    if (segStart > cursor) {
      nodes.push(
        <span
          key={`${options.keyPrefix}-t-${cursor}`}
          data-char-start={cursor}
          data-char-end={segStart}
          data-inline-group={options.inlineGroupId}
        >
          {rawText.slice(cursor, segStart)}
        </span>,
      );
    }

    // Only emit full RedactionPill when the span fits inside this leaf (standard case)
    if (sp.start >= start && sp.end <= end) {
      nodes.push(
        <span
          key={`${options.keyPrefix}-p-${sp.id}`}
          data-inline-group={options.inlineGroupId}
        >
          <RedactionPill
            span={sp}
            locale={options.locale}
            dimmed={options.selectedCategory !== 'all' && sp.category !== options.selectedCategory}
            onToggle={options.onToggleSpan}
            onEdit={options.onEditSpan}
          />
        </span>,
      );
    } else {
      nodes.push(
        <span
          key={`${options.keyPrefix}-part-${segStart}`}
          data-char-start={segStart}
          data-char-end={segEnd}
          data-inline-group={options.inlineGroupId}
        >
          {rawText.slice(segStart, segEnd)}
        </span>,
      );
    }

    cursor = segEnd;
  }

  if (cursor < end) {
    nodes.push(
      <span
        key={`${options.keyPrefix}-tail-${cursor}`}
        data-char-start={cursor}
        data-char-end={end}
        data-inline-group={options.inlineGroupId}
      >
        {rawText.slice(cursor, end)}
      </span>,
    );
  }

  return nodes;
}

export function TextDocumentReviewViewer({
  item,
  locale,
  selectedCategory,
  onToggleSpan,
  onEditSpan,
}: TextDocumentReviewViewerProps) {
  const sortedSpans = useMemo(
    () => [...item.spans].sort((a, b) => a.start - b.start),
    [item.spans],
  );

  if (item.status === 'parsing') {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>
          {locale === 'zh' ? '正在解析文档内容...' : 'Parsing document content...'}
        </span>
      </div>
    );
  }

  if (item.status === 'error' || !item.textParsed) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive-border bg-destructive-subtle p-4 text-sm text-destructive">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>
          {item.errorMessage || (locale === 'zh' ? '文档解析失败' : 'Failed to parse document')}
        </span>
      </div>
    );
  }

  const parsed = item.textParsed;
  const rawText = parsed.rawText;

  const pillOpts = {
    locale,
    selectedCategory,
    onToggleSpan,
    onEditSpan,
  };

  // Plain .txt read-only document view
  if (parsed.kind === 'txt') {
    return (
      <div className="mx-auto max-w-4xl space-y-4 pb-8">
        <div className="rounded-xl border border-border bg-card px-6 py-5 shadow-xs">
          {parsed.lines.map((line) => (
            <div
              key={line.segmentId}
              data-segment-id={line.segmentId}
              className="min-h-6 whitespace-pre-wrap break-words text-sm leading-7 text-foreground"
            >
              {line.text.length === 0 ? (
                <span className="inline-block h-4">&nbsp;</span>
              ) : (
                renderRangeWithPills(rawText, line.start, line.end, sortedSpans, {
                  ...pillOpts,
                  keyPrefix: line.segmentId,
                })
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Markdown interactive structured review view (ADR-0006)
  const renderInlineNodes = (nodes: MarkdownInlineNode[], keyPrefix: string): React.ReactNode =>
    nodes.map((node, idx) => {
      const key = `${keyPrefix}-in-${idx}`;
      switch (node.type) {
        case 'text':
          return (
            <span key={key}>
              {renderRangeWithPills(rawText, node.start, node.end, sortedSpans, {
                ...pillOpts,
                inlineGroupId: node.inlineGroupId,
                keyPrefix: key,
              })}
            </span>
          );
        case 'code_inline':
          return (
            <code
              key={key}
              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground"
            >
              {renderRangeWithPills(rawText, node.start, node.end, sortedSpans, {
                ...pillOpts,
                inlineGroupId: node.inlineGroupId,
                keyPrefix: key,
              })}
            </code>
          );
        case 'strong':
          return (
            <strong key={key} className="font-semibold">
              {renderInlineNodes(node.children, key)}
            </strong>
          );
        case 'em':
          return (
            <em key={key} className="italic">
              {renderInlineNodes(node.children, key)}
            </em>
          );
        case 'strike':
          return (
            <del key={key} className="line-through">
              {renderInlineNodes(node.children, key)}
            </del>
          );
        case 'link': {
          const hrefHits =
            node.hrefEnd > node.hrefStart
              ? getOverlappingSpans(sortedSpans, node.hrefStart, node.hrefEnd)
              : [];
          return (
            <span key={key} className="inline">
              <span
                title={
                  locale === 'zh'
                    ? `链接地址（审阅区已禁用跳转）：${node.href}`
                    : `Link URL (navigation disabled): ${node.href}`
                }
                className="text-primary underline decoration-primary/45 underline-offset-2"
              >
                {renderInlineNodes(node.children, `${key}-l`)}
              </span>
              {hrefHits.length > 0 && (
                <span className="ml-1 inline-flex flex-wrap items-center gap-1 rounded border border-border bg-muted/60 px-1.5 py-0.5 align-baseline text-[12px] text-muted-foreground">
                  <Link2 className="h-3 w-3 shrink-0" />
                  {hrefHits.map((sp) => (
                    <RedactionPill
                      key={`${key}-href-${sp.id}`}
                      span={sp}
                      locale={locale}
                      dimmed={selectedCategory !== 'all' && sp.category !== selectedCategory}
                      onToggle={onToggleSpan}
                      onEdit={onEditSpan}
                    />
                  ))}
                </span>
              )}
            </span>
          );
        }
        case 'image': {
          const altHasRange = node.altEnd > node.altStart;
          const srcHasRange = node.srcEnd > node.srcStart;

          if (node.imageKind === 'data') {
            return (
              <span key={key} className="my-2 inline-flex max-w-full flex-col gap-1.5">
                <img
                  src={node.src}
                  alt={node.alt}
                  className="max-h-80 max-w-full rounded-md border border-border object-contain"
                />
                {altHasRange && (
                  <span className="text-[12px] text-muted-foreground">
                    {renderRangeWithPills(rawText, node.altStart, node.altEnd, sortedSpans, {
                      ...pillOpts,
                      inlineGroupId: `${key}-alt`,
                      keyPrefix: `${key}-alt`,
                    })}
                  </span>
                )}
              </span>
            );
          }

          const isRemote = node.imageKind === 'remote';
          return (
            <span
              key={key}
              className="my-2 flex max-w-lg flex-col gap-1.5 rounded-lg border border-dashed border-border bg-muted/40 px-3.5 py-2.5 text-[13px] text-muted-foreground"
            >
              <span className="flex items-center gap-2 select-none">
                {isRemote ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-warning" />
                ) : (
                  <ImageIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span className="font-medium text-foreground">
                  {isRemote
                    ? locale === 'zh'
                      ? '外链图片占位（已拦截加载以防隐私外泄）'
                      : 'External image placeholder (blocked for privacy)'
                    : locale === 'zh'
                      ? '本地图片占位（相对路径未加载）'
                      : 'Local image placeholder (relative path not loaded)'}
                </span>
              </span>
              {altHasRange && (
                <span className="text-foreground">
                  <span className="mr-1 text-muted-foreground select-none">alt:</span>
                  {renderRangeWithPills(rawText, node.altStart, node.altEnd, sortedSpans, {
                    ...pillOpts,
                    inlineGroupId: `${key}-alt`,
                    keyPrefix: `${key}-alt`,
                  })}
                </span>
              )}
              {srcHasRange && (
                <span className="break-all font-mono text-[12px] text-muted-foreground">
                  {renderRangeWithPills(rawText, node.srcStart, node.srcEnd, sortedSpans, {
                    ...pillOpts,
                    inlineGroupId: `${key}-src`,
                    keyPrefix: `${key}-src`,
                  })}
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

  const renderBlocks = (blocks: MarkdownBlockNode[], keyPrefix: string): React.ReactNode =>
    blocks.map((block, idx) => {
      const key = `${keyPrefix}-b-${idx}`;
      switch (block.type) {
        case 'heading': {
          const headingClass = cn(
            'break-words text-foreground',
            block.level === 1 && 'mt-5 mb-2.5 border-b border-border pb-1.5 text-xl font-bold tracking-tight first:mt-0',
            block.level === 2 && 'mt-4 mb-2 text-lg font-bold tracking-tight first:mt-0',
            block.level === 3 && 'mt-3.5 mb-1.5 text-base font-semibold first:mt-0',
            block.level >= 4 && 'mt-3 mb-1 text-sm font-semibold first:mt-0',
          );
          const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
          return (
            <Tag key={key} data-segment-id={block.segmentId} className={headingClass}>
              {renderInlineNodes(block.children, key)}
            </Tag>
          );
        }
        case 'paragraph':
          return (
            <p
              key={key}
              data-segment-id={block.segmentId}
              className="my-2 break-words text-sm leading-7 text-foreground first:mt-0 last:mb-0"
            >
              {renderInlineNodes(block.children, key)}
            </p>
          );
        case 'code_block':
          return (
            <div
              key={key}
              data-segment-id={block.segmentId}
              className="my-3 overflow-hidden rounded-lg border border-border bg-muted/50"
            >
              {block.language && (
                <div className="border-b border-border bg-muted/70 px-3 py-1 font-mono text-[12px] text-muted-foreground select-none">
                  {block.language}
                </div>
              )}
              <pre className="overflow-x-auto px-3.5 py-2.5 font-mono text-[13px] leading-6 text-foreground">
                <code>
                  {renderRangeWithPills(rawText, block.start, block.end, sortedSpans, {
                    ...pillOpts,
                    inlineGroupId: block.inlineGroupId,
                    keyPrefix: key,
                  })}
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
                          data-segment-id={cell.segmentId}
                          style={cell.align ? { textAlign: cell.align } : undefined}
                          className="min-w-[100px] border-r border-border px-3 py-2 font-semibold last:border-r-0"
                        >
                          {renderInlineNodes(cell.children, `${key}-th-${cIdx}`)}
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
                          data-segment-id={cell.segmentId}
                          style={cell.align ? { textAlign: cell.align } : undefined}
                          className="min-w-[100px] border-r border-border px-3 py-2 align-top last:border-r-0"
                        >
                          {renderInlineNodes(cell.children, `${key}-td-${rIdx}-${cIdx}`)}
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
      {parsed.hasImages && (
        <div className="flex items-center gap-2 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-[13px] text-warning select-none">
          <ImageIcon className="h-4 w-4 shrink-0" />
          <span>
            {locale === 'zh'
              ? '文档含图片引用，图片内文字未自动脱敏；本地相对路径与外链图片以占位图显示（0 外发请求）。'
              : 'This Markdown references images; image text is not redacted, and local/external images show as zero-network placeholders.'}
          </span>
        </div>
      )}

      {parsed.frontmatter && (
        <div className="rounded-lg border border-border bg-muted/35 px-4 py-3">
          <div className="mb-1.5 text-[13px] font-semibold tracking-wide text-muted-foreground uppercase select-none">
            {locale === 'zh' ? '文档属性 (Frontmatter)' : 'Frontmatter'}
          </div>
          <div
            data-segment-id="md-frontmatter"
            className="whitespace-pre-wrap break-words font-mono text-[13px] leading-6 text-foreground"
          >
            {renderRangeWithPills(
              rawText,
              parsed.frontmatter.contentStart,
              parsed.frontmatter.contentEnd,
              sortedSpans,
              {
                ...pillOpts,
                inlineGroupId: 'md-fm-group',
                keyPrefix: 'md-fm',
              },
            )}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card px-6 py-5 shadow-xs">
        {parsed.blocks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {locale === 'zh' ? '空文档' : 'Empty document'}
          </p>
        ) : (
          renderBlocks(parsed.blocks, 'md-root')
        )}
      </div>
    </div>
  );
}
