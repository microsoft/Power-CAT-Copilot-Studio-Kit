import { useMemo, useState } from "react";
import {
  Badge, Body1, Button, Caption1, Card,
  Link, Subtitle1, Tab, TabList, Text, Toast, ToastTitle, Tooltip, makeStyles, mergeClasses, tokens, useToastController,
} from "@fluentui/react-components";
import {
  BookOpen16Regular, Bug16Regular, CheckmarkCircle48Regular, Checkmark16Filled, ChevronLeft16Regular, ChevronRight16Regular, Clock16Filled, DoorArrowLeft16Regular,
  Copy16Regular, Dismiss12Filled, ErrorCircle16Filled, Info16Filled, Lightbulb16Regular, Warning16Filled,
} from "@fluentui/react-icons";
import type { ConversationDigest } from "../models/AgentAnalysis";
import { ERROR_COLOR, SLOW_COLOR } from "../lib/analysis";
import { issueKind, label, topMessages, type Issue, type Severity } from "../lib/diagnose";
import { channelName, dateTime, ms as fmtMs, n0, plural, shortDate, DAY } from "../lib/format";
import { useDebuggerLink } from "../hooks/useAgentAnalysis";
import { useAnalysis } from "./useAnalysis";
import { AGENTS_HREF, TOASTER_ID } from "./common";

const SEV: Record<Severity | "ok", { color: string; label: string; Icon: typeof ErrorCircle16Filled }> = {
  danger: { color: tokens.colorStatusDangerForeground1, label: "Fix first", Icon: ErrorCircle16Filled },
  warning: { color: tokens.colorStatusWarningForeground1, label: "Worth fixing", Icon: Warning16Filled },
  info: { color: tokens.colorBrandForeground1, label: "Good to know", Icon: Info16Filled },
  ok: { color: tokens.colorStatusSuccessForeground1, label: "No problems", Icon: Checkmark16Filled },
};
/** Severity sets the label; the kind sets the color, so slow never looks like an error. */
const look = (i: Issue) => {
  const k = issueKind(i);
  const base = SEV[i.severity];
  return k === "error" ? { ...base, color: ERROR_COLOR, Icon: ErrorCircle16Filled } : k === "slow" ? { ...base, color: SLOW_COLOR, Icon: Clock16Filled } : base;
};
export type SummaryFilter = "all" | "errors" | "slow" | "sessions";
const useStyles = makeStyles({
  stack: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL },
  head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: tokens.spacingHorizontalM },
  tabN: { marginLeft: tokens.spacingHorizontalXS, color: tokens.colorNeutralForeground3, fontVariantNumeric: "tabular-nums" },
  notes: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalS, alignItems: "center", color: tokens.colorNeutralForeground3 },
  split: { display: "grid", gridTemplateColumns: "minmax(260px, 360px) minmax(0, 1fr)", gap: tokens.spacingHorizontalL, alignItems: "start",
    "@media (max-width: 800px)": { gridTemplateColumns: "minmax(0, 1fr)" } },
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
  item: {
    display: "grid", gridTemplateColumns: "4px minmax(0, 1fr)", gap: tokens.spacingHorizontalM, width: "100%", textAlign: "left", cursor: "pointer",
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalS} 0`, borderRadius: "8px", fontFamily: "inherit",
    border: `1px solid transparent`, background: tokens.colorNeutralBackground1, color: tokens.colorNeutralForeground1,
    ":hover": { border: `1px solid ${tokens.colorNeutralStroke1}` },
    ":focus-visible": { outline: `2px solid ${tokens.colorStrokeFocus2}` },
  },
  itemOn: { border: `1px solid ${tokens.colorBrandStroke1}`, boxShadow: tokens.shadow4, ":hover": { border: `1px solid ${tokens.colorBrandStroke1}` } },
  bar: { borderRadius: "0 4px 4px 0" },
  itemBody: { display: "grid", gridTemplateColumns: "16px minmax(0, 1fr) auto", alignItems: "center", gap: tokens.spacingHorizontalS, minWidth: 0 },
  itemTitle: { fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold, lineHeight: tokens.lineHeightBase200, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" },
  itemN: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200, fontVariantNumeric: "tabular-nums" },
  itemMeta: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  detail: { padding: tokens.spacingHorizontalXL, borderRadius: "16px", gap: tokens.spacingVerticalL, minWidth: 0, "@media (max-width: 600px)": { padding: tokens.spacingHorizontalL } },
  dHead: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
  sevTag: { display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: tokens.fontWeightSemibold, fontSize: tokens.fontSizeBase200 },
  h: { margin: 0, fontSize: tokens.fontSizeBase300, fontWeight: tokens.fontWeightSemibold },
  block: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  lede: { color: tokens.colorNeutralForeground2 },
  muted: { color: tokens.colorNeutralForeground3 },
  impact: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalXS, color: tokens.colorNeutralForeground2 },
  impactN: { fontSize: tokens.fontSizeHero700, lineHeight: 1, fontWeight: tokens.fontWeightSemibold, fontVariantNumeric: "tabular-nums" },
  replay: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, padding: tokens.spacingHorizontalL, borderRadius: "12px",
    background: tokens.colorNeutralBackground2, "@media (max-width: 600px)": { padding: tokens.spacingHorizontalM } },
  rHead: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: tokens.spacingHorizontalM },
  rWhen: { display: "flex", flexDirection: "column", minWidth: 0 },
  rNav: { display: "flex", alignItems: "center", gap: "2px" },
  rCount: { minWidth: "52px", textAlign: "center", fontVariantNumeric: "tabular-nums", color: tokens.colorNeutralForeground3 },
  trail: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", position: "relative",
    "::before": { content: '""', position: "absolute", left: "9px", top: "12px", bottom: "12px", width: "2px", background: tokens.colorNeutralStroke2 } },
  tRow: { position: "relative", display: "grid", gridTemplateColumns: "20px minmax(0, 1fr) auto", alignItems: "start", gap: tokens.spacingHorizontalM, padding: "6px 0" },
  tDot: { width: "20px", height: "20px", boxSizing: "border-box", borderRadius: "50%", border: `2px solid ${tokens.colorNeutralStroke1}`,
    background: tokens.colorNeutralBackground1, display: "grid", placeItems: "center", color: "white", zIndex: 1 },
  tDotBad: { boxShadow: `0 0 0 4px ${tokens.colorNeutralBackground2}` },
  tGap: { width: "20px", height: "20px", display: "grid", placeItems: "center", zIndex: 1, "::after": { content: '"⋮"', color: tokens.colorNeutralForeground3, background: tokens.colorNeutralBackground2 } },
  tBody: { display: "flex", flexDirection: "column", minWidth: 0, gap: "2px" },
  tName: { lineHeight: "20px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  tNameBad: { fontWeight: tokens.fontWeightSemibold },
  tWhy: { fontFamily: tokens.fontFamilyMonospace, color: tokens.colorNeutralForeground2 },
  tMs: { color: tokens.colorNeutralForeground3, fontVariantNumeric: "tabular-nums", lineHeight: "20px" },
  facts: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: tokens.spacingHorizontalXL, alignItems: "start" },
  mix: { display: "flex", height: "8px", borderRadius: "4px", overflow: "hidden", gap: "2px" },
  codeList: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "4px" },
  codeRow: { display: "grid", gridTemplateColumns: "8px minmax(0, 1fr) auto", alignItems: "center", gap: tokens.spacingHorizontalS },
  codeDot: { width: "8px", height: "8px", borderRadius: "2px" },
  code: { fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  said: {
    margin: 0, paddingLeft: tokens.spacingHorizontalM, borderLeft: `3px solid ${tokens.colorNeutralStroke1}`,
    color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200,
    display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere",
  },
  codeN: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200, fontVariantNumeric: "tabular-nums" },
  days: { display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" },
  day: { display: "inline-flex", alignItems: "center", gap: "6px", padding: "2px 10px", borderRadius: "999px", cursor: "pointer", fontFamily: "inherit",
    fontSize: tokens.fontSizeBase200, border: `1px solid ${tokens.colorNeutralStroke2}`, background: tokens.colorNeutralBackground1, color: tokens.colorNeutralForeground1,
    ":hover": { background: tokens.colorNeutralBackground1Hover }, ":focus-visible": { outline: `2px solid ${tokens.colorStrokeFocus2}` } },
  dayOn: { fontWeight: tokens.fontWeightSemibold },
  dayN: { color: tokens.colorNeutralForeground3, fontVariantNumeric: "tabular-nums" },
  fix: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS, paddingLeft: tokens.spacingHorizontalM, borderLeft: `3px solid ${tokens.colorBrandStroke1}` },
  first: { fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400 },
  rest: { margin: 0, paddingLeft: "20px", display: "flex", flexDirection: "column", gap: "4px", color: tokens.colorNeutralForeground2 },
  moreBtn: { alignSelf: "flex-start", padding: 0, minWidth: 0 },
  docs: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalL, alignItems: "center" },
  docLink: { display: "inline-flex", alignItems: "center", gap: "4px" },
  actions: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalS, paddingTop: tokens.spacingVerticalS, borderTop: `1px solid ${tokens.colorNeutralStroke2}` },
  clear: { padding: tokens.spacingHorizontalXXL, borderRadius: "16px", alignItems: "center", textAlign: "center", gap: tokens.spacingVerticalS },
  clearIcon: { color: SEV.ok.color },
});

export function DiagnoseScreen({ only = "all", onOnly, views = {} }: { only?: SummaryFilter; onOnly?: (f: SummaryFilter) => void; views?: Partial<Record<SummaryFilter, boolean>> }) {
  const s = useStyles();
  const v = useAnalysis();
  const n = { errors: v.issues.filter((i) => issueKind(i) === "error").length, slow: v.issues.filter((i) => issueKind(i) === "slow").length };
  const shown = only === "all" ? v.issues : only === "sessions" ? [] : v.issues.filter((i) => issueKind(i) === (only === "errors" ? "error" : "slow"));
  const tab = (k: SummaryFilter, count: number) => count > 0 || views[k] || only === k;
  const tabs = onOnly && (tab("errors", n.errors) || tab("slow", n.slow) || tab("sessions", 0));
  const current = shown.find((i) => i.id === v.issueId) ?? shown[0];
  const fixable = v.issues.filter((i) => i.severity !== "info").length;

  return (
    <div className={s.stack}>
      <div className={s.head}>
        <Subtitle1 as="h2">
          {fixable ? `${v.agent} has ${plural(fixable, "problem")} to fix` : `${v.agent} is working as expected`}
        </Subtitle1>
        {tabs && (
          <TabList size="small" appearance="subtle-circular" selectedValue={only} onTabSelect={(_, d) => onOnly(d.value as SummaryFilter)} aria-label="Show">
            <Tab value="all">All<span className={s.tabN}>{n0(v.issues.length)}</span></Tab>
            {tab("errors", n.errors) && <Tab value="errors" icon={<ErrorCircle16Filled color={ERROR_COLOR} />}>Errors<span className={s.tabN}>{n0(n.errors)}</span></Tab>}
            {tab("slow", n.slow) && <Tab value="slow" icon={<Clock16Filled color={SLOW_COLOR} />}>Slow requests<span className={s.tabN}>{n0(n.slow)}</span></Tab>}
            {tab("sessions", 0) && <Tab value="sessions" icon={<DoorArrowLeft16Regular />}>Sessions</Tab>}
          </TabList>
        )}
      </div>
      {v.caveats.length > 0 && only === "all" && (
        <div className={s.notes} role="note">
          <Lightbulb16Regular aria-hidden />
          <Caption1>Keep in mind: {v.caveats.join(" ")}</Caption1>
        </div>
      )}
      {!v.issues.length ? only !== "all" ? null : (
        <Card className={s.clear}>
          <CheckmarkCircle48Regular className={s.clearIcon} aria-hidden />
          <Subtitle1 as="h2">No problems found</Subtitle1>
          <Body1>No failures, drop-offs, or slow steps in {plural(v.all.length, "conversation")}.</Body1>
        </Card>
      ) : !shown.length ? null : (
        <div className={s.split}>
          <nav aria-label={`${plural(fixable, "problem")} to fix`}>
            <ul className={s.list}>
              {shown.map((i) => <IssueItem key={i.id} issue={i} on={i.id === current?.id} onClick={() => v.setIssueId(i.id)} />)}
            </ul>
          </nav>
          {current && <IssueDetail issue={current} />}
        </div>
      )}
    </div>
  );
}

function IssueItem({ issue, on, onClick }: { issue: Issue; on: boolean; onClick: () => void }) {
  const s = useStyles();
  const sev = look(issue);
  return (
    <li>
      <button type="button" className={mergeClasses(s.item, on && s.itemOn)} onClick={onClick} aria-current={on || undefined}>
        <span className={s.bar} style={{ background: sev.color }} aria-hidden />
        <span className={s.itemBody}>
          <sev.Icon style={{ color: sev.color }} aria-hidden />
          <span className={s.itemTitle}>{issue.title}</span>
          <span className={s.itemN} aria-label={plural(issue.ids.length, "conversation")}>{n0(issue.ids.length)}</span>
        </span>
      </button>
    </li>
  );
}

function IssueDetail({ issue }: { issue: Issue }) {
  const s = useStyles();
  const v = useAnalysis();
  const { dispatchToast } = useToastController(TOASTER_ID);
  const sev = look(issue);
  const affected = useMemo(
    () => v.all.filter((c) => issue.ids.includes(c.id)).sort((a, b) => b.start.localeCompare(a.start)),
    [v.all, issue.ids],
  );
  const [at, setAt] = useState(0);
  const [more, setMore] = useState(false);
  // Start again at the newest conversation, collapsed, when another problem opens.
  const [shownId, setShownId] = useState(issue.id);
  if (shownId !== issue.id) { setShownId(issue.id); setAt(0); setMore(false); }
  const c = affected[Math.min(at, affected.length - 1)];

  const ref = Math.max(...v.all.map((x) => Date.parse(x.start)));
  const last = affected[0] ? Date.parse(affected[0].start) : 0;
  const first = affected.length ? Date.parse(affected[affected.length - 1].start) : 0;
  const ongoing = ref - last < 3 * DAY;
  const talked = v.all.filter((x) => x.userMsgs > 0).length;
  const base = affected.some((x) => !x.userMsgs) ? v.all.length : Math.max(talked, affected.length);

  const errTool = issue.failAt ?? (issue.id.startsWith("err:Agent|") ? "Agent" : null);
  const agentCode = errTool === "Agent" ? issue.id.slice("err:Agent|".length) : undefined;
  const codes = useMemo(() => {
    const m = new Map<string, number>();
    if (errTool) affected.forEach((x) => x.failures.filter((f) => f.tool === errTool && (!agentCode || f.error === agentCode)).forEach((f) => m.set(f.error, (m.get(f.error) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [affected, errTool, agentCode]);
  const codeTotal = codes.reduce((n, [, k]) => n + k, 0);
  const said = useMemo(
    () => (errTool ? topMessages(affected, errTool, agentCode) : []),
    [affected, errTool, agentCode],
  );

  const days = useMemo(() => {
    const m = new Map<string, { key: string; ts: number; n: number; idx: number }>();
    affected.forEach((x, idx) => {
      const d = new Date(x.start); const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const e = m.get(key) ?? { key, ts: Date.parse(x.start), n: 0, idx };
      e.n++; m.set(key, e);
    });
    return [...m.values()];
  }, [affected]);
  const dayOf = (x: ConversationDigest) => { const d = new Date(x.start); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

  const planText = [
      `${v.agent}: ${issue.title}`, issue.what, `Affects ${plural(issue.ids.length, "conversation")}, last seen ${dateTime(last)}.`,
      codes.length ? `Errors: ${codes.map(([k, n]) => `${k} (${n})`).join(", ")}` : "", "", "Try this:", ...issue.steps.map((x, i) => `${i + 1}. ${x}`),
      "", ...issue.docs.map((d) => `${d.label}: ${d.url}`),
    ].filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n");
  const copy = async () => {
    try { await navigator.clipboard.writeText(planText); dispatchToast(<Toast><ToastTitle>Copied the fix plan</ToastTitle></Toast>, { intent: "success" }); }
    catch { dispatchToast(<Toast><ToastTitle>Couldn't copy. Select the text and copy it instead.</ToastTitle></Toast>, { intent: "error" }); }
  };

  return (
    <Card className={s.detail}>
      <div className={s.dHead}>
        <span className={s.sevTag} style={{ color: sev.color }}><sev.Icon aria-hidden />{sev.label}</span>
        <Subtitle1 as="h2">{issue.title}</Subtitle1>
        <Body1 className={s.lede}>{issue.what}</Body1>
        <div className={s.impact}>
          <span className={s.impactN} style={{ color: sev.color }}>{n0(affected.length)}</span>
          <span>of {plural(base, "conversation")}</span>
          <Badge appearance="tint" color={ongoing ? "danger" : "subtle"}>{ongoing ? "Still happening" : `Last seen ${shortDate(last)}`}</Badge>
        </div>
      </div>

      {c && <Replay c={c} issue={issue} color={sev.color} index={at} total={affected.length} onMove={(d) => setAt((a) => Math.max(0, Math.min(affected.length - 1, a + d)))} />}

      <div className={s.facts}>
        {codes.length > 0 && (
          <section className={s.block} aria-labelledby={`${issue.id}-err`}>
            <h3 id={`${issue.id}-err`} className={s.h}>{codes.length > 1 ? "Errors returned" : "Error returned"}</h3>
            {codes.length > 1 && (
              <div className={s.mix} aria-hidden>
                {codes.map(([k, n], i) => <span key={k} style={{ flex: n, background: sev.color, opacity: 1 - i * 0.3 }} />)}
              </div>
            )}
            <ul className={s.codeList}>
              {codes.map(([k, n], i) => (
                <li key={k} className={s.codeRow}>
                  <span className={s.codeDot} style={{ background: sev.color, opacity: 1 - i * 0.3 }} aria-hidden />
                  <span className={s.code}>{k}</span>
                  <span className={s.codeN}>{codeTotal > 1 ? `${n0(n)}×` : "once"}</span>
                </li>
              ))}
            </ul>
            {said[0] && (
              <blockquote className={s.said}>
                {said[0].text}
                {said.length > 1 && <Caption1 className={s.muted}> and {plural(said.length - 1, "other message")}</Caption1>}
              </blockquote>
            )}
          </section>
        )}
        <section className={s.block} aria-labelledby={`${issue.id}-when`}>
          <h3 id={`${issue.id}-when`} className={s.h}>
            {days.length === 1 ? `Only on ${shortDate(first)}` : `On ${days.length} days, ${shortDate(first)} to ${shortDate(last)}`}
          </h3>
          {days.length > 1 && <div className={s.days}>
            {days.slice(0, 8).map((d) => {
              const on = c && dayOf(c) === d.key;
              return (
                <Tooltip key={d.key} content={`Replay the latest one on ${shortDate(d.ts)}`} relationship="description" withArrow>
                  <button type="button" className={mergeClasses(s.day, on && s.dayOn)} style={on ? { borderColor: sev.color, boxShadow: `inset 0 0 0 1px ${sev.color}` } : undefined}
                    aria-pressed={on} onClick={() => setAt(d.idx)}>
                    {shortDate(d.ts)}{d.n > 1 && <span className={s.dayN}>{d.n}</span>}
                  </button>
                </Tooltip>
              );
            })}
            {days.length > 8 && <Caption1 className={s.muted}>and {days.length - 8} more</Caption1>}
          </div>}
        </section>
      </div>

      <section className={s.fix} aria-labelledby={`${issue.id}-fix`}>
        <h3 id={`${issue.id}-fix`} className={s.h}>Start here</h3>
        <Text className={s.first}>{issue.steps[0]}</Text>
        {issue.steps.length > 1 && (more ? (
          <ol className={s.rest} start={2}>{issue.steps.slice(1).map((st) => <li key={st}>{st}</li>)}</ol>
        ) : (
          <Link as="button" className={s.moreBtn} aria-expanded={false} onClick={() => setMore(true)}>{plural(issue.steps.length - 1, "more idea")}</Link>
        ))}
        <div className={s.docs}>
          {issue.docs.map((d) => (
            <Link key={d.url} href={d.url} target="_blank" rel="noreferrer" className={s.docLink}><BookOpen16Regular aria-hidden />{d.label}</Link>
          ))}
        </div>
      </section>

      <div className={s.actions}>
        <Button as="a" href={AGENTS_HREF} appearance="primary"
          onClick={(e) => { e.preventDefault(); if (affected.some((x) => !x.userMsgs)) v.setHideGreeting(false); v.showConversations(issue.filter); }}>
          {issue.ids.length === 1 ? "Show the conversation" : `List all ${plural(issue.ids.length, "conversation")}`}
        </Button>
        <Button icon={<Copy16Regular />} onClick={copy}>Copy fix plan</Button>
      </div>
    </Card>
  );
}

const HIDDEN_TOPIC = /^Topic: (ConversationStart|Greeting)$/;

/** One affected conversation, replayed step by step up to where the issue shows. */
function Replay({ c, issue, color, index, total, onMove }: {
  c: ConversationDigest; issue: Issue; color: string; index: number; total: number; onMove: (d: number) => void;
}) {
  const s = useStyles();
  const v = useAnalysis();
  const link = useDebuggerLink(v.environment, v.agent, c.transcriptName);
  const steps = c.path.filter((p) => !HIDDEN_TOPIC.test(p.name));
  const hit = (name: string) => !!issue.failAt && (name === issue.failAt || name === `Topic: ${issue.failAt}`);
  let focus = -1;
  for (let i = steps.length - 1; i >= 0; i--) if (hit(steps[i].name) && (focus < 0 || steps[i].status === "failed")) { focus = i; if (steps[i].status === "failed") break; }
  const endsBad = focus < 0;
  const stop = endsBad ? steps.length - 1 : focus;
  const from = Math.max(0, stop - 3);
  const shown = steps.slice(from, stop + 1);
  const after = steps.length - 1 - stop;
  const agentErr = c.failures.find((f) => f.tool === "Agent")?.error;
  const errFor = (name: string) => c.failures.find((f) => f.tool === name)?.error;
  const endText = issue.id === "greeting" ? "Left without typing" : issue.id === "consent" ? "Stopped at the sign-in prompt" : agentErr ? "Agent stopped" : "Conversation ended";

  return (
    <section className={s.replay} aria-label="Replay of an affected conversation">
      <div className={s.rHead}>
        <div className={s.rWhen}>
          <Text weight="semibold">{index === 0 ? "Latest time" : dateTime(c.start)}</Text>
          <Caption1 className={s.muted}>{index === 0 ? `${dateTime(c.start)}, ` : ""}{channelName(c.channel, c.design)}, {c.userMsgs ? plural(c.userMsgs, "user message") : "no user message"}</Caption1>
        </div>
        <div className={s.rNav}>
          <Button size="small" appearance="subtle" icon={<ChevronLeft16Regular />} disabled={index === 0} onClick={() => onMove(-1)} aria-label="Newer example" />
          <Caption1 className={s.rCount}>{index + 1} of {total}</Caption1>
          <Button size="small" appearance="subtle" icon={<ChevronRight16Regular />} disabled={index >= total - 1} onClick={() => onMove(1)} aria-label="Older example" />
          {link.data && <Button as="a" size="small" icon={<Bug16Regular />} href={link.data}>Agent Debugger</Button>}
        </div>
      </div>
      <ol className={s.trail}>
        <li className={s.tRow}>
          <span className={s.tDot} aria-hidden />
          <span className={s.tName}>{c.userMsgs ? "User asked" : "Chat opened"}</span>
        </li>
        {from > 0 && (
          <li className={s.tRow}><span className={s.tGap} aria-hidden /><Caption1 className={s.muted}>{plural(from, "earlier step")}</Caption1></li>
        )}
        {shown.map((p, i) => {
          const bad = from + i === focus;
          const err = bad ? errFor(p.name) : undefined;
          return (
            <li key={i} className={s.tRow}>
              <span className={mergeClasses(s.tDot, bad && s.tDotBad)} style={bad ? { background: color, borderColor: color } : undefined} aria-hidden>
                {bad && <Dismiss12Filled />}
              </span>
              <span className={s.tBody}>
                <span className={mergeClasses(s.tName, bad && s.tNameBad)} style={bad ? { color } : undefined}>{label(p.name.replace(/^Topic: /, ""))}{p.status === "topic" ? " topic" : ""}</span>
                {bad && (
                  <Caption1 className={s.tWhy}>
                    {err ?? (p.status === "started" ? "Never returned" : (p.ms ?? 0) >= 30_000 ? `Took ${fmtMs(p.ms)}` : p.status === "failed" ? "Failed" : "Ran here")}
                  </Caption1>
                )}
              </span>
              {p.ms != null && p.ms > 0 && <Caption1 className={s.tMs}>{fmtMs(p.ms)}</Caption1>}
            </li>
          );
        })}
        <li className={s.tRow}>
          <span className={mergeClasses(s.tDot, endsBad && s.tDotBad)} style={endsBad ? { background: color, borderColor: color } : undefined} aria-hidden>
            {endsBad && <Dismiss12Filled />}
          </span>
          <span className={s.tBody}>
            <span className={mergeClasses(s.tName, endsBad && s.tNameBad)} style={endsBad ? { color } : undefined}>
              {after > 0 ? `Went on for ${plural(after, "more step")}` : endText}
            </span>
            {endsBad && agentErr && <Caption1 className={s.tWhy}>{agentErr}</Caption1>}
          </span>
        </li>
      </ol>
    </section>
  );
}
