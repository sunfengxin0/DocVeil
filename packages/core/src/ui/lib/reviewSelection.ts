export interface SelectionAnchor {
  left: number;
  top: number;
  bottom: number;
}

export type ReviewSelectionResult =
  | {
      kind: 'valid';
      text: string;
      start: number;
      end: number;
      anchor: SelectionAnchor;
    }
  | { kind: 'cross_segment' }
  | { kind: 'cross_syntax' }
  | null;

interface ResolvedPoint {
  offset: number;
  charEl: Element;
}

function getCharBounds(el: Element): { start: number; end: number } | null {
  const rawStart = el.getAttribute('data-char-start');
  const rawEnd = el.getAttribute('data-char-end');
  if (rawStart === null || rawEnd === null) return null;
  const start = Number(rawStart);
  const end = Number(rawEnd);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return { start, end };
}

function getTextOffsetInsideElement(el: Element, targetNode: Node, offsetInNode: number): number {
  const preRange = document.createRange();
  preRange.selectNodeContents(el);
  preRange.setEnd(targetNode, offsetInNode);
  return preRange.toString().length;
}

function resolveBoundary(
  container: HTMLElement,
  node: Node,
  offset: number,
  side: 'start' | 'end',
): ResolvedPoint | null {
  const baseEl = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  const directCharEl = baseEl?.closest?.('[data-char-start]') ?? null;

  if (directCharEl && container.contains(directCharEl)) {
    const bounds = getCharBounds(directCharEl);
    if (bounds) {
      if (node.nodeType === Node.TEXT_NODE) {
        const rel = getTextOffsetInsideElement(directCharEl, node, offset);
        return {
          offset: Math.min(bounds.end, Math.max(bounds.start, bounds.start + rel)),
          charEl: directCharEl,
        };
      }
      if (node === directCharEl) {
        if (offset <= 0) return { offset: bounds.start, charEl: directCharEl };
        if (offset >= directCharEl.childNodes.length) {
          return { offset: bounds.end, charEl: directCharEl };
        }
        const rel = getTextOffsetInsideElement(directCharEl, node, offset);
        return {
          offset: Math.min(bounds.end, Math.max(bounds.start, bounds.start + rel)),
          charEl: directCharEl,
        };
      }
    }
  }

  // Fallback for boundaries landing on wrapper elements or select-none placeholder badges:
  // locate the nearest [data-char-start] span in reading order relative to the collapsed point.
  const pointRange = document.createRange();
  try {
    pointRange.setStart(node, offset);
    pointRange.collapse(true);
  } catch {
    return null;
  }

  const allCharEls = Array.from(container.querySelectorAll('[data-char-start]'));
  if (allCharEls.length === 0) return null;

  if (side === 'start') {
    for (const el of allCharEls) {
      const bounds = getCharBounds(el);
      if (!bounds) continue;
      const elRange = document.createRange();
      elRange.selectNodeContents(el);
      // point <= el end
      if (pointRange.compareBoundaryPoints(Range.START_TO_END, elRange) <= 0) {
        return { offset: bounds.start, charEl: el };
      }
    }
    return null;
  }

  for (let i = allCharEls.length - 1; i >= 0; i -= 1) {
    const el = allCharEls[i];
    const bounds = getCharBounds(el);
    if (!bounds) continue;
    const elRange = document.createRange();
    elRange.selectNodeContents(el);
    // point >= el start
    if (pointRange.compareBoundaryPoints(Range.START_TO_START, elRange) >= 0) {
      return { offset: bounds.end, charEl: el };
    }
  }

  return null;
}

/**
 * Extracts exact [start, end) offsets in `sourceText` from a DOM Selection inside
 * a review container (plain-text ReviewPane, structured DocxReviewViewer, or Markdown/Text viewer).
 * Automatically ignores `select-none` placeholder badges and supports selecting across
 * existing RedactionPills + unredacted text.
 */
export function extractReviewSelection(
  container: HTMLElement,
  sourceText: string,
  options?: {
    requireSameSegment?: boolean;
    requireSameInlineGroup?: boolean;
    fallbackClientX?: number;
    fallbackClientY?: number;
  },
): ReviewSelectionResult {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
    return null;
  }

  const startPoint = resolveBoundary(container, range.startContainer, range.startOffset, 'start');
  const endPoint = resolveBoundary(container, range.endContainer, range.endOffset, 'end');
  if (!startPoint || !endPoint) return null;

  const rawStart = Math.min(startPoint.offset, endPoint.offset);
  const rawEnd = Math.max(startPoint.offset, endPoint.offset);
  if (rawEnd <= rawStart || rawStart < 0 || rawEnd > sourceText.length) {
    return null;
  }

  if (options?.requireSameSegment) {
    const startSeg = startPoint.charEl.closest('[data-segment-id]')?.getAttribute('data-segment-id');
    const endSeg = endPoint.charEl.closest('[data-segment-id]')?.getAttribute('data-segment-id');
    if (!startSeg || !endSeg || startSeg !== endSeg) {
      return { kind: 'cross_segment' };
    }
  }

  if (options?.requireSameInlineGroup) {
    const startGroup = startPoint.charEl
      .closest('[data-inline-group]')
      ?.getAttribute('data-inline-group');
    const endGroup = endPoint.charEl
      .closest('[data-inline-group]')
      ?.getAttribute('data-inline-group');
    if (startGroup && endGroup && startGroup !== endGroup) {
      return { kind: 'cross_syntax' };
    }
  }

  const rawSlice = sourceText.slice(rawStart, rawEnd);
  const trimmed = rawSlice.trim();
  if (!trimmed) return null;

  const leadWs = rawSlice.length - rawSlice.trimStart().length;
  const trimmedStart = rawStart + leadWs;
  const trimmedEnd = trimmedStart + trimmed.length;

  const rect = range.getBoundingClientRect();
  let anchor: SelectionAnchor | null = null;
  if (rect.width > 0 || rect.height > 0) {
    anchor = { left: rect.left, top: rect.top, bottom: rect.bottom };
  } else if (options?.fallbackClientX !== undefined && options?.fallbackClientY !== undefined) {
    anchor = {
      left: options.fallbackClientX,
      top: options.fallbackClientY - 16,
      bottom: options.fallbackClientY + 6,
    };
  }

  if (!anchor) return null;

  return {
    kind: 'valid',
    text: trimmed,
    start: trimmedStart,
    end: trimmedEnd,
    anchor,
  };
}
