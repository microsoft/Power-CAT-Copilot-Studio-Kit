import { useLayoutEffect } from "react";

/** Overlays open now (a confirmation can open over a panel): `<body>` is restored when the last one closes. */
let openOverlays = 0;
/** `<body>`'s own inline overflow-y from before the first overlay opened. */
let saved = { value: "", priority: "" };

/**
 * Keeps the app's sticky navigation in place while a modal panel or dialog of this feature is open.
 *
 * Fluent's modal scroll lock hides the overflow of both `<html>` and `<body>`. On `<body>` that makes the body the
 * navigation's scroll container, so the navigation moves up by however far the page was scrolled and leaves an empty
 * strip under it. The lock on `<html>` already stops the page from scrolling, so `<body>` keeps a visible overflow
 * while the overlay is open.
 *
 * @param open Whether the overlay is open (a panel mounted only while open can leave it out).
 */
export function useKeepNavInPlace(open = true): void {
  useLayoutEffect(() => {
    if (!open) return undefined;
    const { style } = document.body;
    if (openOverlays === 0) saved = { value: style.getPropertyValue("overflow-y"), priority: style.getPropertyPriority("overflow-y") };
    openOverlays += 1;
    style.setProperty("overflow-y", "visible");
    return () => {
      openOverlays -= 1;
      if (openOverlays > 0) return;
      if (saved.value) style.setProperty("overflow-y", saved.value, saved.priority);
      else style.removeProperty("overflow-y");
    };
  }, [open]);
}
