export type SyncSide = 'left' | 'right';

export type ScrollSyncEvent =
  | { type: 'block'; from: SyncSide; blockIndex: number; highlight?: boolean }
  | { type: 'ratio'; from: SyncSide; ratio: number }
  | { type: 'text_range'; from: SyncSide; start: number; end: number };

type Listener = (event: ScrollSyncEvent) => void;

const listeners = new Set<Listener>();
let activeLockSide: SyncSide | null = null;
let lockTimer: ReturnType<typeof setTimeout> | null = null;

function acquireLock(from: SyncSide, durationMs = 200) {
  activeLockSide = from;
  if (lockTimer !== null) clearTimeout(lockTimer);
  lockTimer = setTimeout(() => {
    activeLockSide = null;
    lockTimer = null;
  }, durationMs);
}

/**
 * Returns true when `side` is currently being driven by a programmatic sync from the opposite pane
 * and should ignore its own scroll events to prevent feedback loops.
 */
export function isScrollSyncLockedFor(side: SyncSide): boolean {
  return activeLockSide !== null && activeLockSide !== side;
}

export function emitScrollSync(event: ScrollSyncEvent, lockDurationMs = 200) {
  acquireLock(event.from, lockDurationMs);
  for (const listener of listeners) {
    listener(event);
  }
}

export function subscribeScrollSync(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Scrolls `container` so that `targetEl` is aligned near the vertical center of `container`.
 */
export function scrollElementToCenter(
  container: HTMLElement,
  targetEl: Element,
  behavior: ScrollBehavior = 'auto',
) {
  const containerRect = container.getBoundingClientRect();
  const targetRect = targetEl.getBoundingClientRect();
  const relativeTop = targetRect.top - containerRect.top + container.scrollTop;
  const targetCenter = relativeTop + targetRect.height / 2;
  const desiredTop = Math.max(0, targetCenter - container.clientHeight / 2);
  const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
  const clampedTop = Math.min(desiredTop, maxScroll);

  if (Math.abs(container.scrollTop - clampedTop) < 2) return;
  container.scrollTo({ top: clampedTop, behavior });
}

/**
 * Finds the `[data-block-index]` element inside `elements` whose vertical bounds
 * cover (or are closest to) the vertical center line of `container`.
 */
export function findCenterBlockIndex(
  container: HTMLElement,
  elements: Iterable<Element>,
): number | null {
  const containerRect = container.getBoundingClientRect();
  const centerY = containerRect.top + containerRect.height / 2;

  let bestIndex: number | null = null;
  let bestDistance = Infinity;

  for (const el of elements) {
    const raw = el.getAttribute('data-block-index');
    if (raw === null) continue;
    const idx = Number(raw);
    if (Number.isNaN(idx)) continue;

    const rect = el.getBoundingClientRect();
    if (rect.height === 0 && rect.width === 0) continue;

    if (rect.top <= centerY && rect.bottom >= centerY) {
      return idx;
    }
    const elCenter = (rect.top + rect.bottom) / 2;
    const dist = Math.abs(elCenter - centerY);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestIndex = idx;
    }
  }

  return bestIndex;
}
