import { useEffect, useMemo, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { AlertCircle, Image as ImageIcon, Info, Loader2 } from 'lucide-react';
import { exportRedactedDocx } from '@/engine/documents/docxProcessor';
import type { DocxBatchItem, Locale } from '@/types';

interface DocxRedactedPreviewProps {
  item: DocxBatchItem;
  locale: Locale;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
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
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
`;

/**
 * On-demand read-only WYSIWYG preview of the in-memory redacted .docx (ADR-0003).
 * Mounted only when the user switches to the "Layout Preview" tab so frequent pill
 * toggles in the review tab stay zero-latency.
 */
export function DocxRedactedPreview({
  item,
  locale,
  scrollContainerRef,
}: DocxRedactedPreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const lastDocIdRef = useRef<string | null>(null);
  const [renderedDocId, setRenderedDocId] = useState<string | null>(null);
  const [renderState, setRenderState] = useState<'idle' | 'rendering' | 'ready' | 'error'>('idle');
  const [renderError, setRenderError] = useState('');

  // Fingerprint active spans so switching back/forth or switching docs regenerates accurately
  const spansSignature = useMemo(
    () =>
      item.spans
        .filter((s) => s.enabled)
        .map((s) => `${s.start}-${s.end}:${s.placeholder}`)
        .join('|'),
    [item.spans],
  );

  // Clear stale Shadow DOM when switching documents
  useEffect(() => {
    if (lastDocIdRef.current !== null && lastDocIdRef.current !== item.id) {
      const shadowRoot = hostRef.current?.shadowRoot;
      if (shadowRoot) shadowRoot.replaceChildren();
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
        scrollContainerRef.current.scrollLeft = 0;
      }
      setRenderedDocId(null);
    }
  }, [item.id, scrollContainerRef]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !item.parsed || item.status === 'error') return;

    let cancelled = false;
    const isSameDoc = lastDocIdRef.current === item.id;
    lastDocIdRef.current = item.id;

    if (!isSameDoc) {
      setRenderState('rendering');
    }
    setRenderError('');

    const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' });

    const render = async () => {
      try {
        const redactedBlob = await exportRedactedDocx(item.buffer, item.parsed!, item.spans);
        const redactedBuffer = await redactedBlob.arrayBuffer();
        if (cancelled) return;

        const nextStyleHost = document.createElement('div');
        const customStyle = document.createElement('style');
        customStyle.textContent = SHADOW_SCOPED_CSS;
        nextStyleHost.appendChild(customStyle);

        const nextBodyHost = document.createElement('div');
        nextBodyHost.className = 'docx-shadow-root';

        await renderAsync(redactedBuffer, nextBodyHost, nextStyleHost, {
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
          renderComments: false,
        });

        if (cancelled) return;

        const scrollEl = scrollContainerRef.current;
        const prevScrollTop = isSameDoc && scrollEl ? scrollEl.scrollTop : 0;
        const prevScrollLeft = isSameDoc && scrollEl ? scrollEl.scrollLeft : 0;

        shadowRoot.replaceChildren(nextStyleHost, nextBodyHost);
        setRenderedDocId(item.id);
        setRenderState('ready');

        if (scrollEl) {
          scrollEl.scrollTop = prevScrollTop;
          scrollEl.scrollLeft = prevScrollLeft;
        }
      } catch (err) {
        if (cancelled) return;
        console.error('[DocVeil] Redacted .docx layout preview failed:', err);
        setRenderError(
          err instanceof Error
            ? err.message
            : locale === 'zh'
              ? '脱敏成稿排版预览渲染失败'
              : 'Failed to render redacted Word layout preview',
        );
        setRenderState('error');
      }
    };

    void render();

    return () => {
      cancelled = true;
    };
  }, [item.id, item.buffer, item.parsed, item.status, spansSignature, locale, scrollContainerRef]);

  if (item.status === 'parsing') {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>{locale === 'zh' ? '正在解析 Word 文档...' : 'Parsing Word document...'}</span>
      </div>
    );
  }

  if (item.status === 'error' || !item.parsed) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive-border bg-destructive-subtle p-4 text-sm text-destructive">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>
          {item.errorMessage || (locale === 'zh' ? '文档解析失败' : 'Failed to parse document')}
        </span>
      </div>
    );
  }

  const isInitialDocRender = renderedDocId !== item.id;

  return (
    <div className="relative min-h-full space-y-3">
      {item.parsed.hasImages && (
        <div className="mx-auto flex max-w-4xl items-center gap-2 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-[13px] text-warning">
          <ImageIcon className="h-4 w-4 shrink-0" />
          <span>
            {locale === 'zh'
              ? '文档含图片，图片内文字未自动脱敏，请在导出前核对下方排版中的图片内容。'
              : 'This document contains images; text inside images is not automatically redacted.'}
          </span>
        </div>
      )}

      {item.parsed.commentSegmentIds.length > 0 && (
        <div className="mx-auto flex max-w-4xl items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-[13px] text-foreground">
          <Info className="h-4 w-4 shrink-0 text-primary" />
          <span>
            {locale === 'zh'
              ? '排版预览不展示 Word 批注气泡，导出的脱敏文档会完整保留并脱敏批注内容。'
              : 'Word comment bubbles are hidden in layout preview, but exported .docx files redact comments completely.'}
          </span>
        </div>
      )}

      {isInitialDocRender && renderState === 'rendering' && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>
            {locale === 'zh'
              ? '正在生成脱敏成稿排版预览...'
              : 'Generating redacted Word layout preview...'}
          </span>
        </div>
      )}

      {renderState === 'error' && (
        <div className="mx-auto flex max-w-4xl items-start gap-2 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2.5 text-[13px] text-warning">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{renderError}</span>
        </div>
      )}

      <div ref={hostRef} className="w-full" />
    </div>
  );
}
