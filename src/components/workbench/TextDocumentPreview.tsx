import { useMemo } from 'react';
import { AlertCircle, Image as ImageIcon, Loader2, ShieldAlert } from 'lucide-react';
import { buildRedactedText } from '@/engine/merger';
import { parseTextString } from '@/engine/documents/textDocumentProcessor';
import { cn } from '@/lib/utils';
import type {
  DocxBatchItem,
  Locale,
  MarkdownBlockNode,
  MarkdownInlineNode,
} from '@/types';

interface TextDocumentPreviewProps {
  item: DocxBatchItem;
  locale: Locale;
}

/**
 * On-demand read-only "Layout Preview" tab for .md and .txt files in the unified document batch.
 * Renders the redacted Markdown (with placeholders substituted) or redacted plain text.
 */
export function TextDocumentPreview({ item, locale }: TextDocumentPreviewProps) {
  const redactedParsed = useMemo(() => {
    if (!item.textParsed || item.status === 'error') return null;
    const redactedText = buildRedactedText(item.textParsed.rawText, item.spans);
    return parseTextString(
      redactedText,
      item.textParsed.kind,
      item.textParsed.encoding,
      item.textParsed.lineEnding,
    );
  }, [item.textParsed, item.status, item.spans]);

  if (item.status === 'parsing') {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>{locale === 'zh' ? '正在解析文档...' : 'Parsing document...'}</span>
      </div>
    );
  }

  if (item.status === 'error' || !redactedParsed) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive-border bg-destructive-subtle p-4 text-sm text-destructive">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>
          {item.errorMessage || (locale === 'zh' ? '文档解析失败' : 'Failed to parse document')}
        </span>
      </div>
    );
  }

  if (redactedParsed.kind === 'txt') {
    return (
      <div className="mx-auto max-w-4xl pb-8">
        <div className="rounded-xl border border-border bg-card px-6 py-5 shadow-xs">
          <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-foreground">
            {redactedParsed.rawText}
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
          return <span key={key}>{node.text}</span>;
        case 'code_inline':
          return (
            <code
              key={key}
              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground"
            >
              {node.text}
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
                {node.alt && <span className="text-[12px] text-muted-foreground">{node.alt}</span>}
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
                  {isRemote
                    ? locale === 'zh'
                      ? '外链图片占位（已拦截加载）'
                      : 'External image placeholder (blocked)'
                    : locale === 'zh'
                      ? '本地图片占位'
                      : 'Local image placeholder'}
                </span>
              </span>
              {node.alt && <span className="text-foreground">{node.alt}</span>}
              {node.src && <span className="break-all font-mono text-[12px]">{node.src}</span>}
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
                <div className="border-b border-border bg-muted/70 px-3 py-1 font-mono text-[12px] text-muted-foreground">
                  {block.language}
                </div>
              )}
              <pre className="overflow-x-auto px-3.5 py-2.5 font-mono text-[13px] leading-6 text-foreground">
                <code>{block.text}</code>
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
      {redactedParsed.hasImages && (
        <div className="flex items-center gap-2 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-[13px] text-warning">
          <ImageIcon className="h-4 w-4 shrink-0" />
          <span>
            {locale === 'zh'
              ? '文档含图片引用，图片内文字未自动脱敏；本地相对路径与外链图片以占位图显示。'
              : 'This Markdown references images; image text is not redacted and local/external images show as placeholders.'}
          </span>
        </div>
      )}

      {redactedParsed.frontmatter && (
        <div className="rounded-lg border border-border bg-muted/35 px-4 py-3">
          <div className="mb-1.5 text-[13px] font-semibold tracking-wide text-muted-foreground uppercase">
            {locale === 'zh' ? '文档属性 (Frontmatter)' : 'Frontmatter'}
          </div>
          <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-6 text-foreground">
            {redactedParsed.frontmatter.raw}
          </pre>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card px-6 py-5 shadow-xs">
        {renderBlocks(redactedParsed.blocks, 'preview-md')}
      </div>
    </div>
  );
}
