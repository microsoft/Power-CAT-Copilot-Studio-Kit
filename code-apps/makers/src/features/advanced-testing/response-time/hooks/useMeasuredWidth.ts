import { useCallback, useRef, useState } from "react";

/**
 * Width of an element, measured with a ResizeObserver. Charts get a fixed width from this instead of using their own
 * reflow, which can resize the container and loop (same approach as the Agent Change Tracker charts).
 * Changes under 8 px are ignored so a resize the chart causes can't trigger another one.
 */
export function useMeasuredWidth<T extends HTMLElement>() {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const frame = useRef(0);

  const ref = useCallback((element: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    cancelAnimationFrame(frame.current);
    if (!element) return;
    observer.current = new ResizeObserver((entries) => {
      const next = Math.floor(entries[0].contentRect.width);
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => setWidth((previous) => (Math.abs(previous - next) > 8 ? next : previous)));
    });
    observer.current.observe(element);
  }, []);

  return [ref, width] as const;
}
