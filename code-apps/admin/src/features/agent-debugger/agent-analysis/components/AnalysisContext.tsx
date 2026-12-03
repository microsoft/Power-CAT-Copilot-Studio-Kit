import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ConversationDigest } from "../models/AgentAnalysis";
import { MIN_TURNS, filterLabel, toolStats, turnsOf, type Filter, type ToolStat } from "../lib/analysis";
import { caveats, diagnose, type Issue, type Stage } from "../lib/diagnose";
import { gridCounts, type GridCounts } from "../lib/counts";
import { useQueryClient } from "@tanstack/react-query";
import { agentKeys, useAgentScan, useAllEnvironments, useEnvironments, type AgentScan, type Period } from "../hooks/useAgentAnalysis";
import { agentAnalysisService } from "../services/AgentAnalysisService";
import { lastEnvironment, preferredEnvironment, rememberEnvironment } from "../services/AgentAnalysisService";

export type TabKey = "diagnose" | "errors" | "latency" | "feedback" | "sessions" | "prompts" | "ambiguous" | "unrecognized"
  | "usage" | "users" | "tools" | "knowledge" | "agents" | "skills" | "conversations" | "topics";
export type Scope = "conversation" | "agent";
/** Top navigation: the agents grid, one agent's analysis, or settings. */
export type Screen = "agents" | "analysis" | "settings";

/** Days from start to end, inclusive, both at local midnight. */
export interface DateRange { start: Date; end: Date }
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** The last 90 days, ending today. */
export function defaultRange(): DateRange {
  const end = midnight(new Date());
  return { start: new Date(end.getFullYear(), end.getMonth(), end.getDate() - 89), end };
}
/** Start at 00:00 and end at 23:59:59.999 local time, as ISO. */
export const periodOf = (r: DateRange): Period => ({
  since: midnight(r.start).toISOString(),
  until: new Date(r.end.getFullYear(), r.end.getMonth(), r.end.getDate(), 23, 59, 59, 999).toISOString(),
});
/** The local days a period covers. */
export const rangeOf = (p: Period): DateRange => ({ start: midnight(new Date(p.since)), end: midnight(new Date(p.until)) });

export const TAB_LABEL: Record<TabKey, string> = {
  diagnose: "Summary", errors: "Errors", latency: "Latency", feedback: "Feedback", sessions: "Sessions", prompts: "Prompts",
  ambiguous: "Ambiguous", unrecognized: "Fallbacks",
  conversations: "Conversations", tools: "Tools", knowledge: "Knowledge", agents: "Agents", skills: "Skills", topics: "Topics", usage: "General", users: "Users",
};

/** Everything that decides what the user is looking at. Going back restores one of these. */
export interface Place {
  scope: Scope;
  tab: TabKey;
  filter: Filter;
  bin: [number, number] | null;
  stage: Stage | null;
  issueId: string | null;
  conversationId: string | null;
  toolName: string | null;
  workspaceId: string | null;
}

export interface Crumb { place: Place; label: string; /** Pushed by a jump (a link that changes the page), not a tab click. */ jump: boolean }

export const pageKeyOf = (p: Place) => `${p.scope}|${p.tab}|${p.filter}|${p.bin?.[0] ?? ""}|${p.scope === "conversation" ? "ws" : ""}`;
export const hasDrawer = (p: Place) => !!(p.conversationId || p.toolName);

const HOME: Place = { scope: "agent", tab: "usage", filter: "all", bin: null, stage: null, issueId: null, conversationId: null, toolName: null, workspaceId: null };

interface AnalysisView extends Place {
  environment: string;
  agent: string | null;
  screen: Screen;
  range: DateRange;
  period: Period;
  hideGreeting: boolean;
  /** Skip test-pane (design mode) conversations. */
  prodOnly: boolean;
  scan: AgentScan;
  /** Conversations read but left out: too few turns, or test-pane when prodOnly. */
  skipped: { short: number; test: number };
  /** Every analyzed conversation. */
  all: ConversationDigest[];
  /** Analyzed conversations minus greeting-only ones when hidden. */
  visible: ConversationDigest[];
  tools: ToolStat[];
  issues: Issue[];
  /** The agents grid's counts for this analysis (see gridCounts). */
  counts: GridCounts;
  caveats: string[];
  /** Fix steps ticked off, per issue. */
  done: Record<string, number[]>;
  /** Places the user can go back to, oldest first. */
  trail: Crumb[];
  /** Changes whenever the page (not a drawer) changes, to key the enter transition. */
  pageKey: string;
  /** Label of the current page, ignoring drawers. */
  here: string;
  back: () => void;
  /** Returns to trail[index], dropping everything after it. */
  backTo: (index: number) => void;
  setStage: (s: Stage | null) => void;
  setIssueId: (id: string | null) => void;
  toggleStep: (issue: string, step: number) => void;
  setEnvironment: (id: string) => void;
  setAgent: (a: string | null) => void;
  setScreen: (s: Screen) => void;
  openAnalysis: (agent: string, range: DateRange) => void;
  /** Picks the agent and period, opens its analysis and starts reading. */
  analyze: (agent: string, range: DateRange) => void;
  setHideGreeting: (v: boolean) => void;
  setProdOnly: (v: boolean) => void;
  setScope: (s: Scope) => void;
  setTab: (t: TabKey) => void;
  /** Filters the conversation list and switches to it. */
  showConversations: (f: Filter, bin?: [number, number] | null) => void;
  setFilter: (f: Filter) => void;
  clearBin: () => void;
  /** Opens a conversation in the full single-conversation view. */
  openWorkspace: (id: string | null) => void;
}

const Ctx = createContext<AnalysisView | null>(null);

export function AnalysisProvider({ children }: { children: ReactNode }) {
  const envs = useEnvironments().data;
  const current = useAllEnvironments().data?.find((e) => e.isCurrent)?.id ?? null;
  const [picked, setEnv] = useState<string | null>(null);
  // Start on the last-used or the app's own environment right away; the access check can finish later.
  const environment = picked ?? (envs ? preferredEnvironment(envs) : lastEnvironment() ?? current) ?? "";
  const [agent, setAgentState] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>("agents");
  const [range, setRange] = useState<DateRange>(defaultRange);
  const period = useMemo(() => periodOf(range), [range]);
  const [pendingStart, setPendingStart] = useState(false);
  const [hideGreeting, setHide] = useState(true);
  const [place, setPlace] = useState<Place>(HOME);
  const [trail, setTrail] = useState<Crumb[]>([]);
  const scan = useAgentScan(environment, agent);
  // Starts the run once the agent and period it was asked for are in place.
  useEffect(() => { if (pendingStart && agent) { setPendingStart(false); scan.start(period); } }, [pendingStart, agent, scan, period]);
  // Show the period of the analysis on screen: the run in progress, else the published one.
  const shownSince = scan.period?.since, shownUntil = scan.period?.until;
  useEffect(() => {
    if (!pendingStart && shownSince && shownUntil) setRange((r) => {
      const next = rangeOf({ since: shownSince, until: shownUntil });
      return next.start.getTime() === r.start.getTime() && next.end.getTime() === r.end.getTime() ? r : next;
    });
  }, [pendingStart, shownSince, shownUntil]);

  // On for each agent opened, unless the person turns it off there: test-pane chats aren't real use.
  const agentKey = `${environment}|${agent ?? ""}`;
  const [prod, setProd] = useState({ key: agentKey, on: true });
  const prodOnly = prod.key === agentKey ? prod.on : true;
  const setProdOnly = useCallback((on: boolean) => setProd({ key: agentKey, on }), [agentKey]);

  const { all, skipped } = useMemo(() => {
    const long = scan.conversations.filter((c) => turnsOf(c) >= MIN_TURNS);
    const kept = prodOnly ? long.filter((c) => !c.design) : long;
    return { all: kept, skipped: { short: scan.conversations.length - long.length, test: long.length - kept.length } };
  }, [scan.conversations, prodOnly]);
  const visible = useMemo(() => (hideGreeting ? all.filter((c) => c.userMsgs > 0) : all), [all, hideGreeting]);
  const tools = useMemo(() => toolStats(visible), [visible]);
  const issues = useMemo(() => diagnose(all), [all]);
  const notes = useMemo(() => caveats(all), [all]);
  const counts = useMemo(() => gridCounts(scan.conversations), [scan.conversations]);

  // The grid shows each agent's failure and problem counts; a published run clears them, so record them once it's open.
  // (The grid also fills them in for analyses nobody has opened: useMissingCounts.)
  const client = useQueryClient();
  useEffect(() => {
    const a = scan.analysis, st = scan.status;
    if (!a?.run || (st !== "done" && st !== "limit" && st !== "paused")) return;
    if ((a.failed ?? null) === counts.failed && (a.issues ?? null) === counts.issues) return;
    a.failed = counts.failed; a.issues = counts.issues ?? undefined;
    void agentAnalysisService.saveCounts(a, counts.failed, counts.issues)
      .then(() => client.invalidateQueries({ queryKey: agentKeys.saved(environment) }), () => undefined);
  }, [scan.analysis, scan.status, environment, counts, client]);
  const [done, setDone] = useState<Record<string, number[]>>({});
  const toggleStep = useCallback((issue: string, step: number) => setDone((d) => {
    const cur = d[issue] ?? [];
    return { ...d, [issue]: cur.includes(step) ? cur.filter((x) => x !== step) : [...cur, step] };
  }), []);

  // Refs let the history callbacks read the latest values without re-subscribing.
  const placeRef = useRef(place); placeRef.current = place;
  const trailRef = useRef(trail); trailRef.current = trail;
  const issuesRef = useRef(issues); issuesRef.current = issues;
  const skipPop = useRef(0);
  const screenRef = useRef(screen); screenRef.current = screen;
  /** Whether leaving the agents list added a browser history entry, so Back returns to the list. */
  const screenPushed = useRef(false);

  const labelOf = useCallback((p: Place): string => {
    if (p.scope === "conversation") return "Conversation view";
    if (p.conversationId) return `Conversation ${p.conversationId}`;
    if (p.toolName) return p.toolName;
    if (p.tab === "diagnose") {
      // Match the problem DiagnoseScreen shows when none is picked.
      const shown = p.stage ? issuesRef.current.filter((i) => i.stage === p.stage) : issuesRef.current;
      return (shown.find((i) => i.id === p.issueId) ?? shown[0])?.title ?? "Summary";
    }
    if (p.tab === "conversations" && p.filter !== "all") return `Conversations: ${filterLabel(p.filter)}`;
    return TAB_LABEL[p.tab];
  }, []);

  /** Moves to a new place and remembers the current one, so Back and the browser's back button return to it. */
  const go = useCallback((patch: Partial<Place>, jump = true) => {
    const from = placeRef.current;
    const to = { ...from, ...patch };
    if (JSON.stringify(to) === JSON.stringify(from)) return;
    setTrail((t) => [...t, { place: from, label: labelOf(from), jump }]);
    setPlace(to);
    window.history.pushState({ agentAnalysis: trailRef.current.length + 1 }, "");
  }, [labelOf]);

  const restore = useCallback((steps: number) => {
    const t = trailRef.current;
    if (!t.length) { setPlace((p) => ({ ...p, conversationId: null, toolName: null })); return; }
    const n = Math.min(steps, t.length);
    setPlace(t[t.length - n].place);
    setTrail(t.slice(0, t.length - n));
  }, []);

  const back = useCallback((steps = 1) => {
    const n = Math.min(steps, trailRef.current.length);
    restore(steps);
    if (n) { skipPop.current += 1; window.history.go(-n); }
  }, [restore]);

  useEffect(() => {
    const onPop = () => {
      if (skipPop.current) { skipPop.current -= 1; return; }
      if (!trailRef.current.length && screenPushed.current && screenRef.current !== "agents") {
        screenPushed.current = false; setPlace(HOME); setScreen("agents"); return;
      }
      restore(1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [restore]);

  const reset = useCallback(() => {
    const n = trailRef.current.length;
    setPlace(HOME); setTrail([]);
    if (n) { skipPop.current += 1; window.history.go(-n); }
  }, []);

  /** Leaving the agents list adds a history entry; going back to it removes that entry and the agent's own trail. */
  const openScreen = useCallback((s: Screen) => {
    if (s === "agents") {
      const n = trailRef.current.length + (screenPushed.current ? 1 : 0);
      screenPushed.current = false;
      setTrail([]); setPlace(HOME); setScreen("agents");
      if (n) { skipPop.current += 1; window.history.go(-n); }
      return;
    }
    if (screenRef.current === "agents" && !screenPushed.current) {
      window.history.pushState({ agentAnalysisScreen: s }, "");
      screenPushed.current = true;
    }
    setScreen(s);
  }, []);

  // Picking an agent locks in the environment it came from, so a later access-check result can't switch it.
  const envRef = useRef(environment); envRef.current = environment;
  const setAgent = useCallback((a: string | null) => { if (a) setEnv((p) => p ?? (envRef.current || null)); setAgentState(a); reset(); if (a) openScreen("analysis"); }, [reset, openScreen]);
  /** Opens an agent's analysis for a period without starting a new read. */
  const openAnalysis = useCallback((a: string, r: DateRange) => { setEnv((p) => p ?? (envRef.current || null)); setAgentState(a); setRange(r); reset(); openScreen("analysis"); }, [reset, openScreen]);
  const setEnvironment = useCallback((id: string) => { setEnv(id); rememberEnvironment(id); setAgentState(null); reset(); }, [reset]);
  const analyze = useCallback((a: string, r: DateRange) => {
    setEnv((p) => p ?? (envRef.current || null));
    setAgentState(a); setRange(r); reset(); openScreen("analysis"); setPendingStart(true);
  }, [reset, openScreen]);
  const setHideGreeting = useCallback((v: boolean) => {
    setHide(v);
    if (v) setPlace((p) => (p.filter === "greeting" ? { ...p, filter: "all" } : p));
  }, []);
  const showConversations = useCallback((f: Filter, b: [number, number] | null = null) => {
    if (f === "greeting") setHide(false);
    go({ scope: "agent", tab: "conversations", filter: f, bin: b, toolName: null, conversationId: null });
  }, [go]);

  const pageKey = pageKeyOf(place);
  const value: AnalysisView = {
    ...place, environment, agent, screen, range, period, counts, hideGreeting, prodOnly, setProdOnly, skipped, scan, all, visible, tools, issues, caveats: notes, done, trail, pageKey, here: labelOf({ ...place, conversationId: null, toolName: null }),
    back: () => back(1), toggleStep, setEnvironment, setAgent, setScreen: openScreen, analyze, openAnalysis, setHideGreeting, showConversations,
    setStage: (stage) => setPlace((p) => ({ ...p, stage, issueId: null })),
    setIssueId: (issueId) => setPlace((p) => ({ ...p, issueId })),
    setScope: (scope) => go({ scope, conversationId: null, toolName: null }, false),
    setTab: (tab) => go({ tab, conversationId: null, toolName: null }, false),
    setFilter: (filter) => setPlace((p) => ({ ...p, filter })),
    clearBin: () => setPlace((p) => ({ ...p, bin: null })),
    openWorkspace: (workspaceId) => place.scope === "conversation"
      ? setPlace((p) => ({ ...p, workspaceId }))
      : go({ scope: "conversation", workspaceId, conversationId: null, toolName: null }),
    backTo: (index) => back(trailRef.current.length - index),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAnalysis(): AnalysisView {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAnalysis must be used inside AnalysisProvider");
  return v;
}
