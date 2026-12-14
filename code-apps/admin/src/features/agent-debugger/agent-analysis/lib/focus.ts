// Aggregations for the focus areas: errors, latency, feedback, session outcomes, prompts, ambiguous and unrecognized utterances.
import type { ConversationDigest, Turn, Unrecognized } from "../models/AgentAnalysis";
import { SLOW_COLOR, SLOW_MS, promptKey, sessionOf, type SessionKind } from "./analysis";
import { percentile, percentileSorted } from "./format";

export { promptKey, sessionOf, type SessionKind } from "./analysis";

/** Real typed text; skips empty messages and "(card)" placeholders. */
export const isPrompt = (t: Turn) => !!t.text && !t.text.startsWith("(");

/** Built-in small-talk topics; their prompts ("hi", "thanks") say nothing about the agent. */
const TRIVIAL = new Set(["greeting", "goodbye", "thankyou", "startover", "conversationstart", "endofconversation", "resetconversation"]);
export const isTrivialTopic = (topic: string | null | undefined) => !!topic && TRIVIAL.has(topic.toLowerCase().replace(/[^a-z]/g, ""));
/** A prompt worth listing: typed text that didn't land in a small-talk topic. */
export const isRealPrompt = (t: Turn) => isPrompt(t) && !isTrivialTopic(t.topic);

// ---- Sessions

export const SESSION: { key: SessionKind; label: string; color: string }[] = [
  { key: "resolved", label: "Resolved", color: "#0F8A7E" },
  { key: "escalated", label: "Escalated", color: "#8A55C9" },
  { key: "abandoned", label: "Abandoned", color: "#C02D56" },
  { key: "unengaged", label: "Unengaged", color: "#A0A0A0" },
  { key: "open", label: "No outcome", color: "#637CEF" },
];

const REASONS: Record<string, string> = {
  UserExit: "User left",
  AgentTransferFromQuestionMaxAttempts: "Too many retries",
  AgentTransferRequestedByUser: "User asked for a person",
  AgentTransferConfiguredByAuthor: "Topic transferred",
  UserError: "User error",
  SystemError: "System error",
  NoError: "No error",
  Resolved: "Confirmed resolved",
  ResolvedImplied: "Implied resolved",
};
export const reasonLabel = (r: string | null) => (r ? REASONS[r] ?? r.replace(/([a-z])([A-Z])/g, "$1 $2") : "Unknown");

/** The last thing that ran before the user left: last topic or step of the last message. */
export const lastStop = (c: ConversationDigest) =>
  [...(c.turns ?? [])].reverse().find((t) => t.topic)?.topic ?? [...c.path].reverse().find((p) => p.status !== "topic")?.name ?? "Before any topic";

/** Copilot Studio's Escalate system topic; it runs when someone asks for a person. */
const ESCALATE = /^escalate$/i;

/**
 * The topic an escalated session was in when it escalated: the last topic before the Escalate topic ran, or the last one
 * when a topic handed off itself. Null when no topic ran before it.
 */
export const whereEscalated = (c: ConversationDigest): string | null => {
  // A turn's topic may be a plan step (a tool or knowledge search); only names recorded as topics count.
  const isTopic = new Set([...c.topics, ...c.path.filter((p) => p.status === "topic").map((p) => p.name.replace(/^Topic: /, ""))]);
  const turns = c.turns ?? [];
  const at = turns.findIndex((t) => t.topic && ESCALATE.test(t.topic));
  const before = (at < 0 ? turns : turns.slice(0, at)).filter((t) => t.topic && isTopic.has(t.topic) && !ESCALATE.test(t.topic));
  return before.length ? before[before.length - 1].topic! : null;
};

// ---- Prompts

export interface PromptStat {
  key: string;
  text: string;
  count: number;
  convs: string[];
  medianMs: number | null;
  unrecognized: number;
  noAnswer: number;
  /** Conversations where knowledge found nothing for this prompt, and the latest of them. */
  noAnswerConvs: string[];
  noAnswerLast: string;
  failed: number;
  disliked: number;
  topics: [string, number][];
  last: string;
}

export function promptStats(cs: ConversationDigest[]): PromptStat[] {
  type Acc = { texts: Map<string, number>; count: number; convs: Set<string>; ms: number[]; un: number; na: number; naConvs: Set<string>; naLast: string; f: number; d: number; topics: Map<string, number>; last: string };
  const m = new Map<string, Acc>();
  for (const c of cs) {
    const disliked = new Set((c.feedback ?? []).filter((f) => f.reaction === "dislike").map((f) => promptKey(f.prompt)));
    for (const t of c.turns ?? []) {
      if (!isRealPrompt(t)) continue;
      const k = promptKey(t.text);
      const p: Acc = m.get(k) ?? { texts: new Map(), count: 0, convs: new Set(), ms: [], un: 0, na: 0, naConvs: new Set(), naLast: "", f: 0, d: 0, topics: new Map(), last: c.start };
      p.texts.set(t.text, (p.texts.get(t.text) ?? 0) + 1);
      p.count++;
      p.convs.add(c.id);
      if (t.ms != null) p.ms.push(t.ms);
      if (t.unrecognized) p.un++;
      if (t.noAnswer) { p.na++; p.naConvs.add(c.id); if (c.start > p.naLast) p.naLast = c.start; }
      if (t.failed) p.f++;
      if (disliked.has(k)) p.d++;
      if (t.topic) p.topics.set(t.topic, (p.topics.get(t.topic) ?? 0) + 1);
      if (c.start > p.last) p.last = c.start;
      m.set(k, p);
    }
  }
  return [...m].map(([key, p]) => ({
    key,
    text: [...p.texts].sort((a, b) => b[1] - a[1])[0][0],
    count: p.count,
    convs: [...p.convs],
    medianMs: percentile(p.ms, 50),
    unrecognized: p.un,
    noAnswer: p.na,
    noAnswerConvs: [...p.naConvs],
    noAnswerLast: p.naLast,
    failed: p.f,
    disliked: p.d,
    topics: [...p.topics].sort((a, b) => b[1] - a[1]),
    last: p.last,
  })).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
}

// ---- Unrecognized

export interface UnrecognizedStat { key: string; text: string; count: number; convs: string[]; how: [Unrecognized, number][]; last: string; reply: string | null }

export function unrecognizedStats(cs: ConversationDigest[]): UnrecognizedStat[] {
  const m = new Map<string, { text: string; count: number; convs: Set<string>; how: Map<Unrecognized, number>; last: string; reply: string | null }>();
  for (const c of cs)
    for (const t of c.turns ?? []) {
      if (!t.unrecognized || !t.text) continue;
      const k = promptKey(t.text);
      const u = m.get(k) ?? { text: t.text, count: 0, convs: new Set(), how: new Map(), last: "", reply: null };
      u.count++;
      u.convs.add(c.id);
      u.how.set(t.unrecognized, (u.how.get(t.unrecognized) ?? 0) + 1);
      if (c.start >= u.last) { u.last = c.start; u.reply = t.reply ?? u.reply; }
      m.set(k, u);
    }
  return [...m].map(([key, u]) => ({ key, text: u.text, count: u.count, convs: [...u.convs], how: [...u.how].sort((a, b) => b[1] - a[1]), last: u.last, reply: u.reply }))
    .sort((a, b) => b.count - a.count);
}

// ---- Ambiguous

export interface AmbiguityStat { key: string; utterance: string; count: number; options: string[]; picked: [string, number][]; convs: string[] }

export function ambiguityStats(cs: ConversationDigest[]): AmbiguityStat[] {
  const m = new Map<string, { utterance: string; count: number; options: Set<string>; picked: Map<string, number>; convs: Set<string> }>();
  for (const c of cs)
    for (const a of c.ambiguous ?? []) {
      const k = promptKey(a.utterance);
      const x = m.get(k) ?? { utterance: a.utterance, count: 0, options: new Set(), picked: new Map(), convs: new Set() };
      x.count++;
      x.convs.add(c.id);
      a.options.forEach((o) => x.options.add(o));
      const p = a.picked ?? "Nothing picked";
      x.picked.set(p, (x.picked.get(p) ?? 0) + 1);
      m.set(k, x);
    }
  return [...m].map(([key, x]) => ({ key, utterance: x.utterance, count: x.count, options: [...x.options], picked: [...x.picked].sort((a, b) => b[1] - a[1]), convs: [...x.convs] }))
    .sort((a, b) => b.count - a.count);
}

// ---- Errors

export interface ErrorGroup { tool: string; error: string; count: number; convs: string[]; message: string | null; last: string }

export function errorGroups(cs: ConversationDigest[]): ErrorGroup[] {
  const m = new Map<string, { tool: string; error: string; count: number; convs: Set<string>; messages: Map<string, number>; last: string }>();
  for (const c of cs)
    for (const f of c.failures) {
      const k = `${f.tool}|${f.error}`;
      const g = m.get(k) ?? { tool: f.tool, error: f.error, count: 0, convs: new Set(), messages: new Map(), last: c.start };
      g.count++;
      g.convs.add(c.id);
      if (f.message) g.messages.set(f.message, (g.messages.get(f.message) ?? 0) + 1);
      if (c.start > g.last) g.last = c.start;
      m.set(k, g);
    }
  return [...m.values()].map((g) => ({
    tool: g.tool, error: g.error, count: g.count, convs: [...g.convs], last: g.last,
    message: [...g.messages].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
  })).sort((a, b) => b.convs.length - a.convs.length || b.count - a.count);
}

/** Conversations per day, and how many of them failed. */
export function daily(cs: ConversationDigest[], bad: (c: ConversationDigest) => boolean) {
  const m = new Map<string, { day: string; n: number; bad: number }>();
  for (const c of cs) {
    const day = c.start.slice(0, 10);
    const d = m.get(day) ?? { day, n: 0, bad: 0 };
    d.n++;
    if (bad(c)) d.bad++;
    m.set(day, d);
  }
  return [...m.values()].sort((a, b) => a.day.localeCompare(b.day));
}

// ---- Latency

export const LATENCY_BUCKETS: { label: string; max: number; color: string }[] = [
  { label: "< 2 s", max: 2_000, color: "#0F8A7E" },
  { label: "2–5 s", max: 5_000, color: "#4FA58F" },
  { label: "5–10 s", max: 10_000, color: "#637CEF" },
  { label: "10–30 s", max: SLOW_MS, color: "#9AA9F2" },
  { label: "30–60 s", max: 60_000, color: SLOW_COLOR },
  { label: "60 s +", max: Infinity, color: "#CA5010" },
];

export interface SlowTurn { conv: string; start: string; text: string; ms: number; topic: string | null }

export function latency(cs: ConversationDigest[]) {
  const all: number[] = [];
  const slow: SlowTurn[] = [];
  const bucketCounts = new Array<number>(LATENCY_BUCKETS.length).fill(0);
  let over = 0;
  for (const c of cs) {
    for (const x of c.replyMs) {
      all.push(x);
      if (x >= SLOW_MS) over++;
      for (let i = 0; i < LATENCY_BUCKETS.length; i++) {
        if (x < LATENCY_BUCKETS[i].max) { bucketCounts[i]++; break; }
      }
    }
    for (const t of c.turns ?? []) if (t.ms != null && !isTrivialTopic(t.topic)) slow.push({ conv: c.id, start: c.start, text: t.text || "(no text)", ms: t.ms, topic: t.topic });
  }
  all.sort((a, b) => a - b);
  const buckets = LATENCY_BUCKETS.map((b, i) => ({ ...b, n: bucketCounts[i] }));
  return {
    replies: all.length,
    p50: percentileSorted(all, 50),
    p90: percentileSorted(all, 90),
    p95: percentileSorted(all, 95),
    over,
    buckets,
    slowest: slow.sort((a, b) => b.ms - a.ms).slice(0, 15),
  };
}

// ---- Feedback

export function feedbackStats(cs: ConversationDigest[]) {
  const items = cs.flatMap((c) => (c.feedback ?? []).map((f) => ({ ...f, conv: c.id, start: c.start })))
    .sort((a, b) => (a.reaction === b.reaction ? b.start.localeCompare(a.start) : a.reaction === "dislike" ? -1 : 1));
  const csat = cs.map((c) => c.csat).filter((x): x is number => x != null);
  return {
    items,
    likes: items.filter((f) => f.reaction === "like").length,
    dislikes: items.filter((f) => f.reaction === "dislike").length,
    csat: csat.length ? csat.reduce((a, b) => a + b, 0) / csat.length : null,
    csatN: csat.length,
  };
}

/** Badge counts for the focus tabs. */
export function focusCounts(all: ConversationDigest[], visible: ConversationDigest[]) {
  let unrec = 0, amb = 0, dislikes = 0, slow = 0;
  const uniq = new Set<string>();
  for (const c of visible) {
    for (const t of c.turns ?? []) {
      if (t.unrecognized) unrec++;
      if (isRealPrompt(t)) uniq.add(promptKey(t.text));
    }
    amb += (c.ambiguous ?? []).length;
    slow += c.replyMs.filter((x) => x >= SLOW_MS).length;
  }
  for (const c of all) dislikes += (c.feedback ?? []).filter((f) => f.reaction === "dislike").length;
  const ended = all.filter((c) => { const k = sessionOf(c); return k === "abandoned" || k === "escalated"; }).length;
  return {
    errors: visible.filter((c) => c.failures.length).length,
    latency: slow,
    feedback: dislikes,
    sessions: ended,
    prompts: uniq.size,
    ambiguous: amb,
    unrecognized: unrec,
  };
}
