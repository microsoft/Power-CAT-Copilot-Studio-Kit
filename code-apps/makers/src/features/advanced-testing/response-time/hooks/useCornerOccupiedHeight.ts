import { useEffect, useState, type RefObject } from "react";

export interface CornerRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Badges this close to the right edge, and no taller than this, count as bottom-right corner badges. */
const RIGHT_EDGE_PX = 48;
const MAX_BADGE_HEIGHT_PX = 120;
/** Only badges in this band above the bottom edge count, so an unrelated fixed panel higher up doesn't push ours up. */
const CORNER_BAND_PX = 320;

/**
 * Space (px from the bottom of the window) taken by other badges pinned to the bottom-right corner, such as the
 * Agent Review Tool's background review badges; 0 when the corner is free.
 */
export function cornerOccupiedHeight(rects: CornerRect[], viewportWidth: number, viewportHeight: number): number {
  let occupied = 0;
  for (const r of rects) {
    const height = r.bottom - r.top;
    if (height <= 0 || r.right <= r.left || height > MAX_BADGE_HEIGHT_PX) continue;
    if (r.right < viewportWidth - RIGHT_EDGE_PX || r.bottom > viewportHeight || r.bottom < viewportHeight - CORNER_BAND_PX) continue;
    occupied = Math.max(occupied, viewportHeight - r.top);
  }
  return Math.round(occupied);
}

function measure(own: HTMLElement | null): number {
  // Background badges in the app are Fluent providers pinned with position: fixed (Agent Review Tool's
  // ReviewBackgroundBadge). Read them from the page instead of changing their code.
  const rects = Array.from(document.querySelectorAll<HTMLElement>(".fui-FluentProvider"))
    .filter((el) => !(own && (own === el || own.contains(el))) && getComputedStyle(el).position === "fixed")
    .map((el) => el.getBoundingClientRect());
  return cornerOccupiedHeight(rects, window.innerWidth, window.innerHeight);
}

/**
 * Height of the other badges in the bottom-right corner, kept up to date while `enabled`, so this feature's badges
 * can sit above them instead of covering them. `ownRef` (this feature's badges) is left out of the measurement.
 */
export function useCornerOccupiedHeight(enabled: boolean, ownRef: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setHeight(measure(ownRef.current)));
    };
    update();
    // Other badges appear and disappear as their reviews start and end.
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [enabled, ownRef]);

  return enabled ? height : 0;
}
