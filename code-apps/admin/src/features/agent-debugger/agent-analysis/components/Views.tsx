// The agent page's views: one card per view with a title and search on the right, then a table
// or meter. Data comes from the analyzed digests.
import { useMemo, useState, type ReactNode } from "react";
import {
  Badge, Body1, Body1Strong, Button, Caption1, Card, CounterBadge, Dropdown, Menu, MenuItemCheckbox, MenuList, MenuPopover, MenuTrigger,
  MessageBar, MessageBarBody, MessageBarTitle, Option, SearchBox, Tab, TabList, Tag,
  Toast, ToastTitle, Tooltip, makeStyles, mergeClasses, tokens, useToastController,
} from "@fluentui/react-components";
import {
  ArrowDownload20Regular, ChatBubblesQuestion20Regular, ChatMultiple20Regular, CheckmarkCircle20Regular,
  DataBarVertical20Regular, DoorArrowLeft20Regular, Filter20Regular, Open12Regular, People20Regular, Search20Regular, TextBulletListSquare20Regular, Wrench20Regular,
} from "@fluentui/react-icons";
import type { ConversationDigest } from "../models/AgentAnalysis";
import { DAY, channelName, dateTime, ms, n0, plural, shortDate } from "../lib/format";
import { channels, conversationIdOf, filterLabel, isAutonomous, matches, outcomeOf, reach, type Source, type ToolStat } from "../lib/analysis";
import { SESSION, ambiguityStats, lastStop, promptStats, sessionOf, unrecognizedStats, type AmbiguityStat, type PromptStat, type UnrecognizedStat, whereEscalated } from "../lib/focus";
import { download, toXlsx } from "../lib/xlsx";
import { POWER_SESSIONS, hasSignedInUsers, userStats } from "../lib/users";
import { useDebuggerLink } from "../hooks/useAgentAnalysis";
import { useAnalysis, type TabKey } from "./AnalysisContext";
import { Clipped, TOASTER_ID } from "./common";
import { DataTable, type Column } from "./DataTable";
import { EmptyState } from "./common";
import { Titled } from "./Info";

/** Fluent chart palette data slots, as the mockup uses them. */
const CHART = ["#4F6BED", "#BF0077", "#038387", "#5C2E91", "#13A10E"];

const useStyles = makeStyles({
  card: { padding: tokens.spacingHorizontalXL, gap: tokens.spacingVerticalM, borderRadius: tokens.borderRadiusXLarge, minWidth: 0 },
  stack: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL },
  cols: { display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: tokens.spacingHorizontalL, "@media (max-width: 900px)": { gridTemplateColumns: "minmax(0, 1fr)" } },
  even: { gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" },
  fg3: { color: tokens.colorNeutralForeground3 },
  // Counts in numeric columns stay plain text, so their digits line up on the right; colour marks the non-zero ones.
  numBad: { color: tokens.colorStatusDangerForeground1, fontWeight: tokens.fontWeightSemibold },
  numWarn: { color: tokens.colorStatusWarningForeground1, fontWeight: tokens.fontWeightSemibold },
  head: { display: "flex", alignItems: "flex-start", gap: tokens.spacingHorizontalM, flexWrap: "wrap" },
  headText: { display: "flex", flexDirection: "column", gap: "2px", flex: "1 1 240px", minWidth: 0 },
  title: { margin: 0 },
  acts: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM, flexWrap: "wrap", justifyContent: "flex-end", marginLeft: "auto" },
  search: { width: "240px", maxWidth: "100%" },
  dropdown: { minWidth: "180px" },
  chips: { marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})` },
  counter: { marginLeft: tokens.spacingHorizontalXS },
  meter: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  m: { display: "grid", gridTemplateColumns: "156px minmax(0, 1fr) 44px", gap: tokens.spacingHorizontalM, alignItems: "center", "@media (max-width: 640px)": { gridTemplateColumns: "110px minmax(0, 1fr) 40px" } },
  mReach: { gridTemplateColumns: "minmax(120px, 220px) minmax(0, 1fr) 56px 44px", "@media (max-width: 640px)": { gridTemplateColumns: "minmax(0, 1fr) 72px 48px 40px" } },
  track: { height: "8px", borderRadius: "4px", background: tokens.colorNeutralBackground3, overflow: "hidden" },
  fill: { display: "block", height: "100%", borderRadius: "4px" },
  pct: { textAlign: "right", fontWeight: tokens.fontWeightSemibold, fontVariantNumeric: "tabular-nums" },
  num: { textAlign: "right", color: tokens.colorNeutralForeground2, fontVariantNumeric: "tabular-nums" },
  ellipsis: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
  idSmall: { fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200, flex: "0 1 auto" },
  days: { display: "flex", alignItems: "flex-end", gap: "3px", height: "120px" },
  day: { flex: "1 1 0", background: CHART[0], borderRadius: "2px 2px 0 0", minHeight: "2px" },
  dayZero: { background: tokens.colorNeutralStroke2 },
  axis: { display: "flex", justifyContent: "space-between", color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  mini: { listStyle: "none", margin: 0, padding: 0 },
  miniItem: {
    display: "flex", justifyContent: "space-between", alignItems: "center", gap: tokens.spacingHorizontalM, minHeight: "36px",
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`, ":last-child": { borderBottom: "none" },
  },
  badges: { display: "inline-flex", flexWrap: "wrap", gap: "4px" },
  metrics: { display: "flex", flexWrap: "wrap", rowGap: tokens.spacingVerticalL, padding: `0 ${tokens.spacingHorizontalS}` },
  metric: { flex: "1 1 150px", minWidth: "140px", display: "flex", flexDirection: "column", gap: "2px", paddingRight: tokens.spacingHorizontalL },
  divided: { borderLeft: `1px solid ${tokens.colorNeutralStroke2}`, paddingLeft: tokens.spacingHorizontalL, "@media (max-width: 639px)": { borderLeft: "none", paddingLeft: 0 } },
  value: { fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500, fontWeight: tokens.fontWeightSemibold, fontVariantNumeric: "tabular-nums" },
  link: {
    // Fills the cell, so a long conversation ID uses the whole column before it's cut off.
    display: "flex", alignItems: "center", gap: "4px", whiteSpace: "nowrap", color: tokens.colorBrandForegroundLink, textDecoration: "none",
    width: "100%", minWidth: 0, "& > svg": { flexShrink: 0 },
    ":hover": { textDecoration: "underline", color: tokens.colorBrandForegroundLinkHover },
  },
});

/** Card with the mockup's header: title, and actions on the right. */
function ViewCard({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const s = useStyles();
  return (
    <Card className={s.card}>
      <div className={s.head}>
        <div className={s.headText}>
          <Body1Strong as="h2" className={s.title}><Titled text={title} weight="semibold" /></Body1Strong>
        </div>
        {action ? <div className={s.acts}>{action}</div> : null}
      </div>
      {children}
    </Card>
  );
}

function Search({ value, onChange, noun }: { value: string; onChange: (v: string) => void; noun: string }) {
  const s = useStyles();
  return <SearchBox className={s.search} value={value} onChange={(_, d) => onChange(d.value)} placeholder={`Search ${noun}`} aria-label={`Search ${noun}`} />;
}

/**
 * One labelled bar per row: label, bar, then the share (and the count, with `counts`). Bars are a share of `total`, or of
 * the biggest row with `scale="max"`. With `noun`, hovering a row shows its count.
 */
function Meter({ rows, total, color, counts, noun, scale = "total" }: { rows: [string, number][]; total: number; color: (i: number) => string; counts?: boolean; noun?: string; scale?: "total" | "max" }) {
  const s = useStyles();
  const max = scale === "max" ? Math.max(1, ...rows.map(([, n]) => n)) : total || 1;
  const share = (n: number) => { const p = total ? (100 * n) / total : 0; return p > 0 && p < 1 ? "<1" : String(Math.round(p)); };
  return (
    <div className={s.meter}>
      {rows.map(([label, n], i) => {
        const row = (
          <div key={label} className={mergeClasses(s.m, counts && s.mReach)} tabIndex={noun ? 0 : undefined}>
            <Body1 className={s.ellipsis}>{noun ? label : <Clipped text={label} />}</Body1>
            <span className={s.track} aria-hidden><i className={s.fill} style={{ width: `${(100 * n) / max}%`, background: color(i) }} /></span>
            {counts && <span className={s.num}>{n0(n)}</span>}
            <span className={s.pct}>{share(n)}%</span>
          </div>
        );
        return noun ? <Tooltip key={label} content={`${label}: ${plural(n, noun)}`} relationship="description" withArrow positioning="above">{row}</Tooltip> : row;
      })}
    </div>
  );
}

/** The local day `i` days after `day`, right across daylight saving changes. */
const dayPlus = (day: number, i: number) => { const d = new Date(day); d.setDate(d.getDate() + i); return d.getTime(); };

/** A UTC timestamp as local time, the way the app shows it, for a spreadsheet cell. */
const excelTime = (iso: string) => {
  const d = new Date(iso), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

function useExport() {
  const v = useAnalysis();
  const { dispatchToast } = useToastController(TOASTER_ID);
  return (what: string, header: string[], rows: (string | number | null)[][], widths: number[]) => {
    download(toXlsx(what, header, rows, widths), `${(v.agent ?? "agent").replace(/[^\w]+/g, "-")}-${what.toLowerCase().replace(/\s+/g, "-")}.xlsx`);
    dispatchToast(<Toast><ToastTitle>Exported {plural(rows.length, "row")} to Excel</ToastTitle></Toast>, { intent: "success" });
  };
}

// ---- Conversations

const CHIPS: { key: "all" | "fail" | "consent" | "slow"; label: string }[] = [
  { key: "all", label: "All" }, { key: "fail", label: "Failed" }, { key: "consent", label: "Consent wait" }, { key: "slow", label: "Slow" },
];
const PROBLEM = new Set(["fail", "consent", "slow"]);
const SESSION_BADGE: Record<string, "success" | "brand" | "informative"> = { resolved: "success", escalated: "brand", abandoned: "informative", unengaged: "informative", open: "informative" };
const firstMessage = (c: ConversationDigest) => c.turns?.find((t) => t.text)?.text ?? "";
const longest = (c: ConversationDigest) => (c.replyMs.length ? Math.max(...c.replyMs) : null);

function Signals({ c }: { c: ConversationDigest }) {
  const s = useStyles();
  const o = outcomeOf(c), k = sessionOf(c);
  return (
    <span className={s.badges}>
      {o === "fail" && <Badge appearance="tint" color="danger">Failed</Badge>}
      {o === "consent" && <Badge appearance="tint" color="warning">Consent wait</Badge>}
      {o === "slow" && <Badge appearance="tint" color="warning">Slow</Badge>}
      {c.session && <Badge appearance="tint" color={SESSION_BADGE[k]}>{SESSION.find((x) => x.key === k)?.label}</Badge>}
    </span>
  );
}

function OpenInDebugger({ c }: { c: ConversationDigest }) {
  const s = useStyles();
  const v = useAnalysis();
  const link = useDebuggerLink(v.environment, v.agent, c.transcriptName);
  if (!link.data) return null;
  return (
    <Tooltip content="Open in the Agent Debugger, in a new tab" relationship="description" withArrow>
      <a className={s.link} href={link.data}
        aria-label={`Open conversation ${conversationIdOf(c)} from ${dateTime(c.start)} in the Agent Debugger`}>
        <span className={mergeClasses(s.ellipsis, s.idSmall)}>{conversationIdOf(c)}</span><Open12Regular />
      </a>
    </Tooltip>
  );
}

/** Failed and slow conversations; a filter from another view (a prompt, a session outcome…) shows as a removable tag. */
export function ConversationsView() {
  const s = useStyles();
  const v = useAnalysis();
  const [chan, setChan] = useState("all");
  const [chip, setChip] = useState<(typeof CHIPS)[number]["key"]>("all");
  const [q, setQ] = useState("");
  const custom = v.filter !== "all" || !!v.bin;
  const flagged = useMemo(() => v.visible.filter((c) => PROBLEM.has(outcomeOf(c))), [v.visible]);
  const pool = useMemo(() => {
    if (!custom) return flagged;
    const base = v.filter.startsWith("session:") || v.filter === "greeting" ? v.all : v.visible;
    return base.filter((c) => matches(c, v.filter) && (!v.bin || (Date.parse(c.start) >= v.bin[0] && Date.parse(c.start) < v.bin[1])));
  }, [custom, flagged, v.all, v.visible, v.filter, v.bin]);
  const chans = useMemo(() => [...new Set(pool.map((c) => channelName(c.channel, c.design)))].sort(), [pool]);
  const base = chan === "all" ? pool : pool.filter((c) => channelName(c.channel, c.design) === chan);
  const chips = CHIPS.map((f) => ({ ...f, n: f.key === "all" ? 0 : base.filter((c) => outcomeOf(c) === f.key).length })).filter((f) => f.key === "all" || f.n);
  const active = chips.some((f) => f.key === chip) ? chip : "all";
  const list = custom || active === "all" ? base : base.filter((c) => outcomeOf(c) === active);

  const columns: Column<ConversationDigest>[] = [
    { key: "start", label: "Started", width: 150, sort: (c) => Date.parse(c.start) || 0, render: (c) => dateTime(c.start) },
    { key: "msg", label: "First message", width: 270, sort: (c) => firstMessage(c).toLowerCase(), render: (c) => <Clipped text={firstMessage(c) || "No message"} /> },
    { key: "channel", label: "Channel", width: 120, sort: (c) => channelName(c.channel, c.design), render: (c) => channelName(c.channel, c.design) },
    { key: "msgs", label: "Messages", width: 90, numeric: true, sort: (c) => c.userMsgs, render: (c) => n0(c.userMsgs) },
    { key: "reply", label: "Reply time", width: 100, numeric: true, sort: (c) => longest(c) ?? 0, render: (c) => ms(longest(c)) },
    { key: "signals", label: "Signals", width: 190, render: (c) => <Signals c={c} /> },
    { key: "open", label: "Conversation ID", width: 260, render: (c) => <OpenInDebugger c={c} /> },
  ];

  const tag = custom && (
    <Tag dismissible dismissIcon={{ "aria-label": "Remove filter" }} value="filter"
      onClick={() => { v.setFilter("all"); v.clearBin(); }}>{v.bin ? dateTime(v.bin[0]) : filterLabel(v.filter)}</Tag>
  );
  return (
    <ViewCard title={custom ? "Conversations" : "Failed and slow conversations"}
      action={<>
        {tag}
        <Dropdown className={s.dropdown} aria-label="Channel" value={chan === "all" ? "All channels" : chan} selectedOptions={[chan]} onOptionSelect={(_, d) => setChan(d.optionValue ?? "all")}>
          <Option value="all">All channels</Option>
          {chans.map((c) => <Option key={c} value={c}>{c}</Option>)}
        </Dropdown>
        <Search value={q} onChange={setQ} noun="conversations" />
      </>}>
      {!custom && chips.length > 1 && (
        <TabList size="small" className={s.chips} selectedValue={active} onTabSelect={(_, d) => setChip(d.value as typeof chip)} aria-label="Show">
          {chips.map((f) => <Tab key={f.key} value={f.key}>{f.label}{f.key !== "all" && <CounterBadge className={s.counter} count={f.n} appearance="filled" color="informative" size="small" overflowCount={999} />}</Tab>)}
        </TabList>
      )}
      <DataTable items={list} columns={columns} getRowId={(c) => c.id} ariaLabel="Conversations" noun="Conversation" query={q}
        searchText={(c) => `${firstMessage(c)} ${channelName(c.channel, c.design)}`} defaultSort={{ key: "start", direction: "descending" }}

        empty={<EmptyState icon={<CheckmarkCircle20Regular />} title={q ? `No conversations match ${q}` : custom ? "No conversations match" : "No failed or slow conversations"}>
          {q ? "Check the spelling, or clear the search." : custom ? "Remove the filter to see failed and slow conversations." : "Every analyzed conversation ran without a failure, a consent wait or a slow reply."}
        </EmptyState>} />
    </ViewCard>
  );
}

// ---- Tools, agents, skills

const NOUN: Record<Source, string> = { tool: "Tool", agent: "Agent", skill: "Skill", knowledge: "Source" };
const TYPE: Record<string, string> = {
  connector: "Connector", flow: "Flow", mcp: "MCP tool", action: "Action", agent: "Connected agent", skill: "Skill", knowledge: "Knowledge", search: "Knowledge", http: "HTTP request", prompt: "Prompt",
};
const typeOf = (t: ToolStat) => (t.kind ? TYPE[t.kind] ?? t.kind.replace(/^\w/, (x) => x.toUpperCase()) : NOUN[t.source]);
/** The kinds the Tools tab lists together; the Filter button narrows to some of them. */
const KINDS: Source[] = ["tool", "agent", "skill"];

export function ToolsView() {
  const s = useStyles();
  const v = useAnalysis();
  const [q, setQ] = useState("");
  // Opened from an older Agents or Skills link: start filtered to that type.
  const [types, setTypes] = useState<Source[]>(v.tab === "agents" ? ["agent"] : v.tab === "skills" ? ["skill"] : []);
  const all = useMemo(() => v.tools.filter((t) => KINDS.includes(t.source)), [v.tools]);
  const items = useMemo(() => (types.length ? all.filter((t) => types.includes(t.source)) : all), [all, types]);
  const options = KINDS.map((k) => ({ key: k, label: `${NOUN[k]}s`, n: all.filter((t) => t.source === k).length }));
  const columns: Column<ToolStat>[] = [
    { key: "name", label: "Name", width: 300, sort: (t) => t.name.toLowerCase(), render: (t) => <Clipped text={t.name} /> },
    { key: "type", label: "Type", width: 160, sort: typeOf, render: (t) => <Badge appearance="outline" color="informative">{typeOf(t)}</Badge> },
    { key: "calls", label: "Calls", width: 90, numeric: true, sort: (t) => t.calls, render: (t) => n0(t.calls) },
    { key: "failed", label: "Failed", width: 120, numeric: true, sort: (t) => t.failed * 1e6 + t.calls,
      render: (t) => (t.failed ? <span className={s.numBad}>{`${n0(t.failed)} (${Math.max(1, Math.round(100 * t.rate))}%)`}</span> : <span className={s.fg3}>0</span>) },
    { key: "p50", label: "Median time", width: 120, numeric: true, sort: (t) => t.p50 ?? 0, render: (t) => ms(t.p50) },
    { key: "convs", label: "Conversations", width: 130, numeric: true, sort: (t) => t.convs, render: (t) => n0(t.convs) },
  ];
  return (
    <ViewCard title="Tools, agents and skills"
      action={all.length ? <><FilterMenu options={options} value={types} onChange={setTypes} /><Search value={q} onChange={setQ} noun="tools" /></> : undefined}>
      <DataTable items={items} columns={columns} getRowId={(t) => `${t.source}:${t.name}`} ariaLabel="Tools, agents and skills" noun="Item" query={q} searchText={(t) => `${t.name} ${typeOf(t)}`}
        defaultSort={{ key: "failed", direction: "descending" }} onRowClick={(t) => v.showConversations(`uses:${t.name}`)} rowLabel={(t) => `${t.name}, ${plural(t.calls, "call")}: show the conversations that used it`}
        empty={<EmptyState icon={<Wrench20Regular />} title={q ? `Nothing matches ${q}` : "No tool calls"}>
          {q ? "Check the spelling, or clear the search." : "None of the analyzed conversations called a tool, a connected agent or a skill."}</EmptyState>} />
    </ViewCard>
  );
}

/** Filter button with a checkbox per option; nothing checked shows everything. */
function FilterMenu<K extends string>({ options, value, onChange }: { options: { key: K; label: string; n?: number }[]; value: K[]; onChange: (v: K[]) => void }) {
  return (
    <Menu checkedValues={{ filter: value }} onCheckedValueChange={(_, d) => onChange(d.checkedItems as K[])}>
      <MenuTrigger disableButtonEnhancement>
        <Button icon={<Filter20Regular />}>{value.length ? `Filter (${value.length})` : "Filter"}</Button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {options.map((o) => <MenuItemCheckbox key={o.key} name="filter" value={o.key} disabled={o.n === 0}>{o.label}{o.n != null ? ` (${n0(o.n)})` : ""}</MenuItemCheckbox>)}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

// ---- Topics: topic reach, then unrecognized utterances, then ambiguous utterances

export function TopicsView() {
  const s = useStyles();
  const v = useAnalysis();
  // Share of the conversations that recorded which topics ran: many channels don't log topics, so counting the
  // others would make every topic look rare.
  const traced = useMemo(() => v.visible.filter((c) => c.topics.length > 0), [v.visible]);
  const rows = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of traced) for (const t of new Set(c.topics)) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [traced]);
  const fallbacks = useMemo(() => unrecognizedStats(v.visible).length > 0, [v.visible]);
  const ambiguous = useMemo(() => ambiguityStats(v.visible).length > 0, [v.visible]);
  return (
    <div className={s.stack}>
      {(rows.length > 0 || (!fallbacks && !ambiguous)) && (
        <ViewCard title="Topic reach">
          {rows.length ? (
            <>
              {traced.length < v.visible.length && (
                <Caption1 className={s.fg3}>{`Based on the ${n0(traced.length)} of ${plural(v.visible.length, "conversation")} that recorded which topics ran.`}</Caption1>
              )}
              <Meter rows={rows} total={traced.length} color={() => CHART[0]} counts />
            </>
          ) : <EmptyState icon={<TextBulletListSquare20Regular />} title="No topics traced">These conversations didn't record which topics ran.</EmptyState>}
        </ViewCard>
      )}
      {fallbacks && <FallbacksView />}
      {ambiguous && <AmbiguousView />}
    </div>
  );
}

// ---- Activity

export function ActivityView() {
  const s = useStyles();
  const v = useAnalysis();
  const days = useMemo(() => {
    const end = new Date(v.period.until); end.setHours(0, 0, 0, 0);
    const start = new Date(v.period.since); start.setHours(0, 0, 0, 0);
    // From the first day with a conversation: older transcripts may have been deleted, and the days before say nothing.
    const earliest = Math.min(...v.visible.map((c) => { const d = new Date(c.start); d.setHours(0, 0, 0, 0); return d.getTime(); }), end.getTime());
    if (earliest > start.getTime()) start.setTime(earliest);
    const n = Math.min(90, Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY) + 1));
    const back = new Date(end); back.setDate(back.getDate() - (n - 1));
    const first = back.getTime();
    const counts = new Array<number>(n).fill(0);
    for (const c of v.visible) {
      const d = new Date(c.start); d.setHours(0, 0, 0, 0);
      const i = Math.round((d.getTime() - first) / DAY);
      if (i >= 0 && i < n) counts[i]++;
    }
    return { counts, first, last: end.getTime() };
  }, [v.visible, v.period]);
  const max = Math.max(1, ...days.counts);
  const total = v.visible.length;
  // Runs started by a trigger have no user, so they're left out of how far users go.
  const people = v.visible.filter((c) => !isAutonomous(c));
  const reachRows = reach(people).map((r): [string, number] => [r.k === 5 ? "5 or more" : plural(r.k, "message"), r.n]);
  return (
    <div className={s.stack}>
      <div className={s.cols}>
        <ViewCard title="Conversations over time">
          <div className={s.days} role="img" aria-label={`${plural(total, "conversation")} between ${shortDate(days.first)} and ${shortDate(days.last)}`}>
            {days.counts.map((n, i) => (
              <Tooltip key={i} content={`${shortDate(dayPlus(days.first, i))}: ${plural(n, "conversation")}`} relationship="description" withArrow positioning="above">
                <i className={mergeClasses(s.day, !n && s.dayZero)} style={{ height: n ? `${Math.max(4, (100 * n) / max)}%` : "2px" }} />
              </Tooltip>
            ))}
          </div>
          <div className={s.axis}><span>{shortDate(days.first)}</span><span>{shortDate(days.last)}</span></div>
        </ViewCard>
        <ViewCard title="Channels">
          {total ? <Meter rows={channels(v.visible)} total={total} color={(i) => CHART[i % CHART.length]} />
            : <EmptyState icon={<DataBarVertical20Regular />} title="No conversations" />}
        </ViewCard>
      </div>
      <ViewCard title="How far users go">
        <Meter rows={reachRows} total={people.length} color={() => CHART[0]} />
      </ViewCard>
    </div>
  );
}

// ---- Sessions

function Mini({ title, rows }: { title: string; rows: [string, number][] }) {
  const s = useStyles();
  return (
    <ViewCard title={title}>
      {rows.length ? (
        <ul className={s.mini}>
          {rows.map(([t, n]) => <li key={t} className={s.miniItem}><Body1 className={s.ellipsis}><Clipped text={t} /></Body1><span className={s.num}>{plural(n, "session")}</span></li>)}
        </ul>
      ) : <Caption1 className={s.fg3}>None</Caption1>}
    </ViewCard>
  );
}

export function SessionsView() {
  const s = useStyles();
  const v = useAnalysis();
  const { rows, total, abandonedAfter, escalatedFrom, hasTopics } = useMemo(() => {
    const by = new Map<string, number>();
    const tally = (cs: ConversationDigest[], where: (c: ConversationDigest) => string | null) => {
      const m = new Map<string, number>();
      for (const c of cs) { const k = where(c); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
      return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8);
    };
    for (const c of v.all) by.set(sessionOf(c), (by.get(sessionOf(c)) ?? 0) + 1);
    return {
      rows: SESSION.filter((x) => by.get(x.key)).map((x): [string, number] => [x.label, by.get(x.key)!]),
      total: v.all.length,
      abandonedAfter: tally(v.all.filter((c) => sessionOf(c) === "abandoned"), lastStop),
      // An escalation with no topic before it was asked for straight away; it still counts, so the card isn't empty.
      escalatedFrom: tally(v.all.filter((c) => sessionOf(c) === "escalated"), (c) => whereEscalated(c) ?? "No topic"),
      // Agents without topics (such as the Microsoft 365 Copilot harness) have nothing to show here.
      hasTopics: v.all.some((c) => c.topics.length > 0),
    };
  }, [v.all]);
  const color = (i: number) => SESSION.find((x) => x.label === rows[i]?.[0])?.color ?? CHART[0];
  return (
    <div className={s.stack}>
      <ViewCard title="How sessions ended">
        {total ? <Meter rows={rows} total={total} color={color} counts noun="session" /> : <EmptyState icon={<DoorArrowLeft20Regular />} title="No sessions" />}
      </ViewCard>
      {hasTopics && (
        <div className={mergeClasses(s.cols, s.even)}>
          <Mini title="Abandoned after" rows={abandonedAfter} />
          <Mini title="Escalated from" rows={escalatedFrom} />
        </div>
      )}
    </div>
  );
}

// ---- Prompts

const issuesOf = (p: PromptStat) => p.unrecognized + p.noAnswer + p.failed + p.disliked;

export function PromptsView() {
  const s = useStyles();
  const v = useAnalysis();
  const save = useExport();
  const [q, setQ] = useState("");
  // Trigger payloads aren't messages anyone typed.
  const rows = useMemo(() => promptStats(v.visible.filter((c) => !isAutonomous(c))), [v.visible]);
  const columns: Column<PromptStat>[] = [
    { key: "text", label: "Prompt", width: 420, sort: (p) => p.text.toLowerCase(), render: (p) => <Clipped text={p.text} /> },
    { key: "count", label: "Times", width: 90, numeric: true, sort: (p) => p.count, render: (p) => n0(p.count) },
    { key: "ms", label: "Typical reply", width: 130, numeric: true, sort: (p) => p.medianMs ?? 0, render: (p) => ms(p.medianMs) },
    { key: "issues", label: "With issues", width: 120, numeric: true, sort: issuesOf,
      render: (p) => (issuesOf(p) ? <span className={s.numWarn}>{n0(issuesOf(p))}</span> : <span className={s.fg3}>0</span>) },
  ];
  const exportAll = () => save("Unique prompts",
    ["Prompt", "Times asked", "Conversations", "Median reply (s)", "Last asked"],
    rows.map((p) => [p.text, p.count, p.convs.length, p.medianMs != null ? Math.round(p.medianMs / 100) / 10 : null, excelTime(p.last)]),
    [70, 12, 14, 16, 20]);
  return (
    <ViewCard title="Every prompt"
      action={rows.length ? <><Search value={q} onChange={setQ} noun="prompts" /><Button icon={<ArrowDownload20Regular />} onClick={exportAll}>Export to Excel</Button></> : undefined}>
      <DataTable items={rows} columns={columns} getRowId={(p) => p.key} ariaLabel="Prompts" noun="Prompt" query={q} searchText={(p) => p.text}
        defaultSort={{ key: "count", direction: "descending" }} onRowClick={(p) => v.showConversations(`prompt:${p.key}`)} rowLabel={(p) => `${p.text}, asked ${plural(p.count, "time")}`}
        empty={<EmptyState icon={q ? <Search20Regular /> : <ChatMultiple20Regular />} title={q ? `No prompts match ${q}` : "No prompts"}>
          {q ? "Check the spelling, or clear the search." : "No one typed a message in these conversations."}</EmptyState>} />
    </ViewCard>
  );
}

// ---- Fallbacks

export function FallbacksView() {
  const v = useAnalysis();
  const save = useExport();
  const [q, setQ] = useState("");
  const rows = useMemo(() => unrecognizedStats(v.visible), [v.visible]);
  const columns: Column<UnrecognizedStat>[] = [
    { key: "text", label: "Message", width: 520, sort: (u) => u.text.toLowerCase(), render: (u) => <Clipped text={u.text} /> },
    { key: "count", label: "Times", width: 90, numeric: true, sort: (u) => u.count, render: (u) => n0(u.count) },
  ];
  const exportAll = () => save("Unrecognized",
    ["Message", "Times", "Conversations", "How", "Last seen", "Agent replied"],
    rows.map((u) => [u.text, u.count, u.convs.length, u.how.map(([k]) => k).join(", "), excelTime(u.last), u.reply ?? ""]),
    [60, 8, 14, 30, 20, 60]);
  return (
    <ViewCard title="Unrecognized utterances"
      action={rows.length ? <><Search value={q} onChange={setQ} noun="messages" /><Button icon={<ArrowDownload20Regular />} onClick={exportAll}>Export to Excel</Button></> : undefined}>
      <DataTable items={rows} columns={columns} getRowId={(u) => u.key} ariaLabel="Unrecognized utterances" noun="Message" query={q} searchText={(u) => u.text}
        defaultSort={{ key: "count", direction: "descending" }} onRowClick={(u) => v.showConversations(`unrec:${u.key}`)} rowLabel={(u) => `${u.text}, ${plural(u.count, "time")}`}
        empty={<EmptyState icon={q ? <Search20Regular /> : <CheckmarkCircle20Regular />} title={q ? `No messages match ${q}` : "Everything was recognized"}>
          {q ? "Check the spelling, or clear the search." : "No message fell through to fallback."}</EmptyState>} />
    </ViewCard>
  );
}

// ---- Ambiguous

export function AmbiguousView() {
  const s = useStyles();
  const v = useAnalysis();
  const save = useExport();
  const [q, setQ] = useState("");
  const rows = useMemo(() => ambiguityStats(v.visible), [v.visible]);
  const exportAll = () => save("Ambiguous utterances",
    ["Utterance", "Matched topics", "Picked", "Times", "Conversations"],
    rows.map((a) => [a.utterance, a.options.join(", "), a.picked.map(([t, n]) => (a.picked.length > 1 ? `${t} (${n})` : t)).join(", ") || "None", a.count, a.convs.length]),
    [50, 50, 30, 8, 14]);
  const columns: Column<AmbiguityStat>[] = [
    { key: "u", label: "Utterance", width: 300, sort: (a) => a.utterance.toLowerCase(), render: (a) => <Clipped text={a.utterance} /> },
    { key: "options", label: "Matched topics", width: 320,
      render: (a) => <span className={s.badges}>{a.options.map((o) => <Badge key={o} appearance="outline" color="brand">{o}</Badge>)}</span> },
    { key: "picked", label: "Picked", width: 180, sort: (a) => a.picked[0]?.[0] ?? "", render: (a) => a.picked[0]?.[0] ?? <span className={s.fg3}>None</span> },
    { key: "count", label: "Times", width: 80, numeric: true, sort: (a) => a.count, render: (a) => n0(a.count) },
  ];
  return (
    <ViewCard title="Ambiguous utterances"
      action={rows.length ? <><Search value={q} onChange={setQ} noun="utterances" /><Button icon={<ArrowDownload20Regular />} onClick={exportAll}>Export to Excel</Button></> : undefined}>
      <DataTable items={rows} columns={columns} getRowId={(a) => a.key} ariaLabel="Ambiguous utterances" noun="Utterance" query={q}
        searchText={(a) => `${a.utterance} ${a.options.join(" ")} ${a.picked[0]?.[0] ?? ""}`}
        defaultSort={{ key: "count", direction: "descending" }} onRowClick={(a) => v.showConversations(`ambig:${a.key}`)} rowLabel={(a) => `${a.utterance}, ${plural(a.count, "time")}`}
        empty={<EmptyState icon={q ? <Search20Regular /> : <ChatBubblesQuestion20Regular />} title={q ? `No utterances match ${q}` : "No ambiguous utterances"}>
          {q ? "Check the spelling, or clear the search." : "The Multiple Topics Matched topic didn't run."}</EmptyState>} />
    </ViewCard>
  );
}

// ---- Which views have data

/** Views with something to show, by the same data each view reads; the tab bar hides the rest. */
export function useViewsWithData(): Set<TabKey> {
  const v = useAnalysis();
  return useMemo(() => {
    const has = new Set<TabKey>();
    const add = (k: TabKey, ok: boolean) => { if (ok) has.add(k); };
    add("conversations", v.visible.some((c) => PROBLEM.has(outcomeOf(c))));
    add("tools", v.tools.some((t) => KINDS.includes(t.source)));
    add("topics", v.visible.some((c) => c.topics.length > 0) || unrecognizedStats(v.visible).length > 0 || ambiguityStats(v.visible).length > 0);
    add("usage", true);
    add("users", hasSignedInUsers(v.prodOnly ? v.scan.conversations.filter((c) => !c.design) : v.scan.conversations));
    add("sessions", v.all.some((c) => sessionOf(c) !== "open"));
    add("prompts", promptStats(v.visible).length > 0);
    return has;
  }, [v.visible, v.all, v.tools, v.scan.conversations, v.prodOnly]);
}

// ---- Users

function Metric({ label, value, detail, divider }: { label: string; value: string; detail?: string; divider?: boolean }) {
  const s = useStyles();
  return (
    <div className={mergeClasses(s.metric, divider && s.divided)}>
      <Body1><Titled text={label} /></Body1>
      <span className={s.value}>{value}</span>
      {detail && <Caption1 className={s.fg3}>{detail}</Caption1>}
    </div>
  );
}

const one = (n: number) => (n >= 100 ? n0(Math.round(n)) : n > 0 && n < 1 ? n.toFixed(2) : n.toFixed(1).replace(/\.0$/, ""));
const pctText = (n: number) => `${n > 0 && n < 1 ? "<1" : Math.round(n)}%`;

/** People who used the agent, by Microsoft Entra ID: adoption, engagement and retention over the analyzed period. */
export function UsersView() {
  const s = useStyles();
  const v = useAnalysis();
  const pool = useMemo(() => (v.prodOnly ? v.scan.conversations.filter((c) => !c.design) : v.scan.conversations), [v.scan.conversations, v.prodOnly]);
  const u = useMemo(() => userStats(pool, v.period.since, v.period.until), [pool, v.period]);
  if (!u.users)
    return (
      <ViewCard title="Users">
        <EmptyState icon={<People20Regular />} title="No signed-in users">
          {u.sessions ? `All ${plural(u.sessions, "conversation")} came from anonymous channels, so there's no one to count.` : "No one used the agent in this period."}
        </EmptyState>
      </ViewCard>
    );
  const maxDay = Math.max(1, ...u.daily.map((d) => d.n));
  return (
    <div className={s.stack}>
      <MessageBar intent="info" layout="multiline">
        <MessageBarBody>
          <MessageBarTitle>Only signed-in users are counted</MessageBarTitle>
          This tab counts people who chat in a signed-in channel, such as Teams or Microsoft 365 Copilot. Conversations from
          web chat and Direct Line have no user ID, so they aren't counted here.
          {u.anonymous ? ` ${plural(u.anonymous, "conversation")} ${u.anonymous === 1 ? "was" : "were"} anonymous.` : ""}
        </MessageBarBody>
      </MessageBar>
      <ViewCard title="Adoption and reach">
        <div className={s.metrics}>
          <Metric label="Unique users" value={n0(u.users)} detail={u.anonymous ? `Plus ${plural(u.anonymous, "anonymous conversation")}` : "Every conversation was signed in"} />
          <Metric label="New users" value={n0(u.newRecent)} detail="First seen in the last 7 days" divider />
          <Metric label="User growth" value={u.growth == null ? "–" : `${u.growth > 0 ? "+" : ""}${Math.round(u.growth)}%`} detail="Last 7 days vs. the 7 before" divider />
          <Metric label="DAU / WAU / MAU" value={`${one(u.dau)} / ${one(u.wau)} / ${one(u.mau)}`} detail="Per day, week, month" divider />
        </div>
      </ViewCard>
      <ViewCard title="Engagement">
        <div className={s.metrics}>
          <Metric label="Stickiness" value={pctText(u.stickiness)} detail="DAU / MAU" />
          <Metric label="Queries per user" value={one(u.queriesPerUser)} detail={`${n0(u.queries)} queries in total`} divider />
          <Metric label="Queries per session" value={one(u.queriesPerSession)} detail={plural(u.sessions, "session")} divider />
          <Metric label="Sessions per user" value={one(u.sessionsPerUser)} divider />
          <Metric label="Usage frequency" value={`${one(u.daysPerWeek)} days`} detail="Active days per week used" divider />
        </div>
      </ViewCard>
      <ViewCard title="Loyalty">
        <div className={s.metrics}>
          <Metric label="Repeat usage" value={pctText(u.repeat)} detail="Users with more than one session" />
          <Metric label="Power users" value={pctText(u.power)} detail={`${POWER_SESSIONS}+ sessions per 30 days`} divider />
          <Metric label="Retention" value={u.retention == null ? "–" : pctText(u.retention)} detail="Came back in the second half" divider />
        </div>
      </ViewCard>
      <div className={s.cols}>
        <ViewCard title="Daily active users">
          <div className={s.days} role="img" aria-label={`Daily active users, at most ${maxDay}`}>
            {u.daily.map((d) => (
              <Tooltip key={d.day} content={`${shortDate(d.day)}: ${plural(d.n, "user")}`} relationship="description" withArrow positioning="above">
                <i className={mergeClasses(s.day, !d.n && s.dayZero)} style={{ height: d.n ? `${Math.max(4, (100 * d.n) / maxDay)}%` : "2px" }} />
              </Tooltip>
            ))}
          </div>
          <div className={s.axis}><span>{shortDate(u.from)}</span><span>{shortDate(v.period.until)}</span></div>
        </ViewCard>
        <ViewCard title="New users per week">
          <Meter rows={u.recentWeeks.map((w): [string, number] => [`Week of ${shortDate(w.start)}`, w.n])} total={u.users} color={() => CHART[2]} counts scale="max" noun="new user" />
        </ViewCard>
      </div>
    </div>
  );
}