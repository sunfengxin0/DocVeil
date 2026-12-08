import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { Locale } from '@/types';

interface DocxRestorePreviewProps {
  docId: string;
  buffer: ArrayBuffer | null;
  isUpdating: boolean;
  error: string | null;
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
 * High-fidelity Word (.docx) restore preview mounted inside an open Shadow DOM
 * (ADR-0002). Uses offscreen double-buffering before swapping so scroll position
 * stays anchored across debounced re-renders when toggling skips or inline edits.
 */
export function DocxRestorePreview({
  docId,
  buffer,
  isUpdating,
  error,
  locale,
  scrollContainerRef,
}: DocxRestorePreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const lastDocIdRef = useRef<string | null>(null);
  const [renderedDocId, setRenderedDocId] = useState<string | null>(null);
  const [renderState, setRenderState] = useState<'idle' | 'rendering' | 'ready' | 'error'>('idle');
  const [renderError, setRenderError] = useState('');

  // Clear stale Shadow DOM preview when switching to a different document
  useEffect(() => {
    if (lastDocIdRef.current !== null && lastDocIdRef.current !== docId) {
      const shadowRoot = hostRef.current?.shadowRoot;
      if (shadowRoot) shadowRoot.replaceChildren();
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
        scrollContainerRef.current.scrollLeft = 0;
      }
      setRenderedDocId(null);
    }
  }, [docId, scrollContainerRef]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !buffer) return;

    let cancelled = false;
    const isSameDoc = lastDocIdRef.current === docId;
    lastDocIdRef.current = docId;

    if (!isSameDoc) {
      setRenderState('rendering');
    }
    setRenderError('');

    const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' });

    const render = async () => {
      try {
        const nextStyleHost = document.createElement('div');
        const customStyle = document.createElement('style');
        customStyle.textContent = SHADOW_SCOPED_CSS;
        nextStyleHost.appendChild(customStyle);

        const nextBodyHost = document.createElement('div');
        nextBodyHost.className = 'docx-shadow-root';

        await renderAsync(buffer.slice(0), nextBodyHost, nextStyleHost, {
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
        setRenderedDocId(docId);
        setRenderState('ready');

        if (scrollEl) {
          scrollEl.scrollTop = prevScrollTop;
          scrollEl.scrollLeft = prevScrollLeft;
          requestAnimationFrame(() => {
            if (!cancelled && scrollContainerRef.current) {
              scrollContainerRef.current.scrollTop = prevScrollTop;
              scrollContainerRef.current.scrollLeft = prevScrollLeft;
            }
          });
        }
      } catch (err) {
        if (cancelled) return;
        console.error('[DocVeil] docx-preview restore render failed:', err);
        setRenderError(
          err instanceof Error
            ? err.message
            : locale === 'zh'
              ? 'Word 还原排版预览渲染失败'
              : 'Failed to render restored Word preview',
        );
        setRenderState('error');
      }
    };

    void render();

    return () => {
      cancelled = true;
    };
  }, [docId, buffer, locale, scrollContainerRef]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-destructive-border bg-destructive-subtle p-6 text-center text-sm text-destructive">
        <AlertCircle className="h-5 w-5" />
        <p className="text-[13px] opacity-90">{error}</p>
      </div>
    );
  }

  const isInitialDocRender = renderedDocId !== docId;

  return (
    <div className="relative min-h-full">
      {isInitialDocRender && (renderState === 'rendering' || isUpdating || !buffer) && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>
            {locale === 'zh' ? '正在渲染 Word 还原排版...' : 'Rendering restored Word preview...'}
          </span>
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
