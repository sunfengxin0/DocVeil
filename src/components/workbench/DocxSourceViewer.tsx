import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { AlertCircle, Loader2 } from 'lucide-react';
import {
  emitScrollSync,
  findCenterBlockIndex,
  isScrollSyncLockedFor,
  scrollElementToCenter,
  subscribeScrollSync,
} from '@/lib/scrollSync';
import type { DocxBatchItem, DocxParsedDocument, DocxSectionType, Locale } from '@/types';

export interface DocxSelectionPayload {
  text: string;
  anchor: { left: number; top: number; bottom: number };
  blockIndex?: number;
  occurrenceInBlock?: number;
  contextBefore?: string;
  contextAfter?: string;
  sectionHint?: DocxSectionType;
}

interface DocxSourceViewerProps {
  item: DocxBatchItem;
  locale: Locale;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onTextSelected: (payload: DocxSelectionPayload | null) => void;
}

const SHADOW_SCOPED_CSS = `
:host {
  display: block;
  width: 100%;
}
.docx-shadow-root {
  width: 100%;
  box-sizing: border-box;
}
.docx-wrapper {
  background: transparent !important;
  padding: 12px 8px !important;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.docx-wrapper > section.docx {
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(226, 232, 240, 0.9) !important;
  margin-bottom: 0 !important;
  max-width: 100%;
  box-sizing: border-box;
}
.docveil-block-highlight {
  outline: 2px solid #4f46e5;
  outline-offset: 2px;
  background-color: rgba(79, 70, 229, 0.1) !important;
  border-radius: 4px;
  transition: background-color 200ms cubic-bezier(0.22, 1, 0.36, 1), outline-color 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
`;

function normalizeBlockText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function collectBodyElements(container: Element, out: HTMLElement[]) {
  for (let i = 0; i < container.children.length; i += 1) {
    const child = container.children[i] as HTMLElement;
    const tag = child.tagName.toLowerCase();
    if (tag === 'header' || tag === 'footer') continue;
    if (tag === 'p' || tag === 'table') {
      out.push(child);
    } else if (tag === 'div') {
      collectBodyElements(child, out);
    }
  }
}

function buildPrimaryParsedBlocks(
  parsed: DocxParsedDocument,
): Array<{ blockIndex: number; kind: 'p' | 'table'; text: string }> {
  const segMap = new Map(parsed.segments.map((s) => [s.id, s]));
  const seen = new Set<number>();
  const primary: Array<{ blockIndex: number; kind: 'p' | 'table'; text: string }> = [];

  for (const block of parsed.bodyBlocks) {
    if (seen.has(block.blockIndex)) continue;
    seen.add(block.blockIndex);
    if (block.type === 'paragraph') {
      const seg = segMap.get(block.segmentId);
      primary.push({
        blockIndex: block.blockIndex,
        kind: 'p',
        text: normalizeBlockText(seg?.text ?? ''),
      });
    } else {
      const parts: string[] = [];
      for (const row of block.rows) {
        for (const cell of row.cells) {
          for (const segId of cell.segmentIds) {
            const seg = segMap.get(segId);
            if (seg?.text) parts.push(seg.text);
          }
        }
      }
      primary.push({
        blockIndex: block.blockIndex,
        kind: 'table',
        text: normalizeBlockText(parts.join(' ')),
      });
    }
  }

  return primary;
}

function tagRenderedBodyBlocks(
  bodyHost: HTMLElement,
  parsed: DocxParsedDocument | null,
): HTMLElement[] {
  const sections = bodyHost.querySelectorAll('section.docx');
  const domEls: HTMLElement[] = [];

  sections.forEach((section) => {
    const contentContainer = section.querySelector(':scope > article') ?? section;
    collectBodyElements(contentContainer, domEls);
  });

  // Clear stale tags before re-tagging
  for (const el of domEls) {
    el.removeAttribute('data-block-index');
  }

  if (!parsed || parsed.bodyBlocks.length === 0) {
    domEls.forEach((el, idx) => {
      el.setAttribute('data-block-index', String(idx));
    });
    return domEls;
  }

  const primary = buildPrimaryParsedBlocks(parsed);
  if (domEls.length === primary.length) {
    domEls.forEach((el, idx) => {
      el.setAttribute('data-block-index', String(primary[idx].blockIndex));
    });
    return domEls;
  }

  // Align when docx-preview splits a paragraph across page breaks (breakPages: true)
  let pIdx = 0;
  for (const el of domEls) {
    const kind: 'p' | 'table' = el.tagName.toLowerCase() === 'table' ? 'table' : 'p';
    const domText = normalizeBlockText(el.textContent ?? '');

    if (kind === 'table') {
      while (pIdx < primary.length && primary[pIdx].kind !== 'table') {
        pIdx += 1;
      }
      if (pIdx < primary.length) {
        el.setAttribute('data-block-index', String(primary[pIdx].blockIndex));
        pIdx += 1;
      }
      continue;
    }

    if (
      pIdx > 0 &&
      primary[pIdx - 1].kind === 'p' &&
      domText.length > 0 &&
      primary[pIdx - 1].text.includes(domText) &&
      (pIdx >= primary.length ||
        primary[pIdx].kind !== 'p' ||
        !primary[pIdx].text.startsWith(domText.slice(0, Math.min(12, domText.length))))
    ) {
      el.setAttribute('data-block-index', String(primary[pIdx - 1].blockIndex));
      continue;
    }

    while (pIdx < primary.length && primary[pIdx].kind !== 'p') {
      pIdx += 1;
    }
    if (pIdx < primary.length) {
      el.setAttribute('data-block-index', String(primary[pIdx].blockIndex));
      pIdx += 1;
    }
  }

  return domEls;
}

function getShadowSelection(shadowRoot: ShadowRoot): Selection | null {
  const sr = shadowRoot as ShadowRoot & { getSelection?: () => Selection | null };
  if (typeof sr.getSelection === 'function') {
    const sel = sr.getSelection();
    if (sel && sel.toString().trim()) return sel;
  }
  return window.getSelection();
}

export function DocxSourceViewer({
  item,
  locale,
  scrollContainerRef,
  onTextSelected,
}: DocxSourceViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const shadowRootRef = useRef<ShadowRoot | null>(null);
  const bodyHostRef = useRef<HTMLDivElement | null>(null);
  const parsedRef = useRef<DocxParsedDocument | null>(item.parsed);
  parsedRef.current = item.parsed;
  const blockElsRef = useRef<HTMLElement[]>([]);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [renderState, setRenderState] = useState<'rendering' | 'ready' | 'error'>('rendering');
  const [renderError, setRenderError] = useState('');

  // Render .docx inside open Shadow DOM so Tailwind v4 Preflight and docx-preview styles never collide
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    setRenderState('rendering');
    setRenderError('');

    const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadowRootRef.current = shadowRoot;
    shadowRoot.innerHTML = '';

    const styleHost = document.createElement('div');
    const customStyle = document.createElement('style');
    customStyle.textContent = SHADOW_SCOPED_CSS;
    styleHost.appendChild(customStyle);

    const bodyHost = document.createElement('div');
    bodyHost.className = 'docx-shadow-root';
    bodyHostRef.current = bodyHost;

    shadowRoot.append(styleHost, bodyHost);

    const render = async () => {
      try {
        await renderAsync(item.buffer.slice(0), bodyHost, styleHost, {
          className: 'docx',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: true,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          renderComments: true,
        });
        if (cancelled) return;
        blockElsRef.current = tagRenderedBodyBlocks(bodyHost, parsedRef.current);
        setRenderState('ready');
      } catch (err) {
        if (cancelled) return;
        console.error('[DocVeil] docx-preview render failed:', err);
        setRenderError(
          err instanceof Error
            ? err.message
            : locale === 'zh'
              ? 'Word 预览渲染失败'
              : 'Failed to render Word preview',
        );
        setRenderState('error');
      }
    };

    void render();

    return () => {
      cancelled = true;
      bodyHostRef.current = null;
      blockElsRef.current = [];
      if (highlightTimerRef.current !== null) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, [item.id, item.buffer, locale]);

  // Re-align rendered block anchors once OOXML parsing completes
  useEffect(() => {
    if (renderState !== 'ready' || !bodyHostRef.current) return;
    blockElsRef.current = tagRenderedBodyBlocks(bodyHostRef.current, item.parsed);
  }, [renderState, item.parsed]);

  // Bidirectional centered scroll sync: listen to left scroll -> drive right pane
  useEffect(() => {
    const scrollEl = scrollContainerRef.current;
    if (!scrollEl) return;

    let rafId: number | null = null;

    const handleScroll = () => {
      if (isScrollSyncLockedFor('left')) return;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const els = blockElsRef.current;
        if (els.length === 0) return;
        const blockIndex = findCenterBlockIndex(scrollEl, els);
        if (blockIndex !== null) {
          emitScrollSync({ type: 'block', from: 'left', blockIndex });
        }
      });
    };

    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener('scroll', handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [scrollContainerRef, item.id]);

  // Listen to right-pane scroll/click events -> center & optionally highlight corresponding block on left
  useEffect(() => {
    return subscribeScrollSync((event) => {
      if (event.type !== 'block' || event.from !== 'right') return;
      const scrollEl = scrollContainerRef.current;
      const shadowRoot = shadowRootRef.current;
      if (!scrollEl || !shadowRoot) return;

      const target = shadowRoot.querySelector(
        `[data-block-index="${event.blockIndex}"]`,
      ) as HTMLElement | null;
      if (!target) return;

      scrollElementToCenter(scrollEl, target, event.highlight ? 'smooth' : 'auto');

      if (event.highlight) {
        shadowRoot
          .querySelectorAll('.docveil-block-highlight')
          .forEach((el) => el.classList.remove('docveil-block-highlight'));
        target.classList.add('docveil-block-highlight');
        if (highlightTimerRef.current !== null) {
          clearTimeout(highlightTimerRef.current);
        }
        highlightTimerRef.current = setTimeout(() => {
          target.classList.remove('docveil-block-highlight');
        }, 1200);
      }
    });
  }, [scrollContainerRef]);

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const shadowRoot = shadowRootRef.current;
    if (!shadowRoot) return;

    const sel = getShadowSelection(shadowRoot);
    const trimmed = sel?.toString().trim();
    if (!sel || !trimmed) {
      onTextSelected(null);
      return;
    }

    let anchor: { left: number; top: number; bottom: number } | null = null;
    let blockIndex: number | undefined;
    let occurrenceInBlock: number | undefined;
    let contextBefore: string | undefined;
    let contextAfter: string | undefined;
    let sectionHint: DocxSectionType | undefined;

    if (sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        anchor = { left: rect.left, top: rect.top, bottom: rect.bottom };
      }

      const startNode = range.startContainer;
      const el = startNode.nodeType === 1 ? (startNode as Element) : startNode.parentElement;
      const blockEl = el?.closest?.('[data-block-index]') ?? null;
      if (blockEl) {
        const parsedIdx = Number(blockEl.getAttribute('data-block-index'));
        if (!Number.isNaN(parsedIdx)) blockIndex = parsedIdx;
      }

      if (el?.closest?.('header')) {
        sectionHint = 'header';
      } else if (el?.closest?.('footer')) {
        sectionHint = 'footer';
      } else if (blockEl) {
        sectionHint = 'body';
      }

      const contextContainer = el?.closest?.('p, td, th, header, footer') ?? blockEl ?? bodyHostRef.current;
      if (contextContainer) {
        try {
          const prefixRange = document.createRange();
          prefixRange.selectNodeContents(contextContainer);
          prefixRange.setEnd(range.startContainer, range.startOffset);
          const prefixStr = prefixRange.toString();
          if (prefixStr) contextBefore = prefixStr.slice(-24);

          const suffixRange = document.createRange();
          suffixRange.selectNodeContents(contextContainer);
          suffixRange.setStart(range.endContainer, range.endOffset);
          const suffixStr = suffixRange.toString();
          if (suffixStr) contextAfter = suffixStr.slice(0, 24);
        } catch {
          // Ignore cross-boundary range errors
        }
      }

      const occContainer = blockEl ?? contextContainer;
      if (occContainer) {
        try {
          const occRange = document.createRange();
          occRange.selectNodeContents(occContainer);
          occRange.setEnd(range.startContainer, range.startOffset);
          const beforeInBlock = occRange.toString();
          let count = 0;
          let searchFrom = 0;
          while (true) {
            const found = beforeInBlock.indexOf(trimmed, searchFrom);
            if (found === -1) break;
            count += 1;
            searchFrom = found + trimmed.length;
          }
          occurrenceInBlock = count;
        } catch {
          // Ignore cross-boundary range errors
        }
      }
    }

    if (!anchor) {
      anchor = {
        left: e.clientX,
        top: e.clientY - 16,
        bottom: e.clientY + 6,
      };
    }

    onTextSelected({
      text: trimmed,
      anchor,
      blockIndex,
      occurrenceInBlock,
      contextBefore,
      contextAfter,
      sectionHint,
    });
  };

  if (item.status === 'error') {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-destructive-border bg-destructive-subtle p-6 text-center text-sm text-destructive">
        <AlertCircle className="h-5 w-5" />
        <p className="font-medium">{item.name}</p>
        <p className="text-[13px] opacity-90">
          {item.errorMessage ||
            (locale === 'zh' ? '文档解析失败，请检查文件是否损坏或已加密。' : 'Failed to parse .docx file.')}
        </p>
      </div>
    );
  }

  return (
    <div className="relative min-h-full" onMouseUp={handleMouseUp}>
      {renderState === 'rendering' && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>{locale === 'zh' ? '正在渲染 Word 原文排版...' : 'Rendering Word preview...'}</span>
        </div>
      )}

      {renderState === 'error' && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2.5 text-[13px] text-warning">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{renderError}</span>
        </div>
      )}

      <div ref={hostRef} className="w-full" />
    </div>
  );
}
