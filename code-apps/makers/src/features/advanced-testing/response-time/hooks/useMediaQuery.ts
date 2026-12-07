import { useCallback, useSyncExternalStore } from "react";

export const NARROW_QUERY = "(max-width: 640px)";
/** makeStyles key for phones (same breakpoint as NARROW_QUERY): stacked layouts, full-width pickers and search boxes. */
export const NARROW_MEDIA = `@media ${NARROW_QUERY}`;

/** Subscribes to a CSS media query (used to switch drawers to full width on small screens). */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
