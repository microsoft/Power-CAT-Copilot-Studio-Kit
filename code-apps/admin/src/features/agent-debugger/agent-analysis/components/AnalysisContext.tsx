import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MIN_TURNS, filterLabel, toolStats, turnsOf, type Filter } from "../lib/analysis";
import { caveats, diagnose } from "../lib/diagnose";
import { gridCounts, gridCountsFromReview } from "../lib/counts";
import { buildReview } from "../lib/review";
import { HOME, TAB_LABEL, defaultRange, pageKeyOf, periodOf, rangeOf, type Crumb, type DateRange, type Place, type Screen } from "../lib/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { agentKeys, countedAgentScan, reopenAgentScan, startAgentScan, useAgentScan, useAllEnvironments, useEnvironments } from "../hooks/useAgentAnalysis";
import type { SavedAnalysis } from "../models/AgentAnalysis";
import { agentAnalysisService } from "../services/AgentAnalysisService";
import { lastEnvironment, preferredEnvironment, rememberEnvironment } from "../services/AgentAnalysisService";
import { AnalysisCtx, type AnalysisView } from "./useAnalysis";
import { analyzerAgentOf, opensAnalyzer } from "../../utils/deep-link";

const hashParams = () => new URLSearchParams(window.location.hash.split("?")[1] ?? "");
type HistoryEntry = { agentAnalysis?: unknown; agentAnalysisScreen?: unknown };
const entryDepth = (st: HistoryEntry | null) => (typeof st?.agentAnalysis === "number" ? st.agentAnalysis : 0);

/** Keeps the analyzer's URL naming the agent that's open, so Back from one of its conversations or a reload returns to it. */
function syncAgentInUrl(environment: string, agent: string | null) {
  const [path, query = ""] = window.location.hash.split("?");
  const q = new URLSearchParams(query);
  if (!path.startsWith("#/agent-debugger") || !opensAnalyzer(q)) return;
  if (environment && agent) { q.set("view", "analyzer"); q.set("environment", environment); q.set("agent", agent); }
  else { q.delete("environment"); q.delete("agent"); }
  const next = q.toString() ? `${path}?${q}` : path;
  if (next !== window.location.hash) window.history.replaceState(window.history.state, "", next);
}

export function AnalysisProvider({ children }: { children: ReactNode }) {
  const envs = useEnvironments().data;
  const current = useAllEnvironments().data?.find((e) => e.isCurrent)?.id ?? null;
  // A link to an agent's analysis (or Back from a conversation opened in it) opens that agent.
  const [linked] = useState(() => analyzerAgentOf(hashParams()));
  const [picked, setEnv] = useState<string | null>(linked?.environmentId ?? null);
  // Start on the last-used or the app's own environment right away; the access check can finish later.
  const environment = picked ?? (envs ? preferredEnvironment(envs) : lastEnvironment() ?? current) ?? "";
  const [agent, setAgentState] = useState<string | null>(linked?.agent ?? null);
  const [screen, setScreen] = useState<Screen>(linked ? "analysis" : "agents");
  const [range, setRange] = useState<DateRange>(defaultRange);
  const period = useMemo(() => periodOf(range), [range]);
  const [hideGreeting, setHide] = useState(true);
  const [place, setPlace] = useState<Place>(HOME);
  const [trail, setTrail] = useState<Crumb[]>([]);
  const scan = useAgentScan(environment, agent);
  // Show the period of the analysis on screen: the run in progress, else the published one. Follows it whenever it changes.
  const shownPeriod = scan.period ? `${scan.period.since}|${scan.period.until}` : null;
  const [synced, setSynced] = useState<string | null>(null);
  if (shownPeriod !== synced) {
    setSynced(shownPeriod);
    if (scan.period) {
      const next = rangeOf(scan.period);
      if (next.start.getTime() !== range.start.getTime() || next.end.getTime() !== range.end.getTime()) setRange(next);
    }
  }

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
  const review = useMemo(() => buildReview(all, visible, tools), [all, visible, tools]);
  const issues = useMemo(() => diagnose(all, visible.length === all.length ? tools : undefined), [all, visible.length, tools]);
  const notes = useMemo(() => caveats(all), [all]);
  // In the default production + hide-greeting view, `all` and `visible` match gridCounts' exact inputs so we reuse `review`.
  const counts = useMemo(
    () => (prodOnly && hideGreeting ? gridCountsFromReview(all, review) : gridCounts(scan.conversations)),
    [prodOnly, hideGreeting, all, review, scan.conversations],
  );

  // The grid shows each agent's failure and problem counts; a published run clears them, so record them once it's open.
  // (The grid also fills them in for analyses nobody has opened: useMissingCounts.)
  const client = useQueryClient();
  useEffect(() => {
    const a = scan.analysis, st = scan.status;
    if (!a?.run || (st !== "done" && st !== "limit" && st !== "paused")) return;
    if ((a.failed ?? null) === counts.failed && (a.issues ?? null) === counts.issues) return;
    countedAgentScan(environment, agent ?? "", a, counts.failed, counts.issues ?? undefined);
    void agentAnalysisService.saveCounts(a, counts.failed, counts.issues)
      .then(() => client.invalidateQueries({ queryKey: agentKeys.saved(environment) }), () => undefined);
  }, [scan.analysis, scan.status, environment, agent, counts, client]);
  const [done, setDone] = useState<Record<string, number[]>>({});
  const toggleStep = useCallback((issue: string, step: number) => setDone((d) => {
    const cur = d[issue] ?? [];
    return { ...d, [issue]: cur.includes(step) ? cur.filter((x) => x !== step) : [...cur, step] };
  }), []);

  // Refs let the history callbacks read the latest values without re-subscribing; they're brought up to date after each render.
  const placeRef = useRef(place);
  const trailRef = useRef(trail);
  const skipPop = useRef(0);
  const screenRef = useRef(screen);
  const agentRef = useRef(agent);
  const environmentRef = useRef(environment);
  useLayoutEffect(() => {
    placeRef.current = place; trailRef.current = trail; screenRef.current = screen; agentRef.current = agent; environmentRef.current = environment;
  }, [place, trail, screen, agent, environment]);
  /** Whether leaving the agents list added a browser history entry, so Back returns to the list. */
  const screenPushed = useRef(!!linked && (window.history.state as HistoryEntry | null)?.agentAnalysisScreen === "analysis");
  /** History depth of the entry the agent was opened on; nonzero when Back from a conversation returns to a place deeper in the agent. */
  const base = useRef(linked ? entryDepth(window.history.state as HistoryEntry | null) : 0);
  /** Places stepped back from, nearest first, so the browser's Forward can return to them. */
  const ahead = useRef<{ to: Place; jump: boolean }[]>([]);

  const labelOf = useCallback((p: Place): string => {
    if (p.scope === "conversation") return "Conversation view";
    if (p.conversationId) return `Conversation ${p.conversationId}`;
    if (p.toolName) return p.toolName;
    if (p.tab === "diagnose") {
      // Match the problem DiagnoseScreen shows when none is picked.
      const shown = p.stage ? issues.filter((i) => i.stage === p.stage) : issues;
      return (shown.find((i) => i.id === p.issueId) ?? shown[0])?.title ?? "Summary";
    }
    if (p.tab === "conversations" && p.filter !== "all") return `Conversations: ${filterLabel(p.filter)}`;
    return TAB_LABEL[p.tab];
  }, [issues]);

  /** Moves to a new place and remembers the current one, so Back and the browser's back button return to it. */
  const go = useCallback((patch: Partial<Place>, jump = true) => {
    const from = placeRef.current;
    const to = { ...from, ...patch };
    if (JSON.stringify(to) === JSON.stringify(from)) return;
    setTrail((t) => [...t, { place: from, label: labelOf(from), jump }]);
    setPlace(to);
    ahead.current = [];
    window.history.pushState({ agentAnalysis: base.current + trailRef.current.length + 1 }, "");
  }, [labelOf]);

  const restore = useCallback((steps: number) => {
    const t = trailRef.current;
    if (!t.length) { setPlace((p) => ({ ...p, conversationId: null, toolName: null })); return; }
    const n = Math.min(steps, t.length);
    const steppedOver = t.slice(t.length - n).map((c, i, all) => ({ to: i + 1 < all.length ? all[i + 1].place : placeRef.current, jump: c.jump }));
    ahead.current = [...steppedOver, ...ahead.current];
    setPlace(t[t.length - n].place);
    setTrail(t.slice(0, t.length - n));
  }, []);

  const advance = useCallback((steps: number) => {
    let from = placeRef.current;
    const crumbs: Crumb[] = [];
    for (const next of ahead.current.splice(0, steps)) {
      crumbs.push({ place: from, label: labelOf(from), jump: next.jump });
      from = next.to;
    }
    if (!crumbs.length) return;
    setTrail((t) => [...t, ...crumbs]);
    setPlace(from);
  }, [labelOf]);

  const back = useCallback((steps = 1) => {
    const n = Math.min(steps, trailRef.current.length);
    restore(steps);
    if (n) { skipPop.current += 1; window.history.go(-n); }
  }, [restore]);

  useEffect(() => {
    // Each entry records how deep it is, so Back and Forward, by one step or several, land where they were.
    const onPop = (ev: PopStateEvent) => {
      if (skipPop.current) { skipPop.current -= 1; return; }
      const st = (ev.state ?? {}) as HistoryEntry;
      // An entry for an agent other than the open one (or one returned to from the list) opens that agent afresh.
      const linkedHere = analyzerAgentOf(hashParams());
      const isEntry = typeof st.agentAnalysis === "number" || st.agentAnalysisScreen === "analysis";
      if (linkedHere && isEntry && (linkedHere.agent !== agentRef.current || linkedHere.environmentId !== environmentRef.current
        || (screenRef.current === "agents" && typeof st.agentAnalysis === "number"))) {
        base.current = entryDepth(st);
        screenPushed.current = st.agentAnalysisScreen === "analysis";
        ahead.current = [];
        setEnv(linkedHere.environmentId);
        reopenAgentScan(linkedHere.environmentId, linkedHere.agent);
        setAgentState(linkedHere.agent);
        setTrail([]); setPlace(HOME); setScreen("analysis");
        return;
      }
      const depth = base.current + trailRef.current.length;
      if (typeof st.agentAnalysis === "number") {
        if (st.agentAnalysis < depth) restore(depth - st.agentAnalysis);
        else if (st.agentAnalysis > depth) advance(st.agentAnalysis - depth);
        base.current = Math.min(base.current, st.agentAnalysis);
        return;
      }
      if (st.agentAnalysisScreen === "analysis" || st.agentAnalysisScreen === "settings") {
        base.current = 0;
        if (trailRef.current.length) restore(trailRef.current.length);
        else if (screenRef.current === "agents") { screenPushed.current = true; setScreen(st.agentAnalysisScreen); }
        return;
      }
      if (!trailRef.current.length && screenRef.current !== "agents") {
        // Leaving the agent for the list (it was opened from the list, or from a link to it).
        // The agent's forward places stay, so Forward can return to them; opening another agent clears them.
        base.current = 0;
        screenPushed.current = false; setPlace(HOME); setScreen("agents"); return;
      }
      restore(1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [restore, advance]);

  // Reads the linked agent's analysis, as opening it from the list does.
  useEffect(() => { if (linked) reopenAgentScan(linked.environmentId, linked.agent); }, [linked]);
  useEffect(() => { syncAgentInUrl(environment, screen === "analysis" ? agent : null); }, [environment, agent, screen]);

  const reset = useCallback(() => {
    const n = trailRef.current.length;
    ahead.current = [];
    base.current = 0;
    setPlace(HOME); setTrail([]);
    if (n) { skipPop.current += 1; window.history.go(-n); }
  }, []);

  /** Leaving the agents list adds a history entry; going back to it removes that entry and the agent's own trail. */
  const openScreen = useCallback((s: Screen) => {
    if (s === "agents") {
      const n = trailRef.current.length + (screenPushed.current ? 1 : 0);
      screenPushed.current = false;
      ahead.current = [];
      base.current = 0;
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
  const setAgent = useCallback((a: string | null) => { if (a) { setEnv((p) => p ?? (environment || null)); reopenAgentScan(environment, a); } setAgentState(a); reset(); if (a) openScreen("analysis"); }, [environment, reset, openScreen]);
  /** Opens an agent's analysis for a period without starting a new read. */
  const openAnalysis = useCallback((a: string, r: DateRange, saved?: SavedAnalysis) => { setEnv((p) => p ?? (environment || null)); reopenAgentScan(environment, a, saved); setAgentState(a); setRange(r); reset(); openScreen("analysis"); }, [environment, reset, openScreen]);
  const setEnvironment = useCallback((id: string) => { setEnv(id); rememberEnvironment(id); setAgentState(null); reset(); }, [reset]);
  const analyze = useCallback((a: string, r: DateRange) => {
    setEnv((p) => p ?? (environment || null));
    // Started before the agent opens, so its analysis shows this run and period rather than the previous one.
    startAgentScan(environment, a, periodOf(r));
    setAgentState(a); setRange(r); reset(); openScreen("analysis");
  }, [environment, reset, openScreen]);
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
    ...place, environment, agent, screen, range, period, counts, hideGreeting, prodOnly, setProdOnly, skipped, scan, all, visible, tools, review, issues, caveats: notes, done, trail, pageKey, here: labelOf({ ...place, conversationId: null, toolName: null }),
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
  return <AnalysisCtx.Provider value={value}>{children}</AnalysisCtx.Provider>;
}
