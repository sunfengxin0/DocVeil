import MarkdownIt from 'markdown-it';
import { buildRedactedText } from '../merger';
import {
  scanRestoreTokens,
  type EffectiveRestoreEntry,
  type RestoreMatch,
} from '../restore';
import type {
  DocumentFileKind,
  MappingEntry,
  MarkdownBlockNode,
  MarkdownImageKind,
  MarkdownInlineNode,
  MarkdownListItemNode,
  MarkdownTableCellNode,
  ParsedTextDocument,
  ParsedTextLineSegment,
  RedactionSpan,
  RulePack,
  TextFileEncoding,
  TextLineEnding,
} from '../../types';

const mdParser = new MarkdownIt({
  html: false,
  linkify: false,
  typographer: false,
  breaks: false,
});

type Token = ReturnType<typeof mdParser.parse>[number];

export function getDocumentFileKind(fileName: string): DocumentFileKind | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'docx') return 'docx';
  if (ext === 'md' || ext === 'markdown') return 'md';
  if (ext === 'txt') return 'txt';
  return null;
}

export function resolveItemKind(item: { name: string; kind?: DocumentFileKind }): DocumentFileKind {
  if (item.kind) return item.kind;
  return getDocumentFileKind(item.name) ?? 'docx';
}

export function isDocumentBatchItemReady(item: {
  name: string;
  kind?: DocumentFileKind;
  status: string;
  parsed: unknown;
  textParsed?: unknown;
}): boolean {
  if (item.status === 'error') return false;
  const kind = resolveItemKind(item);
  if (kind === 'docx') return item.parsed !== null;
  return item.textParsed !== null && item.textParsed !== undefined;
}

export function getBatchItemSourceText(item: {
  name: string;
  kind?: DocumentFileKind;
  parsed: { extractedText: string } | null;
  textParsed?: { rawText: string } | null;
}): string {
  const kind = resolveItemKind(item);
  if (kind === 'docx') return item.parsed?.extractedText ?? '';
  return item.textParsed?.rawText ?? '';
}

/**
 * Decodes text/markdown bytes supporting UTF-8 BOM, strict UTF-8, and GBK/GB18030 fallback.
 */
export function decodeTextBytes(buffer: ArrayBuffer): {
  text: string;
  encoding: TextFileEncoding;
  lineEnding: TextLineEnding;
} {
  const bytes = new Uint8Array(buffer);
  let text: string;
  let encoding: TextFileEncoding;

  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    text = new TextDecoder('utf-8').decode(bytes.subarray(3));
    encoding = 'utf-8-bom';
  } else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      encoding = 'utf-8';
    } catch {
      text = new TextDecoder('gb18030').decode(bytes);
      encoding = 'gbk';
    }
  }

  const lineEnding: TextLineEnding = text.includes('\r\n') ? '\r\n' : '\n';
  return { text, encoding, lineEnding };
}

function splitLinesWithOffsets(rawText: string, baseOffset = 0): ParsedTextLineSegment[] {
  const lines: ParsedTextLineSegment[] = [];
  let cursor = 0;
  let lineIdx = 0;

  while (cursor <= rawText.length) {
    const lfIdx = rawText.indexOf('\n', cursor);
    if (lfIdx === -1) {
      const text = rawText.slice(cursor);
      lines.push({
        segmentId: `txt-line-${lineIdx}`,
        text,
        start: baseOffset + cursor,
        end: baseOffset + rawText.length,
      });
      break;
    }
    const lineEnd = lfIdx > cursor && rawText[lfIdx - 1] === '\r' ? lfIdx - 1 : lfIdx;
    lines.push({
      segmentId: `txt-line-${lineIdx}`,
      text: rawText.slice(cursor, lineEnd),
      start: baseOffset + cursor,
      end: baseOffset + lineEnd,
    });
    cursor = lfIdx + 1;
    lineIdx += 1;
    if (cursor === rawText.length) {
      lines.push({
        segmentId: `txt-line-${lineIdx}`,
        text: '',
        start: baseOffset + cursor,
        end: baseOffset + cursor,
      });
      break;
    }
  }

  return lines;
}

function extractYamlFrontmatter(rawText: string): ParsedTextDocument['frontmatter'] {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(rawText);
  if (!match) return null;
  const fullMatch = match[0];
  const content = match[1];
  const firstNewline = rawText.indexOf('\n');
  const contentStart = firstNewline + 1;
  const contentEnd = contentStart + content.length;
  return {
    start: 0,
    end: fullMatch.length,
    contentStart,
    contentEnd,
    raw: content,
  };
}

function classifyImageKind(src: string): MarkdownImageKind {
  const trimmed = src.trim();
  if (/^data:image\//i.test(trimmed)) return 'data';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('//')) return 'remote';
  return 'local';
}

interface LineIndex {
  starts: number[];
  ends: number[];
}

function buildLineIndex(text: string, baseOffset: number): LineIndex {
  const starts: number[] = [];
  const ends: number[] = [];
  let cursor = 0;

  while (cursor <= text.length) {
    starts.push(baseOffset + cursor);
    const lfIdx = text.indexOf('\n', cursor);
    if (lfIdx === -1) {
      ends.push(baseOffset + text.length);
      break;
    }
    const lineEnd = lfIdx > cursor && text[lfIdx - 1] === '\r' ? lfIdx - 1 : lfIdx;
    ends.push(baseOffset + lineEnd);
    cursor = lfIdx + 1;
    if (cursor === text.length) {
      starts.push(baseOffset + cursor);
      ends.push(baseOffset + cursor);
      break;
    }
  }

  return { starts, ends };
}

function getLineRangeBounds(
  lineIndex: LineIndex,
  map: [number, number] | null | undefined,
  fallbackStart: number,
  fallbackEnd: number,
): { start: number; end: number } {
  if (!map) return { start: fallbackStart, end: fallbackEnd };
  const [startLine, endLine] = map;
  const start = lineIndex.starts[startLine] ?? fallbackStart;
  const lastLine = Math.max(startLine, endLine - 1);
  const end = lineIndex.ends[lastLine] ?? fallbackEnd;
  return { start, end: Math.max(start, end) };
}

/**
 * Matches a rendered text string against raw Markdown source starting at `cursor`
 * within `[cursor, limitEnd]`, tolerating Markdown backslash escapes (e.g. `\*`, `\[`).
 */
function findTextInMarkdownSource(
  rawText: string,
  needle: string,
  cursor: number,
  limitEnd: number,
): { start: number; end: number } | null {
  if (!needle) return { start: cursor, end: cursor };

  const directIdx = rawText.indexOf(needle, cursor);
  if (directIdx !== -1 && directIdx + needle.length <= limitEnd) {
    return { start: directIdx, end: directIdx + needle.length };
  }

  // Fallback: match character-by-character allowing backslash escapes in raw source
  const firstChar = needle[0];
  for (let start = cursor; start < limitEnd; start += 1) {
    let rawPos = start;
    if (rawText[rawPos] === '\\' && rawPos + 1 < limitEnd && rawText[rawPos + 1] === firstChar) {
      rawPos += 1;
    } else if (rawText[rawPos] !== firstChar) {
      continue;
    }

    let nIdx = 0;
    let scan = start;
    while (nIdx < needle.length && scan < limitEnd) {
      if (
        rawText[scan] === '\\' &&
        scan + 1 < limitEnd &&
        rawText[scan + 1] === needle[nIdx]
      ) {
        scan += 2;
        nIdx += 1;
      } else if (rawText[scan] === needle[nIdx]) {
        scan += 1;
        nIdx += 1;
      } else {
        break;
      }
    }
    if (nIdx === needle.length) {
      return { start, end: scan };
    }
  }

  return null;
}

interface ParseContext {
  rawText: string;
  lineIndex: LineIndex;
  segmentCounter: number;
  inlineGroupCounter: number;
  hasImages: boolean;
}

function nextSegmentId(ctx: ParseContext, prefix: string): string {
  ctx.segmentCounter += 1;
  return `${prefix}-${ctx.segmentCounter}`;
}

function nextInlineGroupId(ctx: ParseContext): string {
  ctx.inlineGroupCounter += 1;
  return `ig-${ctx.inlineGroupCounter}`;
}

function parseInlineTokens(
  tokens: Token[],
  ctx: ParseContext,
  bounds: { start: number; end: number },
): MarkdownInlineNode[] {
  let cursor = bounds.start;
  const limitEnd = bounds.end;

  const parseSlice = (startIdx: number, stopType?: string): { nodes: MarkdownInlineNode[]; nextIdx: number } => {
    const nodes: MarkdownInlineNode[] = [];
    let i = startIdx;

    while (i < tokens.length) {
      const tok = tokens[i];
      if (stopType && tok.type === stopType) {
        return { nodes, nextIdx: i + 1 };
      }

      if (tok.type === 'text' || tok.type === 'html_inline') {
        const content = tok.content;
        if (content.length > 0) {
          const found = findTextInMarkdownSource(ctx.rawText, content, cursor, limitEnd);
          const start = found ? found.start : cursor;
          const end = found ? found.end : Math.min(limitEnd, cursor + content.length);
          cursor = Math.max(cursor, end);
          nodes.push({
            type: 'text',
            text: found ? ctx.rawText.slice(start, end) : content,
            start,
            end,
            inlineGroupId: nextInlineGroupId(ctx),
          });
        }
        i += 1;
        continue;
      }

      if (tok.type === 'code_inline') {
        const content = tok.content;
        const backtickIdx = ctx.rawText.indexOf('`', cursor);
        let searchFrom = cursor;
        if (backtickIdx !== -1 && backtickIdx < limitEnd) {
          let tickEnd = backtickIdx;
          while (tickEnd < limitEnd && ctx.rawText[tickEnd] === '`') tickEnd += 1;
          searchFrom = tickEnd;
        }
        const found = findTextInMarkdownSource(ctx.rawText, content, searchFrom, limitEnd);
        const start = found ? found.start : searchFrom;
        const end = found ? found.end : Math.min(limitEnd, searchFrom + content.length);
        let afterTicks = end;
        while (afterTicks < limitEnd && ctx.rawText[afterTicks] === ' ') afterTicks += 1;
        while (afterTicks < limitEnd && ctx.rawText[afterTicks] === '`') afterTicks += 1;
        cursor = Math.max(cursor, afterTicks);

        nodes.push({
          type: 'code_inline',
          text: found ? ctx.rawText.slice(start, end) : content,
          start,
          end,
          inlineGroupId: nextInlineGroupId(ctx),
        });
        i += 1;
        continue;
      }

      if (tok.type === 'strong_open' || tok.type === 'em_open' || tok.type === 's_open') {
        const markup = tok.markup;
        if (markup) {
          const mIdx = ctx.rawText.indexOf(markup, cursor);
          if (mIdx !== -1 && mIdx < limitEnd) {
            cursor = mIdx + markup.length;
          }
        }
        const closeType =
          tok.type === 'strong_open'
            ? 'strong_close'
            : tok.type === 'em_open'
              ? 'em_close'
              : 's_close';
        const inner = parseSlice(i + 1, closeType);
        if (markup) {
          const closeIdx = ctx.rawText.indexOf(markup, cursor);
          if (closeIdx !== -1 && closeIdx < limitEnd) {
            cursor = closeIdx + markup.length;
          }
        }
        const nodeType =
          tok.type === 'strong_open' ? 'strong' : tok.type === 'em_open' ? 'em' : 'strike';
        nodes.push({ type: nodeType, children: inner.nodes });
        i = inner.nextIdx;
        continue;
      }

      if (tok.type === 'link_open') {
        const href = String(tok.attrGet('href') ?? '');
        const openBracket = ctx.rawText.indexOf('[', cursor);
        if (openBracket !== -1 && openBracket < limitEnd) {
          cursor = openBracket + 1;
        }
        const inner = parseSlice(i + 1, 'link_close');
        let hrefStart = cursor;
        let hrefEnd = cursor;
        const closeBracket = ctx.rawText.indexOf(']', cursor);
        if (closeBracket !== -1 && closeBracket < limitEnd) {
          cursor = closeBracket + 1;
        }
        const openParen = ctx.rawText.indexOf('(', cursor);
        if (openParen !== -1 && openParen < limitEnd && href) {
          const hrefMatch = findTextInMarkdownSource(ctx.rawText, href, openParen + 1, limitEnd);
          if (hrefMatch) {
            hrefStart = hrefMatch.start;
            hrefEnd = hrefMatch.end;
            const closeParen = ctx.rawText.indexOf(')', hrefEnd);
            cursor = closeParen !== -1 && closeParen < limitEnd ? closeParen + 1 : hrefEnd;
          }
        }
        nodes.push({
          type: 'link',
          href,
          hrefStart,
          hrefEnd,
          children: inner.nodes,
        });
        i = inner.nextIdx;
        continue;
      }

      if (tok.type === 'image') {
        ctx.hasImages = true;
        const src = String(tok.attrGet('src') ?? '');
        const alt = tok.content || (tok.children?.map((c) => c.content).join('') ?? '');
        const bangIdx = ctx.rawText.indexOf('![', cursor);
        let altStart = cursor;
        let altEnd = cursor;
        let srcStart = cursor;
        let srcEnd = cursor;

        if (bangIdx !== -1 && bangIdx < limitEnd) {
          const altSearchStart = bangIdx + 2;
          const closeBracket = ctx.rawText.indexOf(']', altSearchStart);
          if (closeBracket !== -1 && closeBracket <= limitEnd) {
            altStart = altSearchStart;
            altEnd = closeBracket;
            const openParen = ctx.rawText.indexOf('(', closeBracket + 1);
            if (openParen !== -1 && openParen < limitEnd) {
              const srcMatch = src
                ? findTextInMarkdownSource(ctx.rawText, src, openParen + 1, limitEnd)
                : null;
              if (srcMatch) {
                srcStart = srcMatch.start;
                srcEnd = srcMatch.end;
              }
              const closeParen = ctx.rawText.indexOf(')', Math.max(openParen + 1, srcEnd));
              cursor = closeParen !== -1 && closeParen < limitEnd ? closeParen + 1 : Math.max(cursor, srcEnd);
            } else {
              cursor = closeBracket + 1;
            }
          }
        }

        nodes.push({
          type: 'image',
          alt: altEnd > altStart ? ctx.rawText.slice(altStart, altEnd) : alt,
          altStart,
          altEnd,
          src: srcEnd > srcStart ? ctx.rawText.slice(srcStart, srcEnd) : src,
          srcStart,
          srcEnd,
          imageKind: classifyImageKind(src),
        });
        i += 1;
        continue;
      }

      if (tok.type === 'softbreak' || tok.type === 'hardbreak') {
        const nlIdx = ctx.rawText.indexOf('\n', cursor);
        if (nlIdx !== -1 && nlIdx < limitEnd) {
          cursor = nlIdx + 1;
        }
        nodes.push({ type: tok.type });
        i += 1;
        continue;
      }

      i += 1;
    }

    return { nodes, nextIdx: i };
  };

  return parseSlice(0).nodes;
}

function parseTableAlign(token: Token): 'left' | 'center' | 'right' | undefined {
  const style = String(token.attrGet('style') ?? '');
  if (style.includes('center')) return 'center';
  if (style.includes('right')) return 'right';
  if (style.includes('left')) return 'left';
  return undefined;
}

function parseBlockTokens(
  tokens: Token[],
  ctx: ParseContext,
  startIdx: number,
  stopType?: string,
): { blocks: MarkdownBlockNode[]; nextIdx: number } {
  const blocks: MarkdownBlockNode[] = [];
  let i = startIdx;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (stopType && tok.type === stopType) {
      return { blocks, nextIdx: i + 1 };
    }

    if (tok.type === 'heading_open') {
      const level = Math.min(6, Math.max(1, Number(tok.tag.slice(1)) || 1)) as
        | 1
        | 2
        | 3
        | 4
        | 5
        | 6;
      const bounds = getLineRangeBounds(ctx.lineIndex, tok.map, 0, ctx.rawText.length);
      const inlineTok = tokens[i + 1];
      const children =
        inlineTok?.type === 'inline' && inlineTok.children
          ? parseInlineTokens(inlineTok.children, ctx, bounds)
          : [];
      blocks.push({
        type: 'heading',
        level,
        segmentId: nextSegmentId(ctx, 'md-h'),
        children,
      });
      i += 3; // heading_open, inline, heading_close
      continue;
    }

    if (tok.type === 'paragraph_open') {
      const bounds = getLineRangeBounds(ctx.lineIndex, tok.map, 0, ctx.rawText.length);
      const inlineTok = tokens[i + 1];
      const children =
        inlineTok?.type === 'inline' && inlineTok.children
          ? parseInlineTokens(inlineTok.children, ctx, bounds)
          : [];
      blocks.push({
        type: 'paragraph',
        segmentId: nextSegmentId(ctx, 'md-p'),
        children,
      });
      i += 3; // paragraph_open, inline, paragraph_close
      continue;
    }

    if (tok.type === 'fence' || tok.type === 'code_block') {
      const language = tok.type === 'fence' ? tok.info.trim().split(/\s+/)[0] ?? '' : '';
      let codeStart = 0;
      let codeEnd = 0;

      if (tok.map) {
        const [startLine, endLine] = tok.map;
        if (tok.type === 'fence') {
          const contentFirstLine = startLine + 1;
          // Check if the last line in map is a closing fence
          let contentLastLine = endLine - 1;
          if (contentLastLine >= contentFirstLine) {
            const lastLineText = ctx.rawText.slice(
              ctx.lineIndex.starts[contentLastLine] ?? 0,
              ctx.lineIndex.ends[contentLastLine] ?? 0,
            );
            if (/^\s*(`{3,}|~{3,})\s*$/.test(lastLineText)) {
              contentLastLine -= 1;
            }
          }
          if (contentLastLine >= contentFirstLine) {
            codeStart = ctx.lineIndex.starts[contentFirstLine] ?? 0;
            codeEnd = ctx.lineIndex.ends[contentLastLine] ?? codeStart;
          } else {
            codeStart = ctx.lineIndex.ends[startLine] ?? 0;
            codeEnd = codeStart;
          }
        } else {
          codeStart = ctx.lineIndex.starts[startLine] ?? 0;
          codeEnd = ctx.lineIndex.ends[Math.max(startLine, endLine - 1)] ?? codeStart;
        }
      }

      blocks.push({
        type: 'code_block',
        segmentId: nextSegmentId(ctx, 'md-code'),
        language,
        text: codeEnd >= codeStart ? ctx.rawText.slice(codeStart, codeEnd) : tok.content,
        start: codeStart,
        end: codeEnd,
        inlineGroupId: nextInlineGroupId(ctx),
      });
      i += 1;
      continue;
    }

    if (tok.type === 'html_block') {
      const bounds = getLineRangeBounds(ctx.lineIndex, tok.map, 0, ctx.rawText.length);
      blocks.push({
        type: 'paragraph',
        segmentId: nextSegmentId(ctx, 'md-html'),
        children: [
          {
            type: 'text',
            text: ctx.rawText.slice(bounds.start, bounds.end),
            start: bounds.start,
            end: bounds.end,
            inlineGroupId: nextInlineGroupId(ctx),
          },
        ],
      });
      i += 1;
      continue;
    }

    if (tok.type === 'blockquote_open') {
      const inner = parseBlockTokens(tokens, ctx, i + 1, 'blockquote_close');
      blocks.push({ type: 'blockquote', blocks: inner.blocks });
      i = inner.nextIdx;
      continue;
    }

    if (tok.type === 'bullet_list_open' || tok.type === 'ordered_list_open') {
      const ordered = tok.type === 'ordered_list_open';
      const startAttr = tok.attrGet('start');
      const startNumber = startAttr ? Number(startAttr) || 1 : 1;
      const closeType = ordered ? 'ordered_list_close' : 'bullet_list_close';
      const items: MarkdownListItemNode[] = [];
      i += 1;

      while (i < tokens.length && tokens[i].type !== closeType) {
        if (tokens[i].type === 'list_item_open') {
          const itemInner = parseBlockTokens(tokens, ctx, i + 1, 'list_item_close');
          let checked: boolean | undefined;

          // Detect GFM task list checkbox at start of first paragraph: `[ ] ` or `[x] `
          const firstBlock = itemInner.blocks[0];
          if (firstBlock && firstBlock.type === 'paragraph' && firstBlock.children[0]?.type === 'text') {
            const firstText = firstBlock.children[0];
            const taskMatch = /^\[([ xX])\]\s+/.exec(firstText.text);
            if (taskMatch) {
              checked = taskMatch[1].toLowerCase() === 'x';
              const prefixLen = taskMatch[0].length;
              firstText.text = firstText.text.slice(prefixLen);
              firstText.start += prefixLen;
            }
          }

          items.push({ checked, blocks: itemInner.blocks });
          i = itemInner.nextIdx;
        } else {
          i += 1;
        }
      }

      blocks.push({
        type: 'list',
        ordered,
        startNumber: ordered ? startNumber : undefined,
        items,
      });
      i += 1; // skip closeType
      continue;
    }

    if (tok.type === 'table_open') {
      const headers: MarkdownTableCellNode[] = [];
      const rows: MarkdownTableCellNode[][] = [];
      let inHead = false;
      let currentRow: MarkdownTableCellNode[] = [];
      let rowBounds = { start: 0, end: ctx.rawText.length };
      let cellSearchCursor = 0;

      i += 1;
      while (i < tokens.length && tokens[i].type !== 'table_close') {
        const t = tokens[i];
        if (t.type === 'thead_open') {
          inHead = true;
          i += 1;
        } else if (t.type === 'thead_close') {
          inHead = false;
          i += 1;
        } else if (t.type === 'tr_open') {
          currentRow = [];
          rowBounds = getLineRangeBounds(ctx.lineIndex, t.map, 0, ctx.rawText.length);
          cellSearchCursor = rowBounds.start;
          i += 1;
        } else if (t.type === 'tr_close') {
          if (inHead) {
            headers.push(...currentRow);
          } else {
            rows.push(currentRow);
          }
          i += 1;
        } else if (t.type === 'th_open' || t.type === 'td_open') {
          const align = parseTableAlign(t);
          const inlineTok = tokens[i + 1];
          // Narrow cell bounds to between pipes on the row line
          let cellStart = cellSearchCursor;
          if (ctx.rawText[cellStart] === '|') cellStart += 1;
          let cellEnd = rowBounds.end;
          const nextPipe = ctx.rawText.indexOf('|', cellStart);
          if (nextPipe !== -1 && nextPipe <= rowBounds.end) {
            cellEnd = nextPipe;
            cellSearchCursor = nextPipe + 1;
          } else {
            cellSearchCursor = rowBounds.end;
          }
          const children =
            inlineTok?.type === 'inline' && inlineTok.children
              ? parseInlineTokens(inlineTok.children, ctx, { start: cellStart, end: cellEnd })
              : [];
          currentRow.push({
            segmentId: nextSegmentId(ctx, 'md-cell'),
            align,
            isHeader: t.type === 'th_open',
            children,
          });
          i += 3; // th_open/td_open, inline, th_close/td_close
        } else {
          i += 1;
        }
      }

      blocks.push({ type: 'table', headers, rows });
      i += 1; // skip table_close
      continue;
    }

    if (tok.type === 'hr') {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    i += 1;
  }

  return { blocks, nextIdx: i };
}

/**
 * Parses a `.md` or `.txt` ArrayBuffer into a structured `ParsedTextDocument`
 * with exact source character offsets in `rawText`, preserving encoding & line endings.
 */
export function parseTextDocument(buffer: ArrayBuffer, kind: 'md' | 'txt'): ParsedTextDocument {
  const { text: rawText, encoding, lineEnding } = decodeTextBytes(buffer);
  return parseTextString(rawText, kind, encoding, lineEnding);
}

/**
 * Parses an already-decoded string (e.g. for redacted/restored preview) into `ParsedTextDocument`.
 */
export function parseTextString(
  rawText: string,
  kind: 'md' | 'txt',
  encoding: TextFileEncoding = 'utf-8',
  lineEnding: TextLineEnding = rawText.includes('\r\n') ? '\r\n' : '\n',
): ParsedTextDocument {
  const lines = splitLinesWithOffsets(rawText, 0);

  if (kind === 'txt') {
    return {
      kind: 'txt',
      rawText,
      encoding,
      lineEnding,
      hasImages: false,
      frontmatter: null,
      blocks: [],
      lines,
    };
  }

  const frontmatter = extractYamlFrontmatter(rawText);
  const bodyOffset = frontmatter ? frontmatter.end : 0;
  const bodyText = rawText.slice(bodyOffset);
  const lineIndex = buildLineIndex(bodyText, bodyOffset);

  const tokens = mdParser.parse(bodyText, {});
  const ctx: ParseContext = {
    rawText,
    lineIndex,
    segmentCounter: 0,
    inlineGroupCounter: 0,
    hasImages: false,
  };

  const { blocks } = parseBlockTokens(tokens, ctx, 0);

  return {
    kind: 'md',
    rawText,
    encoding,
    lineEnding,
    hasImages: ctx.hasImages,
    frontmatter,
    blocks,
    lines,
  };
}

function encodeOutputTextBlob(
  text: string,
  kind: 'md' | 'txt',
  encoding: TextFileEncoding,
): Blob {
  const withBom = encoding === 'utf-8-bom' ? `\uFEFF${text}` : text;
  const mime = kind === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
  return new Blob([withBom], { type: mime });
}

/**
 * Losslessly writes back active redaction spans onto the original `.md` or `.txt` source text
 * using exact character offsets, preserving original Markdown syntax, line endings, and UTF-8 BOM.
 */
export function exportRedactedTextDocument(
  parsed: ParsedTextDocument,
  spans: RedactionSpan[],
): Blob {
  const redacted = buildRedactedText(parsed.rawText, spans);
  return encodeOutputTextBlob(redacted, parsed.kind, parsed.encoding);
}

export interface TextRestoreOptions {
  entries: Array<EffectiveRestoreEntry | MappingEntry>;
  disabledPlaceholders: ReadonlySet<string>;
  fullwidthCompat: boolean;
  rulePack?: RulePack | null;
}

export interface RestoredSpanHighlight {
  start: number;
  end: number;
  original: string;
  category: RestoreMatch['category'];
}

export function buildRestoredTextWithHighlights(
  rawText: string,
  options: TextRestoreOptions,
): {
  restoredText: string;
  highlights: RestoredSpanHighlight[];
} {
  const matches = scanRestoreTokens(rawText, options.entries, {
    fullwidthCompat: options.fullwidthCompat,
    rulePack: options.rulePack,
  });
  let out = '';
  let cursor = 0;
  const highlights: RestoredSpanHighlight[] = [];

  for (const m of matches) {
    if (m.start < cursor) continue;
    if (m.start > cursor) {
      out += rawText.slice(cursor, m.start);
    }
    const shouldRestore =
      m.matched && m.original !== null && !options.disabledPlaceholders.has(m.canonicalPlaceholder);
    if (shouldRestore) {
      const hStart = out.length;
      out += m.original!;
      highlights.push({
        start: hStart,
        end: out.length,
        original: m.original!,
        category: m.category,
      });
    } else {
      out += m.rawToken;
    }
    cursor = m.end;
  }

  if (cursor < rawText.length) {
    out += rawText.slice(cursor);
  }

  return { restoredText: out, highlights };
}

/**
 * Restores placeholders in `.md` or `.txt` directly on the original source text,
 * preserving Markdown syntax, line endings, and UTF-8 BOM.
 */
export function exportRestoredTextDocument(
  parsed: ParsedTextDocument,
  options: TextRestoreOptions,
): Blob {
  const { restoredText } = buildRestoredTextWithHighlights(parsed.rawText, options);
  return encodeOutputTextBlob(restoredText, parsed.kind, parsed.encoding);
}
