import { tokens } from "@fluentui/react-components";
import { isEngaged, type ConversationDigest, type Turn } from "../models/AgentAnalysis";
import { DAY, channelName, percentile, percentileSorted } from "./format";

export type Outcome = "fail" | "consent" | "slow" | "engaged" | "greeting";

/** Errors are red; slow is a warning amber, never red. */
export const ERROR_COLOR = tokens.colorStatusDangerForeground1, SLOW_COLOR = tokens.colorPaletteMarigoldForeground1;

export const OUTCOMES: { key: Outcome; label: string; filter: Filter; color: string }[] = [
  { key: "fail", label: "Failed", filter: "fail", color: ERROR_COLOR },
  { key: "consent", label: "Waited for consent", filter: "consent", color: "#CA5010" },
  { key: "slow", label: "Slow", filter: "slow", color: SLOW_COLOR },
  { key: "engaged", label: "No issues", filter: "clean", color: "#637CEF" },
  { key: "greeting", label: "Greeting only", filter: "greeting", color: "#C7C7C7" },
];
export const OUTCOME = Object.fromEntries(OUTCOMES.map((o) => [o.key, o])) as Record<Outcome, (typeof OUTCOMES)[number]>;

/** A reply or step at least this long keeps the user waiting. */
export const SLOW_MS = 30_000;

/** A reply whose steps (tools, searches, topics, connected agents) ran for under half the wait, so the agent itself spent it planning and writing. */
export const isAgentBound = (t: Turn) => t.ms != null && t.stepMs != null && t.stepMs < t.ms / 2;

export const isSlow = (c: ConversationDigest) =>
  c.userMsgs > 0 && (c.replyMs.some((x) => x >= SLOW_MS) || c.path.some((p) => p.status !== "topic" && (p.ms ?? 0) >= SLOW_MS));

/**
 * A run started by a trigger rather than a person: no one types its messages or waits for its replies. The autonomous
 * channel alone doesn't say so: flows and Kit test automation that call the agent through the Copilot Studio connector
 * arrive there too, with real prompts and someone waiting. A trigger run either sends no message at all or sends the
 * trigger's data as a structured payload ({...}).
 */
export const isAutonomous = (c: ConversationDigest) =>
  /autonomous/i.test(c.channel ?? "") && (c.userMsgs === 0 || /^\s*[{[]/.test(c.turns?.[0]?.text ?? ""));

/** A person's conversation whose typical reply took over 10 seconds. */
export const isSlowMedian = (c: ConversationDigest) =>
  c.userMsgs > 0 && !isAutonomous(c) && (percentile(c.replyMs, 50) ?? 0) > 10_000;

export const outcomeOf = (c: ConversationDigest): Outcome =>
  c.toolFailure ? "fail" : c.consent ? "consent" : isSlow(c) ? "slow" : c.userMsgs ? "engaged" : "greeting";

/** Same prompt regardless of case, spacing and trailing punctuation. */
export const promptKey = (t: string) => t.toLowerCase().replace(/\s+/g, " ").replace(/[\s?.!]+$/, "").trim();

/** The full conversation id; transcript names are `<conversationId>_<botId>`. */
export const conversationIdOf = (c: ConversationDigest) => c.transcriptName?.replace(/_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "") || c.id;

/** A step that started with no later result for the same name. Agentic traces often omit result events, so they're skipped. */
export const isUnfinished = (c: ConversationDigest, name: string) =>
  c.engine !== "agentic" && c.path.some((p, i) => p.name === name && p.status === "started" && !c.path.slice(i + 1).some((q) => q.name === name && q.status !== "started"));

/** Conversations with fewer turns are left out: a message and its reply are 2 turns. */
export const MIN_TURNS = 2;
/** Turns: messages from the user and from the agent, as Copilot Studio counts them (SessionInfo.turnCount). */
export const turnsOf = (c: ConversationDigest) => c.userMsgs + c.botMsgs;

export type SessionKind = "resolved" | "escalated" | "abandoned" | "unengaged" | "open";

/** Copilot Studio's session outcome, with escalation taking precedence. */
export function sessionOf(c: ConversationDigest): SessionKind {
  const o = c.session?.outcome;
  if (c.escalated) return "escalated";
  if (o === "Abandoned") return "abandoned";
  if (c.session?.type === "Unengaged") return "unengaged";
  if (o === "Resolved") return "resolved";
  return "open";
}

const SESSION_LABEL: Record<SessionKind, string> = { resolved: "Resolved", escalated: "Escalated", abandoned: "Abandoned", unengaged: "Unengaged", open: "No outcome" };

export type Source = "tool" | "knowledge" | "agent" | "skill";

export const sourceOf = (kind: string | null): Source =>
  kind === "knowledge" || kind === "search" ? "knowledge" : kind === "agent" ? "agent" : kind === "skill" ? "skill" : "tool";

export const SOURCE: Record<Source, { label: string; color: string }> = {
  tool: { label: "Tool", color: "#6B76D9" },
  knowledge: { label: "Knowledge", color: "#0F8A7E" },
  agent: { label: "Agent", color: "#8A55C9" },
  skill: { label: "Skill", color: "#C0508A" },
};

export type Filter = string;

export const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "fail", label: "Failed" },
  { key: "consent", label: "Consent wait" },
  { key: "slow", label: "Slow" },
  { key: "mismatch", label: "Marked unengaged" },
  { key: "clean", label: "No issues" },
  { key: "greeting", label: "Greeting only" },
  { key: "design", label: "Test pane" },
  { key: "published", label: "Published channels" },
];

export function filterLabel(f: Filter): string {
  const known = FILTERS.find((x) => x.key === f);
  if (known) return known.label;
  if (f.startsWith("tool:")) return `${f.slice(5)} failed`;
  if (f.startsWith("err:")) { const [t, e] = f.slice(4).split("|"); return t === "Agent" ? e : `${t}: ${e}`; }
  if (f.startsWith("unfinished:")) return `${f.slice(11)} never returned`;
  if (f.startsWith("uses:")) return `Uses ${f.slice(5)}`;
  if (f.startsWith("slowstep:")) return `${f.slice(9)} slow`;
  if (f.startsWith("topic:")) return `Topic: ${f.slice(6).split("|").join(", ")}`;
  if (f.startsWith("channel:")) return f.slice(8);
  if (f.startsWith("hours:")) { const [d, h] = f.slice(6).split(",").map(Number); return `${WEEKDAYS[d]}, ${HOUR_BLOCKS[h]}`; }
  if (f.startsWith("session:")) return SESSION_LABEL[f.slice(8) as SessionKind] ?? f.slice(8);
  if (f.startsWith("prompt:")) return `Asked "${f.slice(7)}"`;
  if (f.startsWith("unrec:")) return `Unrecognized "${f.slice(6)}"`;
  if (f.startsWith("ambig:")) return `Ambiguous "${f.slice(6)}"`;
  if (f === "dislike") return "Disliked";
  if (f === "feedback") return "Has feedback";
  if (f === "unrecognized") return "Unrecognized";
  if (f === "ambiguous") return "Ambiguous";
  if (f === "noanswer") return "Knowledge found nothing";
  if (f === "any") return "All conversations";
  if (f === "slowreply") return "Slow replies";
  if (f === "slowmedian") return "Typical reply over 10 s";
  return "Custom";
}

export function matches(c: ConversationDigest, f: Filter): boolean {
  switch (f) {
    case "all": case "any": return true;
    case "slowreply": return c.replyMs.some((x) => x >= SLOW_MS);
    case "slowmedian": return isSlowMedian(c);
    case "fail": return c.toolFailure;
    case "consent": return c.consent;
    case "engaged": return c.userMsgs > 0;
    case "greeting": return !c.userMsgs;
    case "slow": return outcomeOf(c) === "slow";
    case "clean": return outcomeOf(c) === "engaged";
    case "mismatch": return c.userMsgs > 0 && c.session?.type === "Unengaged";
    case "design": return c.design;
    case "published": return !c.design;
    case "dislike": return (c.feedback ?? []).some((x) => x.reaction === "dislike");
    case "feedback": return (c.feedback ?? []).length > 0;
    case "unrecognized": return (c.turns ?? []).some((t) => t.unrecognized);
    case "ambiguous": return (c.ambiguous ?? []).length > 0;
    case "noanswer": return (c.turns ?? []).some((t) => t.noAnswer);
  }
  if (f.startsWith("session:")) return sessionOf(c) === f.slice(8);
  if (f.startsWith("prompt:")) return (c.turns ?? []).some((t) => promptKey(t.text) === f.slice(7));
  if (f.startsWith("unrec:")) return (c.turns ?? []).some((t) => t.unrecognized && promptKey(t.text) === f.slice(6));
  if (f.startsWith("ambig:")) return (c.ambiguous ?? []).some((a) => promptKey(a.utterance) === f.slice(6));
  if (f.startsWith("tool:")) return c.failures.some((x) => x.tool === f.slice(5));
  if (f.startsWith("err:")) { const [t, e] = f.slice(4).split("|"); return c.failures.some((x) => x.tool === t && x.error === e); }
  if (f.startsWith("unfinished:")) { const n = f.slice(11); return isUnfinished(c, n); }
  if (f.startsWith("uses:")) return c.path.some((x) => x.name === f.slice(5));
  if (f.startsWith("slowstep:")) return c.path.some((x) => x.name === f.slice(9) && (x.ms ?? 0) >= SLOW_MS);
  if (f.startsWith("topic:")) return f.slice(6).split("|").some((t) => c.topics.includes(t));
  if (f.startsWith("channel:")) return channelName(c.channel, c.design) === f.slice(8);
  if (f.startsWith("hours:")) { const [d, h] = f.slice(6).split(",").map(Number); const t = new Date(c.start); return t.getDay() === d && Math.floor(t.getHours() / 3) === h; }
  return true;
}

export interface ToolStat {
  name: string;
  kind: string | null;
  source: Source;
  calls: number;
  failed: number;
  /** Calls that took at least SLOW_MS. */
  slow: number;
  /** Calls that started and never returned. */
  open: number;
  /** Failed calls that were logged as Completed. */
  hidden: number;
  convs: number;
  rate: number;
  p50: number | null;
  p95: number | null;
  errors: [string, number][];
}

export function toolStats(cs: ConversationDigest[]): ToolStat[] {
  const m = new Map<string, { name: string; kind: string | null; calls: number; failed: number; slow: number; open: number; hidden: number; convs: Set<string>; dur: number[]; errors: Record<string, number> }>();
  for (const c of cs)
    for (const p of c.path) {
      if (p.status === "topic") continue;
      const t = m.get(p.name) ?? { name: p.name, kind: p.kind, calls: 0, failed: 0, slow: 0, open: 0, hidden: 0, convs: new Set<string>(), dur: [], errors: {} };
      t.calls++;
      t.convs.add(c.id);
      if (p.status === "failed") t.failed++;
      else if (p.status === "started") t.open++;
      else if ((p.ms ?? 0) >= SLOW_MS) t.slow++;
      if (p.ms != null) t.dur.push(p.ms);
      t.kind = t.kind ?? p.kind;
      m.set(p.name, t);
    }
  for (const c of cs)
    for (const f of c.failures) {
      const t = m.get(f.tool);
      if (t) {
        t.errors[f.error] = (t.errors[f.error] ?? 0) + 1;
        if (f.hidden) t.hidden++;
      }
    }
  return [...m.values()]
    .map((t) => {
      const sorted = t.dur.length ? [...t.dur].sort((a, b) => a - b) : [];
      return {
        name: t.name,
        kind: t.kind,
        source: sourceOf(t.kind),
        calls: t.calls,
        failed: t.failed,
        slow: t.slow,
        open: t.open,
        hidden: Math.min(t.hidden, t.failed),
        convs: t.convs.size,
        rate: t.calls ? t.failed / t.calls : 0,
        p50: percentileSorted(sorted, 50),
        p95: percentileSorted(sorted, 95),
        errors: Object.entries(t.errors).sort((a, b) => b[1] - a[1]),
      };
    })
    .sort((a, b) => b.failed - a.failed || b.calls - a.calls);
}

export function countBy(cs: ConversationDigest[], f: (c: ConversationDigest) => string[]): [string, number][] {
  const m: Record<string, number> = {};
  cs.forEach((c) => f(c).forEach((k) => (m[k] = (m[k] ?? 0) + 1)));
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

export interface Bin {
  t0: number;
  t1: number;
  counts: Record<Outcome, number>;
  n: number;
}

export function bins(cs: ConversationDigest[]): { list: Bin[]; size: number; unit: string } {
  if (!cs.length) return { list: [], size: 0, unit: "" };
  const t = new Array<number>(cs.length);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < cs.length; i++) {
    const v = Date.parse(cs[i].start);
    t[i] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const sizes: [number, string][] = [[60e3, "minute"], [300e3, "5 minutes"], [900e3, "15 minutes"], [3600e3, "hour"], [6 * 3600e3, "6 hours"], [DAY, "day"], [7 * DAY, "week"]];
  const [size, unit] = sizes.find(([s]) => (hi - lo) / s <= 36) ?? sizes[sizes.length - 1];
  // Bins line up with local clock time, and days and weeks step by calendar, so labels match the local day.
  const edges: number[] = [];
  if (size >= DAY) {
    const d = new Date(lo);
    d.setHours(0, 0, 0, 0);
    if (size > DAY) d.setDate(d.getDate() - d.getDay());
    do { edges.push(d.getTime()); d.setDate(d.getDate() + size / DAY); } while (edges[edges.length - 1] <= hi);
  } else {
    const off = new Date(lo).getTimezoneOffset() * 60e3;
    const start = Math.floor((lo - off) / size) * size + off;
    for (let edge = start; edge <= hi + size; edge += size) { edges.push(edge); if (edge > hi) break; }
  }
  const list: Bin[] = edges.slice(0, -1).map((t0, i) => ({ t0, t1: edges[i + 1], counts: { fail: 0, consent: 0, slow: 0, engaged: 0, greeting: 0 }, n: 0 }));
  for (let idx = 0; idx < cs.length; idx++) {
    const t0 = t[idx];
    let i = Math.min(list.length - 1, Math.max(0, Math.floor((t0 - list[0].t0) / size)));
    while (i > 0 && t0 < list[i].t0) i--;
    while (i < list.length - 1 && t0 >= list[i].t1) i++;
    const b = list[i];
    b.counts[outcomeOf(cs[idx])]++;
    b.n++;
  }
  return { list, size, unit };
}

export function outcomeCounts(cs: ConversationDigest[]): Record<Outcome, number> {
  const n: Record<Outcome, number> = { fail: 0, consent: 0, slow: 0, engaged: 0, greeting: 0 };
  cs.forEach((c) => n[outcomeOf(c)]++);
  return n;
}

export const channels = (cs: ConversationDigest[]) => countBy(cs, (c) => [channelName(c.channel, c.design)]);

/** Share of conversations reaching at least k user messages. */
export const reach = (cs: ConversationDigest[]) =>
  [1, 2, 3, 4, 5].map((k) => ({ k, label: k === 5 ? "5+" : String(k), n: cs.filter((c) => c.userMsgs >= k).length }));

export interface FlowNode { id: string; name: string; column: number; source?: Source; outcome?: Outcome; count: number; failed: number; seqs: number[] }
export interface FlowLink { source: number; target: number; value: number; outcome: Outcome; seqs: number[] }

/**
 * Steps in order (first three distinct tools, knowledge searches or agents),
 * then how the conversation ended. Less common steps in each column fold into "Other steps".
 */
export function flow(cs: ConversationDigest[], onlyFailures = false, columns = 3, topN = 5) {
  const withTools = cs.filter((c) => c.path.some((p) => p.status !== "topic"));
  const seqs = withTools
    .map((c) => {
      const s: { name: string; kind: string | null; failed: boolean }[] = [];
      for (const p of c.path) {
        if (p.status === "topic") continue;
        const last = s[s.length - 1];
        if (last?.name === p.name) last.failed ||= p.status === "failed";
        else s.push({ name: p.name, kind: p.kind, failed: p.status === "failed" });
      }
      return { s: s.slice(0, columns), o: outcomeOf(c) };
    })
    .filter((q) => !onlyFailures || q.o === "fail");
  const tops = Array.from({ length: columns }, (_, i) => {
    const m: Record<string, number> = {};
    seqs.forEach((q) => q.s[i] && (m[q.s[i].name] = (m[q.s[i].name] ?? 0) + 1));
    return new Set(Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, topN).map(([k]) => k));
  });
  const nodes: FlowNode[] = [];
  const idx = new Map<string, number>();
  const node = (q: number, column: number, name: string, extra: { source?: Source; outcome?: Outcome; failed?: boolean }) => {
    const id = `${column}|${name}`;
    let i = idx.get(id);
    if (i == null) { i = nodes.length; idx.set(id, i); nodes.push({ id, name, column, source: extra.source, outcome: extra.outcome, count: 0, failed: 0, seqs: [] }); }
    nodes[i].count++;
    nodes[i].seqs.push(q);
    if (extra.failed) nodes[i].failed++;
    return i;
  };
  const links = new Map<string, FlowLink>();
  seqs.forEach((q, qi) => {
    const hops = q.s.map((st, i) => tops[i].has(st.name)
      ? node(qi, i, st.name, { source: sourceOf(st.kind), failed: st.failed })
      : node(qi, i, "Other steps", { failed: st.failed }));
    hops.push(node(qi, columns, OUTCOME[q.o].label, { outcome: q.o }));
    for (let j = 0; j < hops.length - 1; j++) {
      const k = `${hops[j]}>${hops[j + 1]}>${q.o}`;
      const l = links.get(k) ?? { source: hops[j], target: hops[j + 1], value: 0, outcome: q.o, seqs: [] };
      l.value++;
      l.seqs.push(qi);
      links.set(k, l);
    }
  });
  return { nodes, links: [...links.values()], columns, conversations: seqs.length, withoutTools: cs.length - withTools.length };
}
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const HOUR_BLOCKS = ["12–3 AM", "3–6 AM", "6–9 AM", "9 AM–12", "12–3 PM", "3–6 PM", "6–9 PM", "9 PM–12"];

/** Conversations by weekday and 3-hour block (local time). */
export function heat(cs: ConversationDigest[]) {
  const grid = Array.from({ length: 7 }, () => new Array<number>(8).fill(0));
  cs.forEach((c) => { const d = new Date(c.start); grid[d.getDay()][Math.floor(d.getHours() / 3)]++; });
  return grid;
}

export function toCsv(list: ConversationDigest[]): string {
  const head = ["conversation", "started", "engine", "channel", "test_pane", "user_msgs", "bot_msgs", "duration_s", "median_reply_ms", "tool_failures", "consent_wait", "platform_engaged"];
  const rows = list.map((c) =>
    [c.id, c.start, c.engine, c.channel ?? "", c.design, c.userMsgs, c.botMsgs, c.durationSec ?? "", percentile(c.replyMs, 50) ?? "", c.failures.length, c.consent, isEngaged(c)]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
  return [head.join(","), ...rows].join("\n");
}
