'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode, PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';

type Metrics = { height: number; scrollHeight: number; scrollTop: number };
type Drag = { pointerId: number; initialX: number; initialY: number; initialScroll: number; orientation: string };

interface SportsScrollAreaProps {
  children: ReactNode;
  className?: string;
  label: string;
}

/**
 * Site-designed scrollbar for the Pi's touch UI.
 * The actual overflow container remains native for smooth touch/wheel/keyboard
 * scrolling, but its OS scrollbar is hidden and replaced with a draggable,
 * keyboard-accessible emerald thumb.
 */
export function SportsScrollArea({ children, className = '', label }: SportsScrollAreaProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const id = useId();
  const [metrics, setMetrics] = useState<Metrics>({ height: 0, scrollHeight: 0, scrollTop: 0 });

  const sync = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const next = {
      height: element.clientHeight,
      scrollHeight: element.scrollHeight,
      scrollTop: element.scrollTop,
    };
    setMetrics(previous => previous.height === next.height &&
      previous.scrollHeight === next.scrollHeight &&
      previous.scrollTop === next.scrollTop ? previous : next);
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const resize = new ResizeObserver(sync);
    resize.observe(element);
    if (contentRef.current) resize.observe(contentRef.current);
    element.addEventListener('scroll', sync, { passive: true });
    sync();
    return () => {
      resize.disconnect();
      element.removeEventListener('scroll', sync);
    };
  }, [sync]);

  const overflow = Math.max(0, metrics.scrollHeight - metrics.height);
  const scrollable = overflow > 2;
  const trackHeight = Math.max(0, metrics.height - 32);
  const thumbHeight = Math.min(trackHeight, Math.max(44, trackHeight * metrics.height / (metrics.scrollHeight || 1)));
  const maxThumbTop = Math.max(0, trackHeight - thumbHeight);
  const progress = overflow ? Math.min(1, Math.max(0, metrics.scrollTop / overflow)) : 0;

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const element = scrollRef.current;
    if (!element) return;
    event.preventDefault();
    const orientation = event.currentTarget.closest('main')?.getAttribute('data-display-orientation') || 'landscape';
    drag.current = {
      pointerId: event.pointerId,
      initialX: event.clientX,
      initialY: event.clientY,
      initialScroll: element.scrollTop,
      orientation,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    const element = scrollRef.current;
    if (!current || !element || current.pointerId !== event.pointerId || !maxThumbTop) return;
    // The rotated Pi Frame canvas swaps physical pointer axes; avoid
    // dragging in the wrong direction on a portrait-mounted touchscreen.
    const delta = current.orientation === 'portrait-left'
      ? event.clientX - current.initialX
      : current.orientation === 'portrait-right'
        ? current.initialX - event.clientX
        : event.clientY - current.initialY;
    element.scrollTop = current.initialScroll + delta / maxThumbTop * overflow;
  };

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const element = scrollRef.current;
    if (!element) return;
    const step = Math.max(64, metrics.height * 0.18);
    const movements: Record<string, number> = {
      ArrowDown: step,
      ArrowUp: -step,
      PageDown: metrics.height * 0.8,
      PageUp: -metrics.height * 0.8,
      Home: -element.scrollTop,
      End: overflow - element.scrollTop,
    };
    const amount = movements[event.key];
    if (amount === undefined) return;
    event.preventDefault();
    element.scrollTop += amount;
  };

  return (
    <div data-sports-scroll-area className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
      <div
        id={id}
        ref={scrollRef}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="scrollbar-hide h-full min-h-0 w-full overflow-y-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
      >
        <div ref={contentRef} className={className}>{children}</div>
      </div>
      {scrollable && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-4 right-2 w-[6px] rounded-full bg-white/10" />
          <button
            type="button"
            role="scrollbar"
            aria-label={\`Scroll \${label}\`}
            aria-controls={id}
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            data-sports-scroll-thumb
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
            title="Drag or use arrow keys to scroll"
            className="absolute right-[1px] z-10 flex w-5 touch-none cursor-grab items-stretch justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200 active:cursor-grabbing"
            style={{ top: 16 + progress * maxThumbTop, height: thumbHeight }}
          >
            <span className="h-full w-[6px] rounded-full bg-emerald-200/65 shadow-[0_0_12px_rgba(110,231,183,0.14)] transition-colors hover:bg-emerald-200" />
          </button>
        </>
      )}
    </div>
  );
}
