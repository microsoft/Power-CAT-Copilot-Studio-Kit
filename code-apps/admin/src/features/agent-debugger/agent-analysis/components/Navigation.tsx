import { useEffect, useRef, type ReactNode } from "react";
import { Link, makeStyles, tokens } from "@fluentui/react-components";
import { ArrowLeft20Regular } from "@fluentui/react-icons";
import { hasDrawer, pageKeyOf } from "../lib/navigation";
import { useAnalysis } from "./useAnalysis";
import { AGENTS_HREF } from "./common";

const useStyles = makeStyles({
  bar: {
    display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, minWidth: 0,
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalXS}`,
    borderRadius: tokens.borderRadiusXLarge, background: tokens.colorBrandBackground2,
    animationName: { from: { opacity: 0, transform: "translateY(-4px)" }, to: { opacity: 1, transform: "none" } },
    animationDuration: tokens.durationFast, animationTimingFunction: tokens.curveDecelerateMid,
    "@media (prefers-reduced-motion: reduce)": { animationName: "none" },
  },
  crumbs: { minWidth: 0, overflow: "hidden" },
  hint: { marginLeft: "auto", paddingRight: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground3, whiteSpace: "nowrap", "@media (max-width: 720px)": { display: "none" } },
  page: {
    display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, minWidth: 0, scrollMarginTop: tokens.spacingVerticalL,
    animationName: { from: { opacity: 0, transform: "translateY(8px)" }, to: { opacity: 1, transform: "none" } },
    animationDuration: tokens.durationNormal, animationTimingFunction: tokens.curveDecelerateMax,
    "@media (prefers-reduced-motion: reduce)": { animationName: "none" },
  },
});

/**
 * After following a link, offers a way back to where the user came from.
 * A back Link rather than a Breadcrumb: the app uses top navigation (TopNavigation.md), and buttons don't navigate.
 */
export function BackBar() {
  const v = useAnalysis();
  const start = v.trail.map((c) => c.jump).lastIndexOf(false) + 1;
  const crumbs: { index: number; label: string; key: string; drawer: boolean }[] = [];
  v.trail.forEach((c, index) => {
    if (index < start) return;
    const key = pageKeyOf(c.place);
    const drawer = hasDrawer(c.place);
    // Per page keep one crumb for the page itself and one for the last drawer opened on it.
    const last = crumbs.at(-1);
    if (last?.key === key && (last.drawer || !drawer)) crumbs.pop();
    crumbs.push({ index, label: c.label, key, drawer });
  });
  while (crumbs.at(-1)?.key === v.pageKey) crumbs.pop();
  if (!crumbs.length) return null;
  const prev = crumbs[crumbs.length - 1];

  return (
    <Link href={AGENTS_HREF} onClick={(e) => { e.preventDefault(); v.backTo(prev.index); }}
      style={{ display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS, alignSelf: "flex-start" }}>
      <ArrowLeft20Regular aria-hidden />Back to {prev.label}
    </Link>
  );
}

/** Wraps page content so each page change eases in and scrolls into view instead of swapping in place. */
export function PageTransition({ children }: { children: ReactNode }) {
  const s = useStyles();
  const { pageKey } = useAnalysis();
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = ref.current;
    if (el && el.getBoundingClientRect().top < 0) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  }, [pageKey]);
  return <div ref={ref} key={pageKey} className={s.page}>{children}</div>;
}
