import { useRef, useState, type ReactNode } from "react";
import { Badge, Body1, BreadcrumbButton, Caption1, Card, Subtitle2, Tooltip, makeStyles, mergeClasses, tokens, type BreadcrumbButtonProps } from "@fluentui/react-components";
import { type ConversationDigest } from "../models/AgentAnalysis";
import { OUTCOME, outcomeOf, type Outcome } from "../lib/analysis";
import { channelName, plural } from "../lib/format";

const useStyles = makeStyles({
  card: { minWidth: "280px", padding: tokens.spacingHorizontalL, gap: tokens.spacingVerticalM, borderRadius: "12px" },
  desc: { color: tokens.colorNeutralForeground3 },
  head: { display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: tokens.spacingHorizontalM },
  headText: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXXS, flex: "1 1 240px", minWidth: 0 },
  headAction: { flexShrink: 0 },
  chart: { width: "100%", minWidth: 0 },
  row: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalL, alignItems: "stretch", "& > *": { flexGrow: 1, flexShrink: 1, flexBasis: 0 } },
  empty: { display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: tokens.spacingVerticalS, padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalL}` },
  emptyIcon: { fontSize: "40px", color: tokens.colorBrandForeground1, display: "flex" },
  dot: { display: "inline-block", width: "10px", height: "10px", borderRadius: "3px", flexShrink: 0 },
  badges: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalXS },
});

export function SectionCard(props: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; minWidth?: number; grow?: number }) {
  const s = useStyles();
  return (
    <Card className={mergeClasses(s.card, props.className)} style={{ minWidth: props.minWidth, flexGrow: props.grow }}>
      <div className={s.head}>
        <div className={s.headText}>
          <Subtitle2 as="h2">{props.title}</Subtitle2>
          {props.description ? <Caption1 className={s.desc}>{props.description}</Caption1> : null}
        </div>
        {props.action ? <div className={s.headAction}>{props.action}</div> : null}
      </div>
      <div className={s.chart}>{props.children}</div>
    </Card>
  );
}

export function Row({ children, className }: { children: ReactNode; className?: string }) {
  const s = useStyles();
  return <div className={mergeClasses(s.row, className)}>{children}</div>;
}

export function EmptyState(props: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  const s = useStyles();
  return (
    <div className={s.empty}>
      {props.icon && <span className={s.emptyIcon} aria-hidden>{props.icon}</span>}
      <Subtitle2 as="p">{props.title}</Subtitle2>
      {props.children && <Body1 className={s.desc}>{props.children}</Body1>}
      {props.action}
    </div>
  );
}

export function OutcomeDot({ outcome }: { outcome: Outcome }) {
  const s = useStyles();
  return <span className={s.dot} style={{ background: OUTCOME[outcome].color }} aria-hidden />;
}

export function SignalBadges({ c, compact }: { c: ConversationDigest; compact?: boolean }) {
  const s = useStyles();
  const o = outcomeOf(c);
  return (
    <span className={s.badges}>
      {c.toolFailure && <Badge appearance="tint" color="danger">{plural(c.failures.length, "tool failure")}</Badge>}
      {c.consent && <Badge appearance="tint" color="warning">Consent wait</Badge>}
      {c.userMsgs > 0 && c.session?.type === "Unengaged" && <Badge appearance="tint" color="subtle">Marked unengaged</Badge>}
      {o === "slow" && <Badge appearance="tint" color="warning">Slow</Badge>}
      {o === "greeting" && <Badge appearance="tint" color="informative">Greeting only</Badge>}
      {o === "engaged" && <Badge appearance="tint" color="success">No issues</Badge>}
      {!compact && <Badge appearance="tint" color="brand">{c.engine}</Badge>}
      {!compact && c.channel && <Badge appearance="outline" color="informative">{channelName(c.channel, c.design)}</Badge>}
    </span>
  );
}

/** One toaster for the app; exports and copies report through it. */
export const TOASTER_ID = "agent-analysis-toaster";

const useClipStyles = makeStyles({ clip: { display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 } });

/** One line of text cut off with an ellipsis when it doesn't fit; hovering it then shows all of it. */
export function Clipped({ text, children }: { text: string; children?: ReactNode }) {
  const s = useClipStyles();
  const ref = useRef<HTMLSpanElement>(null);
  const [show, setShow] = useState(false);
  return (
    <Tooltip content={text} relationship="description" withArrow visible={show}
      onVisibleChange={(_, d) => setShow(d.visible && !!ref.current && ref.current.scrollWidth > ref.current.clientWidth)}>
      <span ref={ref} className={s.clip}>{children ?? text}</span>
    </Tooltip>
  );
}
/** Address of the Agents view in the admin app's hash router; in-page links handle their clicks themselves. */
export const AGENTS_HREF = "#/agent-debugger?view=agents";

/** The element that scrolls this one: the admin app scrolls an inner panel, not the page. */
export function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement as HTMLElement | null;
}

/**
 * A breadcrumb link without a border. The admin app's Fluent version doesn't default BreadcrumbButton to "subtle" (and
 * its type doesn't list appearance), so it's passed here.
 */
export function CrumbButton({ href, onClick, current, children }: { href?: string; onClick?: (e: React.MouseEvent) => void; current?: boolean; children: ReactNode }) {
  const props = { href, onClick, current, children, appearance: "subtle" } as unknown as BreadcrumbButtonProps;
  return <BreadcrumbButton {...props} />;
}
