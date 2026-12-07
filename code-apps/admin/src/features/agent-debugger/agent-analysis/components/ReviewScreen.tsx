// The agent's review page, modelled on Agent Review Center: metric cards, a lens switch, and one expandable row per problem.
import { useMemo, useState, type ReactNode } from "react";
import {
  Badge, Body1, Body1Strong, Button, Caption1, Card, CardHeader, CounterBadge, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Overflow, OverflowItem,
  Tab, TabList, Link, Tooltip, makeStyles, mergeClasses, tokens, useId, useIsOverflowItemVisible, useOverflowMenu,
} from "@fluentui/react-components";
import { BookSearch20Regular, CheckmarkCircle20Regular, ChevronDown16Regular, ChevronRight16Regular, MoreHorizontal20Regular, QuestionCircle20Regular, ThumbLike20Regular, Timer20Regular } from "@fluentui/react-icons";
import type { ConversationDigest } from "../models/AgentAnalysis";
import { LENSES, buildReview, type Review, type ReviewLens, type ReviewRow } from "../lib/review";
import { SLOW_MS, conversationIdOf } from "../lib/analysis";
import { outcomeOf } from "../lib/analysis";
import { analyzedWhen, dateTime, ms, n0, plural, shortDate } from "../lib/format";
import { useDebuggerLink, useSavedAnalyses } from "../hooks/useAgentAnalysis";
import { TAB_HOME, TAB_LABEL, type TabKey } from "../lib/navigation";
import { useAnalysis } from "./useAnalysis";
import { Clipped, EmptyState } from "./common";
import { ActivityView } from "./Views";
import { useViewsWithData } from "./useViewsWithData";
import { Titled } from "./Info";

const LENS_LABEL: Record<ReviewLens, string> = { errors: "Errors", latency: "Latency", unrecognized: "Fallbacks", knowledge: "Knowledge", feedback: "Feedback" };
const LENS_ICON: Record<ReviewLens, ReactNode> = {
  errors: <CheckmarkCircle20Regular />, latency: <Timer20Regular />, unrecognized: <QuestionCircle20Regular />, knowledge: <BookSearch20Regular />, feedback: <ThumbLike20Regular />,
};
/** Empty lenses say what went right, not just that nothing is there. */
function emptyCopy(lens: ReviewLens, m: Review["metrics"]): [string, string] {
  switch (lens) {
    case "errors": return ["No errors", `${plural(m.conversations, "conversation")} ran without a tool or agent error.`];
    case "latency": return ["No slow replies", m.p50 != null ? `A typical reply takes ${ms(m.p50)}, and none waited over ${ms(SLOW_MS)}.` : "No reply waited long."];
    case "knowledge": return m.searches ? ["Every search found an answer", `${plural(m.searches, "knowledge search", "knowledge searches")}, all answered.`] : ["No knowledge searches", "These conversations didn't search knowledge."];
    case "feedback": return ["No ratings yet", "No one liked or disliked a reply in these conversations."];
    case "unrecognized": return ["Everything was recognized", "Every message matched a topic."];
  }
}
/** Tabs in order. Review is labelled "Issues"; Tools holds agents and skills, Topics holds fallbacks and ambiguous messages. */
const ORDER: (TabKey | "review")[] = ["usage", "review", "conversations", "users", "sessions", "tools", "prompts", "topics"];
const SHOWN = 3;

const useStyles = makeStyles({
  page: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL },
  period: { display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: tokens.spacingHorizontalS },
  idText: { maxWidth: "320px", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
    "@media (max-width: 760px)": { maxWidth: "100%", whiteSpace: "normal", overflowWrap: "anywhere" } },
  // Card layout 4 (KPI): one card, metrics side by side with dividers.
  kpi: { padding: tokens.spacingHorizontalXL, gap: tokens.spacingVerticalL, borderRadius: tokens.borderRadiusXLarge },
  metrics: { display: "flex", flexWrap: "wrap", rowGap: tokens.spacingVerticalL, padding: `0 ${tokens.spacingHorizontalS}` },
  metric: { flex: "1 1 150px", minWidth: "140px", display: "flex", flexDirection: "column", gap: "2px", paddingRight: tokens.spacingHorizontalL },
  divided: { borderLeft: `1px solid ${tokens.colorNeutralStroke2}`, paddingLeft: tokens.spacingHorizontalL, "@media (max-width: 639px)": { borderLeft: "none", paddingLeft: 0 } },
  value: { fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500, fontWeight: tokens.fontWeightSemibold, fontVariantNumeric: "tabular-nums" },
  tabs: { minWidth: 0, overflow: "hidden" },
  counter: { marginLeft: tokens.spacingHorizontalXS },
  problems: { padding: tokens.spacingHorizontalXL, gap: tokens.spacingVerticalM, borderRadius: tokens.borderRadiusXLarge },
  lenses: { marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})`, overflowX: "auto" },
  fg3: { color: tokens.colorNeutralForeground3 },
  bad: { color: tokens.colorPaletteRedForeground1 },
  bar: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM, flexWrap: "wrap" },
  seg: { display: "inline-flex", gap: "2px", padding: "2px", borderRadius: tokens.borderRadiusMedium, background: tokens.colorNeutralBackground3, flexWrap: "wrap" },
  segBtn: {
    display: "inline-flex", alignItems: "center", gap: "6px", border: "1px solid transparent", background: "transparent",
    borderRadius: tokens.borderRadiusMedium, padding: "5px 10px", cursor: "pointer",
    color: tokens.colorNeutralForeground2, fontFamily: "inherit", fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300,
    ":hover": { background: tokens.colorNeutralBackground1Hover },
    ":focus-visible": { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: "1px" },
  },
  segOn: {
    background: tokens.colorNeutralBackground1, border: `1px solid ${tokens.colorNeutralStroke2}`, boxShadow: tokens.shadow2,
    color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold,
    ":hover": { background: tokens.colorNeutralBackground1 },
  },
  count: {
    minWidth: "20px", padding: "0 6px", boxSizing: "border-box", borderRadius: "10px", textAlign: "center",
    background: tokens.colorNeutralBackground1, color: tokens.colorNeutralForeground3, border: `1px solid ${tokens.colorNeutralStroke2}`,
    fontSize: "11px", lineHeight: "16px", fontWeight: tokens.fontWeightSemibold, fontVariantNumeric: "tabular-nums",
  },
  countBad: { background: tokens.colorPaletteRedBackground1, color: tokens.colorPaletteRedForeground1, border: "1px solid transparent" },
  countWarn: { background: tokens.colorPaletteDarkOrangeBackground1, color: tokens.colorPaletteDarkOrangeForeground1, border: "1px solid transparent" },
  lead: { color: tokens.colorNeutralForeground3 },
  list: { display: "flex", flexDirection: "column" },
  row: { borderTop: `1px solid ${tokens.colorNeutralStroke2}`, ":first-child": { borderTop: "none" } },
  head: {
    display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, width: "100%",
    padding: tokens.spacingHorizontalM, border: "none", background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "inherit",
    ":hover": { background: tokens.colorNeutralBackground1Hover },
    ":focus-visible": { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: "-2px" },
    "@media (max-width: 760px)": { flexWrap: "wrap" },
  },
  chev: { display: "flex", flexShrink: 0, color: tokens.colorNeutralForeground3 },
  titleLine: { display: "flex", alignItems: "center", gap: "6px", flex: 1, flexWrap: "wrap", minWidth: 0,
    "@media (max-width: 760px)": { flexBasis: "calc(100% - 24px)" } },
  title: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%",
    "@media (max-width: 760px)": { whiteSpace: "normal", overflowWrap: "anywhere", "& > span": { whiteSpace: "normal" } } },
  right: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, flexShrink: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200,
    "@media (max-width: 760px)": { flexWrap: "wrap", marginLeft: "24px" } },
  pct: {
    background: tokens.colorNeutralBackground3, color: tokens.colorNeutralForeground2, borderRadius: tokens.borderRadiusMedium,
    padding: "0 6px", fontWeight: tokens.fontWeightSemibold, fontSize: "11px", fontVariantNumeric: "tabular-nums",
  },
  body: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, padding: `0 ${tokens.spacingHorizontalM} 14px 36px`, "@media (max-width: 760px)": { paddingLeft: tokens.spacingHorizontalM } },
  section: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
  code: {
    background: tokens.colorNeutralBackground3, border: `1px solid ${tokens.colorNeutralStroke2}`, borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalS, fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200,
    whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: "160px", overflow: "auto",
  },
  examples: {
    display: "grid", gridTemplateColumns: "112px minmax(0, 1fr) auto", alignItems: "center", gap: `6px ${tokens.spacingHorizontalM}`,
    "@media (max-width: 760px)": { gridTemplateColumns: "minmax(0, 1fr)" },
  },
  when: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200, "@media (max-width: 760px)": { gridColumn: "1 / -1" } },
  more: { alignSelf: "flex-start", minWidth: 0, padding: 0 },
  ellipsis: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  asked: { display: "flex", flexDirection: "column", minWidth: 0 },
  link: {
    display: "inline-flex", alignItems: "center", gap: "4px", whiteSpace: "nowrap", minWidth: 0, maxWidth: "100%", color: tokens.colorBrandForegroundLink, textDecoration: "none",
    background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", fontSize: tokens.fontSizeBase300,
    "@media (pointer: coarse)": { minHeight: "44px" },
    ":hover": { textDecoration: "underline", color: tokens.colorBrandForegroundLinkHover },
  },
});

/** The agent page (mockup layout): one tab bar for every view, then the open view. Without `children` it shows the Issues tab (the problems card). */
export function ReviewScreen({ lens: initial, children }: { lens?: ReviewLens; children?: ReactNode }) {
  const s = useStyles();
  const tabId = useId("analysis-view");
  const v = useAnalysis();
  const review = useMemo(() => buildReview(v.all, v.visible, v.tools), [v.all, v.visible, v.tools]);
  const shown = LENSES.filter((l) => review.lenses[l].length > 0);
  const withData = useViewsWithData();
  const lens = initial && shown.includes(initial) ? initial : shown[0] ?? "errors";
  const current: TabKey | "review" = children ? TAB_HOME[v.tab] ?? v.tab : "review";
  const rows = review.lenses[lens];
  const m = review.metrics;
  const byId = useMemo(() => new Map(v.all.map((c) => [c.id, c])), [v.all]);
  const problems = shown.reduce((n, l) => n + review.lenses[l].filter((r) => r.tone !== "success").length, 0);
  const flagged = useMemo(() => v.visible.filter((c) => ["fail", "consent", "slow"].includes(outcomeOf(c))).length, [v.visible]);

  const tabs: { key: TabKey | "review"; label: string; count?: number }[] = ORDER
    .filter((k) => k === "review" || k === current || withData.has(k))
    .map((k) => k === "review"
      ? { key: k, label: "Issues", count: problems }
      : { key: k, label: TAB_LABEL[k], count: k === "conversations" ? flagged : undefined });

  return (
    <div className={s.page} data-screen-id={`agent-review-${current}`}>
      <ViewTabs tabs={tabs} current={current} idPrefix={tabId} onPick={(k) => v.setTab(k === "review" ? lens : k)} />

      <div role="tabpanel" id={`${tabId}-panel-${current}`} aria-labelledby={`${tabId}-tab-${current}`} tabIndex={0}>
      {children ? children : (
        <Card className={s.problems}>
          <CardHeader header={<Body1Strong><Titled text="What to fix first" weight="semibold" /></Body1Strong>} />
          {shown.length === 0 ? (
            <EmptyState icon={LENS_ICON.errors} title="Nothing needs attention">
              {emptyCopy("errors", m)[1]} {emptyCopy("latency", m)[1]}
            </EmptyState>
          ) : (
            <>
              {shown.length > 1 && (
                <TabList size="small" selectedValue={lens} onTabSelect={(_, d) => v.setTab(d.value as ReviewLens)} aria-label="Problem type" className={s.lenses}>
                  {shown.map((l) => <Tab key={l} value={l} id={`${tabId}-lens-${l}`} aria-controls={`${tabId}-issues-${l}`}>{LENS_LABEL[l]} ({review.lenses[l].length})</Tab>)}
                </TabList>
              )}
              <div className={s.list} key={lens} role={shown.length > 1 ? "tabpanel" : undefined}
                id={`${tabId}-issues-${lens}`} aria-labelledby={shown.length > 1 ? `${tabId}-lens-${lens}` : undefined}>
                {rows.map((r, i) => <Row key={r.key} row={r} open={i === 0} byId={byId} />)}
              </div>
            </>
          )}
        </Card>
      )}
      </div>
    </div>
  );
}

function Metric({ label, value, detail, bad, divider }: { label: string; value: string; detail?: string; bad?: boolean; divider?: boolean }) {
  const s = useStyles();
  return (
    <div className={mergeClasses(s.metric, divider && s.divided)}>
      <Body1><Titled text={label} /></Body1>
      <span className={s.value}>{value}</span>
      {detail && <Caption1 className={bad ? s.bad : s.fg3}>{detail}</Caption1>}
    </div>
  );
}

/** Which analyzed conversations the page leaves out, and why: "12 left out: 8 too short, 4 test-pane". */
function leftOut(v: ReturnType<typeof useAnalysis>): string {
  const greeting = v.all.length - v.visible.length;
  const total = v.skipped.short + v.skipped.test + greeting;
  if (!total) return "None left out";
  const why = [
    v.skipped.short ? `${n0(v.skipped.short)} too short` : "",
    v.skipped.test ? `${n0(v.skipped.test)} test-pane` : "",
    greeting ? `${n0(greeting)} greeting-only` : "",
  ].filter(Boolean).join(", ");
  return `${n0(total)} left out: ${why}`;
}

/** The analyzed period and its headline numbers, at the top of the General tab. */
function SummaryCard() {
  const s = useStyles();
  const v = useAnalysis();
  const m = useMemo(() => buildReview(v.all, v.visible, v.tools).metrics, [v.all, v.visible, v.tools]);
  const saved = useSavedAnalyses(v.environment).data?.get(v.agent ?? "");
  const pct = (n: number) => (v.visible.length && n ? `${(100 * n) / v.visible.length < 1 ? "Under 1" : Math.round((100 * n) / v.visible.length)}% of conversations` : "None");
  return (
    <Card className={s.kpi}>
      <div className={s.period}>
        <Body1Strong>{shortDate(v.period.since)} – {shortDate(v.period.until)}</Body1Strong>
        <Caption1 className={s.fg3}>{saved?.savedOn ? `Analyzed ${analyzedWhen(saved.savedOn)}${saved.mine ? "" : ` by ${saved.by}`}` : v.scan.status === "running" ? "Analyzing…" : "Analyzed today"}</Caption1>
      </div>
      <div className={s.metrics}>
        <Metric label="Conversations" value={n0(v.scan.conversations.length)} detail={leftOut(v)} />
        <Metric label="With errors" value={n0(m.withErrors)} detail={pct(m.withErrors)} bad={m.withErrors > 0} divider />
        <Metric label="Error types" value={n0(m.errorTypes)} detail={m.occurrences ? plural(m.occurrences, "occurrence") : "None"} divider />
        <Metric label="Typical reply" value={ms(m.p50)} detail={m.p95 != null ? `Slowest 5% take ${ms(m.p95)}` : ""} divider />
        <Metric label="Knowledge searches" value={n0(m.searches)} detail={m.searches ? `${Math.round((100 * m.answered) / m.searches)}% answered` : "Never searched"} divider />
      </div>
    </Card>
  );
}

/** General tab: the summary card, then activity (conversations over time, channels, how far users go). */
export function GeneralView() {
  const s = useStyles();
  return (
    <div className={s.page}>
      <SummaryCard />
      <ActivityView />
    </div>
  );
}

const MAX_TABS = 12;

/** Underlined view tabs with counts; tabs that don't fit go in a "More views" menu (Tablist.md, Overflow.md). */
function ViewTabs({ tabs, current, onPick, idPrefix }: { tabs: { key: TabKey | "review"; label: string; count?: number }[]; current: TabKey | "review"; onPick: (k: TabKey | "review") => void; idPrefix: string }) {
  const s = useStyles();
  const inline = tabs.slice(0, MAX_TABS), forced = tabs.slice(MAX_TABS);
  const label = (t: (typeof tabs)[number]) => <>{t.label}{t.count ? <CounterBadge className={s.counter} count={t.count} appearance="filled" color="informative" size="small" overflowCount={999} /> : null}</>;
  return (
    <Overflow minimumVisible={2}>
      <TabList selectedValue={current} onTabSelect={(_, d) => onPick(d.value as TabKey | "review")} aria-label="Views" className={s.tabs}>
        {inline.map((t) => (
          <OverflowItem key={t.key} id={t.key} priority={t.key === current ? 2 : 1}>
            <Tab value={t.key} id={`${idPrefix}-tab-${t.key}`} aria-controls={`${idPrefix}-panel-${t.key}`}>{label(t)}</Tab>
          </OverflowItem>
        ))}
        <MoreViews tabs={tabs} forced={forced.map((t) => t.key)} onPick={onPick} />
      </TabList>
    </Overflow>
  );
}

function MoreItem({ id, text, onPick }: { id: TabKey | "review"; text: string; onPick: (k: TabKey | "review") => void }) {
  return useIsOverflowItemVisible(id) ? null : <MenuItem onClick={() => onPick(id)}>{text}</MenuItem>;
}

function MoreViews({ tabs, forced, onPick }: { tabs: { key: TabKey | "review"; label: string }[]; forced: (TabKey | "review")[]; onPick: (k: TabKey | "review") => void }) {
  const { ref, isOverflowing } = useOverflowMenu<HTMLButtonElement>();
  if (!isOverflowing && !forced.length) return null;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button ref={ref} appearance="transparent" icon={<MoreHorizontal20Regular />} aria-label="More views" />
      </MenuTrigger>
      <MenuPopover style={{ maxWidth: 300 }}>
        <MenuList>
          {tabs.map((t) => (forced.includes(t.key)
            ? <MenuItem key={t.key} onClick={() => onPick(t.key)}>{t.label}</MenuItem>
            : <MoreItem key={t.key} id={t.key} text={t.label} onPick={onPick} />))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

const TONE = { danger: "danger", warning: "warning", success: "success" } as const;

function Row({ row, open: initial, byId }: { row: ReviewRow; open: boolean; byId: Map<string, ConversationDigest> }) {
  const s = useStyles();
  const [open, setOpen] = useState(initial);
  const meta = [row.meta, row.last ? `last ${shortDate(row.last)}` : ""].filter(Boolean).join(" ");
  return (
    <div className={s.row}>
      <button className={s.head} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={s.chev}>{open ? <ChevronDown16Regular /> : <ChevronRight16Regular />}</span>
        <span className={s.titleLine}>
          <Body1Strong className={s.title}><Clipped text={row.title} /></Body1Strong>
          {row.tags.map((t) => <Badge key={t} appearance="outline" color="brand" size="small" shape="rounded">{t}</Badge>)}
        </span>
        <span className={s.right}>
          {row.share != null && (
            <Tooltip content={`${row.share}% of conversations`} relationship="description" withArrow>
              <span className={s.pct} tabIndex={0}>{Math.max(1, row.share)}%</span>
            </Tooltip>
          )}
          {meta}
          <Badge appearance="tint" shape="rounded" color={TONE[row.tone]}>{row.toneLabel}</Badge>
        </span>
      </button>
      {open && (
        <div className={s.body}>
          <Section label={row.convs.length > 1 ? `Examples, newest first (${row.convs.length})` : "Example"}>
            <Examples row={row} byId={byId} />
          </Section>
          {row.reported && <Section label={row.reportedLabel ?? "Reported"}><div className={s.code}>{row.reported}</div></Section>}
          {row.cause && <Section label="Cause"><Body1>{row.cause}</Body1></Section>}
          {row.recommendation && <Section label="Recommendation"><Body1>{row.recommendation}</Body1></Section>}
        </div>
      )}
    </div>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  const s = useStyles();
  return <div className={s.section}><Caption1 className={s.fg3}>{label}</Caption1>{children}</div>;
}

function Examples({ row, byId }: { row: ReviewRow; byId: Map<string, ConversationDigest> }) {
  const s = useStyles();
  const [all, setAll] = useState(false);
  const ids = all ? row.convs : row.convs.slice(0, SHOWN);
  return (
    <>
      <div className={s.examples}>
        {ids.map((id) => { const c = byId.get(id); return c ? <Example key={id} c={c} asked={row.asked[id]} note={row.notes?.[id]} /> : null; })}
      </div>
      {row.convs.length > SHOWN && (
        <Link as="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${row.convs.length}`}
        </Link>
      )}
    </>
  );
}

function Example({ c, asked, note }: { c: ConversationDigest; asked?: string; note?: string }) {
  const s = useStyles();
  const v = useAnalysis();
  const link = useDebuggerLink(v.environment, v.agent, c.transcriptName);
  return (
    <>
      <span className={s.when}>{dateTime(c.start)}</span>
      <span className={s.asked}>
        <Body1 className={s.ellipsis}><Clipped text={asked ? asked : "No message"} /></Body1>
        {note && <Caption1 className={s.fg3}>{note}</Caption1>}
      </span>
      {link.data ? (
        <Tooltip content="Open in the Agent Debugger" relationship="description" withArrow>
          <a className={s.link} href={link.data}>
            <span className={s.idText}>{conversationIdOf(c)}</span>
          </a>
        </Tooltip>
      ) : (
        null
      )}
    </>
  );
}
