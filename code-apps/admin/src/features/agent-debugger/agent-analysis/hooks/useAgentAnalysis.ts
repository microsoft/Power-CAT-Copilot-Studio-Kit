import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ANALYSIS, type ConversationDigest, type OtherRun, type SavedAnalysis, type ScanProgress, type ScanResult } from "../models/AgentAnalysis";
import { gridCounts } from "../lib/counts";
import { agentAnalysisService as service, environmentProgress } from "../services/AgentAnalysisService";

export const agentKeys = {
  all: ["agentAnalysis"] as const,
  environments: () => [...agentKeys.all, "environments"] as const,
  allEnvironments: () => [...agentKeys.all, "all-environments"] as const,
  agents: (env: string) => [...agentKeys.all, env, "agents"] as const,
  preview: (env: string, agent: string, p: Period) => [...agentKeys.all, env, agent, p.since, p.until, "preview"] as const,
  saved: (env: string) => [...agentKeys.all, env, "saved"] as const,
};

/** The analyzed period, ISO start and end. */
export interface Period { since: string; until: string }

export function useAllEnvironments() {
  return useQuery({ queryKey: agentKeys.allEnvironments(), queryFn: () => service.listAllEnvironments(), staleTime: Infinity });
}

/** Environments that passed the access check so far, and whether the check has finished. */
export function useEnvironmentProgress() {
  return useSyncExternalStore(environmentProgress.subscribe, environmentProgress.get);
}

export function useEnvironments() {
  const client = useQueryClient();
  const p = useEnvironmentProgress();
  // Show the first environments right away; the list grows as the access check finishes the rest.
  useEffect(() => { if (p.found.length) client.setQueryData(agentKeys.environments(), p.found); }, [p, client]);
  return useQuery({ queryKey: agentKeys.environments(), queryFn: () => service.listEnvironments(), staleTime: Infinity });
}

export function useAgents(env: string) {
  return useQuery({ queryKey: agentKeys.agents(env), queryFn: () => service.listAgents(env), enabled: !!env, staleTime: Infinity });
}

export function useAgentIcons(env: string, enabled = true) {
  return useQuery({
    queryKey: [...agentKeys.agents(env), "icons"],
    queryFn: () => (service.listAgentIcons ? service.listAgentIcons(env) : Promise.resolve(new Map<string, string>())),
    enabled: enabled && !!env && !!service.listAgentIcons,
    staleTime: Infinity,
    retry: false,
  });
}

export function useSavedAnalyses(env: string) {
  return useQuery({
    queryKey: agentKeys.saved(env), queryFn: () => service.savedAnalyses(env), enabled: !!env, staleTime: 60_000,
    // Follow runs in progress, including ones started in another tab, by a teammate or before a reload; otherwise look
    // again each minute, so a teammate's new analysis shows up.
    refetchInterval: (q) => ([...(q.state.data?.values() ?? [])].some((a) => a.status === "Running" && !stale(a)) ? ANALYSIS.pollMs : 60_000),
  });
}

/** Analyses counted at once in the background; each reads all its conversations. */
const COUNT_AT_ONCE = 3;

/**
 * The grid's failure and problem counts are worked out in the app from an analysis's conversations, and a published
 * run clears them. This counts analyses nobody has opened since, a few at a time, and saves the counts on the analysis
 * row, so later loads read them straight from the row. Skips the agent open on screen, which records its own.
 */
export function useMissingCounts(env: string, saved: Map<string, SavedAnalysis> | undefined, openAgent: string | null) {
  const client = useQueryClient();
  const tried = useRef(new Set<string>());
  const [busy, setBusy] = useState(0);
  useEffect(() => {
    if (!env || !saved || busy >= COUNT_AT_ONCE) return;
    const next = [...saved.entries()].filter(([agent, a]) =>
      agent !== openAgent && a.run && a.status !== "Running" && a.failed === undefined && !tried.current.has(`${a.id}|${a.run}|${a.savedOn}`))
      .slice(0, COUNT_AT_ONCE - busy);
    if (!next.length) return;
    for (const [, a] of next) tried.current.add(`${a.id}|${a.run}|${a.savedOn}`);
    setBusy((n) => n + next.length);
    for (const [agent, a] of next)
      void (async () => {
        try {
          const rows = await service.loadAnalyzed(env, agent, a, a.run!);
          const counts = gridCounts(rows.map((r) => r.digest));
          // A run published while this one was being read gets its own counts; these would be stale on it.
          const fresh = await service.analysis(env, agent);
          if (fresh?.id !== a.id || fresh.run !== a.run || fresh.savedOn !== a.savedOn) return;
          await service.saveCounts(a, counts.failed, counts.issues);
          await client.invalidateQueries({ queryKey: agentKeys.saved(env) });
        } catch {
          // The grid keeps saying "Analyzed"; opening the analysis records the counts.
        } finally {
          setBusy((n) => n - 1);
        }
      })();
  }, [env, saved, openAgent, busy, client]);
}

/** Why an agent can't be analyzed right now. */
export const busyText = (b: OtherRun) => `${b.by} is analyzing this agent. You can analyze it when that finishes.`;

/** Other people's analyses still running here; checked again often while there are any, so the lock lifts when they finish. */
export function useOthersRunning(env: string) {
  return useQuery({
    queryKey: [...agentKeys.all, env, "others-running"], queryFn: () => service.othersRunning(env), enabled: !!env, staleTime: 15_000,
    refetchInterval: (q) => (q.state.data?.size ? ANALYSIS.pollMs : 60_000),
  });
}

/** Without a transcript the link opens the agent itself. */
export function useDebuggerLink(env: string, agent: string | null, transcriptName?: string) {
  return useQuery({
    queryKey: [...agentKeys.all, env, agent, transcriptName ?? "", "debugger"],
    queryFn: () => service.debuggerLink(env, agent!, transcriptName),
    enabled: !!env && !!agent,
    staleTime: Infinity,
  });
}

export function useSetupStatus() {
  return useQuery({ queryKey: [...agentKeys.all, "setup-status"], queryFn: () => service.setupStatus(), staleTime: 0 });
}

/** The Analyze agent flow is off or missing, so a new analysis would never start. False until the setup is read. */
export function useFlowOff() {
  const setup = useSetupStatus();
  return !!setup.data && !setup.data.flow?.on;
}

export function useAvailableConnections(connectorId: string | undefined) {
  return useQuery({
    queryKey: [...agentKeys.all, "connections", connectorId],
    queryFn: () => service.connections(connectorId!),
    enabled: !!connectorId,
    staleTime: 0,
    // Coming back from creating a connection in another tab shows it.
    refetchOnWindowFocus: true,
  });
}

export function useAgentSetup(env: string, agent: string | null) {
  return useQuery({
    queryKey: [...agentKeys.all, env, agent, "setup"],
    queryFn: () => service.agentSetup(env, agent!),
    enabled: !!env && !!agent,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** Why the published run couldn't analyze some conversations, read only when it couldn't. */
export function useRunFailures(a: SavedAnalysis | null | undefined) {
  return useQuery({
    queryKey: [...agentKeys.all, "failures", a?.id, a?.run, a?.savedOn],
    queryFn: () => service.failures(a!),
    enabled: !!a?.run && (a?.notAnalyzed ?? 0) > 0,
    staleTime: Infinity,
    retry: false,
  });
}

export function useScanPreview(env: string, agent: string | null, p: Period | null) {
  return useQuery({
    queryKey: agentKeys.preview(env, agent ?? "", p ?? { since: "", until: "" }),
    queryFn: () => service.preview(env, agent!, p!.since, p!.until),
    enabled: !!env && !!agent && !!p,
    staleTime: Infinity,
  });
}

export function useConversationList(env: string, agent: string | null, p: Period) {
  return useQuery({
    queryKey: [...agentKeys.all, env, agent, p.since, p.until, "conversations"],
    queryFn: () => service.listConversations(env, agent!, p.since, p.until, 200),
    enabled: !!agent,
    staleTime: Infinity,
  });
}

/** A run that hasn't moved in a long time: the flow never picked it up, or stopped without saying. */
export const stale = (a: SavedAnalysis) => a.status === "Running" && Date.now() - Date.parse(a.modifiedOn || "") > ANALYSIS.staleMs;

/** The published run is older than digests are kept, so its conversations have been deleted: it needs analyzing again. */
export const expired = (a: SavedAnalysis | null | undefined) =>
  !!a?.run && !!a.savedOn && Date.now() - Date.parse(a.savedOn) > ANALYSIS.keepDays * 24 * 60 * 60 * 1000;

/** "loading" opens the saved results; "running" is a server run in progress; "paused" a run that was stopped. */
export type ScanStatus = "idle" | "loading" | "running" | "paused" | "limit" | "done" | "error";

export interface AgentScan {
  status: ScanStatus;
  /** The published run's conversations; they stay on screen while a new run is in progress. */
  conversations: ConversationDigest[];
  /** While the saved results open: conversations read so far, of how many. */
  opening: { read: number; total: number } | null;
  progress: ScanProgress | null;
  result: ScanResult | null;
  error: Error | null;
  /** The person's analysis of this agent, as last read. */
  analysis: SavedAnalysis | null;
  /** Period of the run in progress, else of the published run. */
  period: Period | null;
  start: (p: Period) => void;
  stop: () => void;
  /** Runs the last period again. */
  retry: () => void;
  /** The published run stopped at the cap and older conversations of its period can still be analyzed. */
  canAnalyzeOlder: boolean;
  /** Analyzes the next older conversations, adding them to the published run. */
  analyzeOlder: () => void;
}

interface Entry {
  status: ScanStatus;
  analysis: SavedAnalysis | null;
  items: ConversationDigest[];
  /** Run whose digests are in `items`, and when it was published: a continuation publishes the same run again. */
  loaded: string | null;
  progress: ScanProgress | null;
  result: ScanResult | null;
  error: Error | null;
  period: Period | null;
  startedAt: number;
  /** Saved conversations read so far while the published results open. */
  fetched: number;
  /** Conversations of the run in progress, by digest row id, read as they're written. */
  live: Map<string, ConversationDigest> | null;
  liveRun: string | null;
  /** Read digests written from here on next time. */
  liveSince: string | null;
}

const BLANK: Entry = { status: "loading", analysis: null, items: [], loaded: null, progress: null, result: null, error: null, period: null, startedAt: 0, fetched: 0, live: null, liveRun: null, liveSince: null };
const err = (e: unknown) => (e instanceof Error ? e : new Error(String((e as { message?: unknown })?.message ?? e)));

/** Analyses by environment and agent, kept outside React so a run is followed whichever screen is open. */
const runs = (() => {
  const entries = new Map<string, Entry>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const listeners = new Set<() => void>();
  let ver = 0;
  const get = (id: string) => entries.get(id) ?? BLANK;
  const set = (id: string, patch: Partial<Entry>) => { entries.set(id, { ...get(id), ...patch }); ver++; listeners.forEach((l) => l()); };
  const key = (env: string, agent: string) => `${env}|${agent}`;

  const cancel = (id: string) => { clearTimeout(timers.get(id)); timers.delete(id); };

  function schedule(env: string, agent: string) {
    const id = key(env, agent);
    cancel(id);
    timers.set(id, setTimeout(() => { timers.delete(id); void refresh(env, agent); }, ANALYSIS.pollMs));
  }

  /** Each refresh or start takes a number; a reply that arrives after a newer one began is dropped, so a slow read can't undo a start. */
  const seqs = new Map<string, number>();
  const next = (id: string) => { const n = (seqs.get(id) ?? 0) + 1; seqs.set(id, n); return n; };
  /** Pre-parses start timestamps once in O(N) instead of calling Date.parse O(N log N) times during sort. */
  const byNewest = (list: ConversationDigest[]) => {
    if (list.length < 2) return list;
    const keyed = list.map((item) => ({ item, ts: Date.parse(item.start) || 0 }));
    keyed.sort((x, y) => y.ts - x.ts);
    for (let i = 0; i < keyed.length; i++) list[i] = keyed[i].item;
    return list;
  };
  /** Digests are read again from a little before the newest one seen, since parallel batches finish out of order. */
  const OVERLAP_MS = 60_000;

  /** Reads the row; opens the published run's digests when they changed, and follows a run in progress, showing its conversations as they arrive. */
  /** Reads in progress per agent. */
  const reading = new Map<string, number>();
  /** Starts per agent whose request hasn't returned yet: a read now would find the row before the new run is on it. */
  const starting = new Map<string, number>();
  async function refresh(env: string, agent: string, hint?: SavedAnalysis) {
    const id = key(env, agent);
    reading.set(id, (reading.get(id) ?? 0) + 1);
    const seq = next(id);
    const current = () => seqs.get(id) === seq;
    try {
      const e0 = get(id);
      const hintPublished = hint?.run && hint.status !== "Running" ? `${hint.run}|${hint.savedOn}` : null;
      const canPrefetch = !!hintPublished && hintPublished !== e0.loaded && e0.status !== "running";
      let prefetched: Promise<{ digest: ConversationDigest }[]> | null = null;
      if (canPrefetch && hint?.run) {
        set(id, { status: "loading", analysis: hint, fetched: 0 });
        let fetched = 0;
        prefetched = service.loadAnalyzed(env, agent, hint, hint.run, undefined, (rows) => {
          fetched += rows.length;
          if (current() && get(id).status === "loading") set(id, { fetched });
        });
        // Prevent unhandled rejection if the fresh analysis supersedes or fails first.
        prefetched.catch(() => undefined);
      }
      const a = await service.analysis(env, agent);
      if (!current()) return;
      if (!a) { set(id, { status: "idle", analysis: null }); return; }
      const e = get(id);
      let { items, loaded } = e;
      const published = a.run ? `${a.run}|${a.savedOn}` : null;
      const running = a.status === "Running" && !!a.pending && !stale(a);
      const read = running ? await service.countAnalyzed(a, a.pending!.run) : 0;
      if (!current()) return;
      // While a run is writing, its own conversations are shown; the published run is read only until they arrive.
      if (published && published !== loaded && !(running && read > 0)) {
        // A run just published: what was followed live is complete when the counts agree.
        if (a.run === e.liveRun && e.live && e.live.size >= a.conversations) items = byNewest([...e.live.values()]);
        else if (prefetched && published === hintPublished) {
          items = byNewest((await prefetched).map((r) => r.digest));
          if (!current()) return;
        } else {
          if (e.status !== "running") set(id, { status: "loading", analysis: a, fetched: 0 });
          let fetched = 0;
          items = byNewest((await service.loadAnalyzed(env, agent, a, a.run!, undefined, (rows) => {
            fetched += rows.length;
            if (current() && get(id).status === "loading") set(id, { fetched });
          })).map((r) => r.digest));
          if (!current()) return;
        }
        loaded = published;
      }
      const inRange = a.conversationsInRange;
      const result: ScanResult | null = a.run
        ? { items, recordsInRange: { total: inRange, isCapped: !!a.olderBefore }, beyond: a.olderBefore ? 1 : 0 }
        : null;
      const shownPeriod = a.run ? { since: a.from, until: a.to } : null;
      const base: Partial<Entry> = { analysis: a, items, loaded, result, error: null };
      if (running) {
        const run = a.pending!.run;
        const live = e.liveRun === run && e.live ? e.live : new Map<string, ConversationDigest>();
        let since = e.liveRun === run ? e.liveSince : null;
        // Continuing the published run analyzes older conversations of its period; the period on screen stays the same.
        const continuing = run === a.run && shownPeriod;
        const show = () => set(id, { ...base, status: "running", period: continuing || { since: a.pending!.from, until: a.pending!.to },
          // The run's own conversations, as they're read; until the first ones arrive, the published results stay.
          items: live.size ? byNewest([...live.values()]) : items, loaded: live.size ? null : loaded, live, liveRun: run, liveSince: since,
          progress: { planned: inRange, read, elapsedMs: Date.now() - (e.startedAt || Date.now()) } });
        if (read > live.size) {
          let newest = 0;
          // Each page shows as soon as it's read, rather than after the whole run so far.
          await service.loadAnalyzed(env, agent, a, run, since ?? undefined, (rows) => {
            if (!current()) return;
            for (const r of rows) { live.set(r.id, r.digest); newest = Math.max(newest, Date.parse(r.createdOn) || 0); }
            show();
          });
          if (!current()) return;
          if (newest) since = new Date(newest - OVERLAP_MS).toISOString();
        }
        show();
        schedule(env, agent);
        return;
      }
      const period = shownPeriod ?? e.period ?? (a.pending ? { since: a.pending.from, until: a.pending.to } : null);
      const done: Partial<Entry> = { ...base, period, progress: null, live: null, liveRun: null, liveSince: null };
      if (a.status === "Running" || a.status === "Failed" || a.status === "Interrupted")
        set(id, { ...done, status: "error", error: new Error(a.status === "Failed" && a.message ? a.message : "The analysis stopped before it finished. Try again.") });
      else if (a.status === "Cancelled") set(id, { ...done, status: a.run ? "paused" : "idle" });
      else set(id, { ...done, status: !a.run ? "idle" : result!.beyond ? "limit" : "done" });
    } catch (e) {
      if (current()) set(id, { status: "error", error: err(e), progress: null });
    } finally {
      reading.set(id, (reading.get(id) ?? 1) - 1);
    }
  }
  /** Starts a server run, then follows it once the request returns. */
  function begin(env: string, agent: string, patch: Partial<Entry>, request: () => Promise<unknown>) {
    const id = key(env, agent);
    cancel(id);
    const seq = next(id);
    starting.set(id, (starting.get(id) ?? 0) + 1);
    const done = () => starting.set(id, (starting.get(id) ?? 1) - 1);
    set(id, { status: "running", progress: null, error: null, startedAt: Date.now(), live: null, liveRun: null, liveSince: null, ...patch });
    request().then(
      () => { done(); if (seqs.get(id) === seq) void refresh(env, agent); },
      (e: unknown) => { done(); if (seqs.get(id) === seq) set(id, { status: "error", error: err(e) }); },
    );
  }
  return {
    get: (env: string, agent: string) => get(key(env, agent)),
    version: () => ver,
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    /**
     * Opening an agent reads its analysis again, so a run published since shows; not while it's polled, already being
     * read, or being started: that read would supersede the start and show the agent as not analyzed.
     */
    open: (env: string, agent: string, hint?: SavedAnalysis) => { const id = key(env, agent); if (!timers.has(id) && !reading.get(id) && !starting.get(id)) void refresh(env, agent, hint); },
    start: (env: string, agent: string, p: Period) => begin(env, agent, { period: p }, () => service.startAnalysis(env, agent, p.since, p.until)),
    /** Notes the grid counts saved on an analysis, if it's still the one shown. */
    counted: (env: string, agent: string, a: SavedAnalysis, failed: number, issues: number | undefined) => {
      const id = key(env, agent);
      if (get(id).analysis === a) set(id, { analysis: { ...a, failed, issues } });
    },
    /** Analyzes the next older conversations of the published run's period. */
    more: (env: string, agent: string) => begin(env, agent, {}, () => service.continueAnalysis(env, agent)),
    stop: async (env: string, agent: string) => {
      cancel(key(env, agent));
      await service.stopAnalysis(env, agent);
      await refresh(env, agent);
    },
    /** Every agent of an environment with a known analysis. */
    of: (env: string) => [...entries].filter(([k]) => k.startsWith(`${env}|`)).map(([k, e]) => [k.slice(env.length + 1), e] as const),
  };
})();

/** The signed-in person's analysis of an agent: the published results, and the server run in progress, if any. */
export function useAgentScan(env: string, agent: string | null): AgentScan {
  const e = useSyncExternalStore(runs.subscribe, () => (agent ? runs.get(env, agent) : IDLE_ENTRY));
  useEffect(() => { if (env && agent) runs.open(env, agent); }, [env, agent]);
  return useMemo(() => ({
    status: e.status,
    conversations: e.items,
    opening: e.status === "loading" && e.analysis?.run ? { read: e.fetched, total: e.analysis.conversations } : null,
    progress: e.progress,
    result: e.result,
    error: e.error,
    analysis: e.analysis,
    period: e.period,
    start: (p: Period) => { if (env && agent) runs.start(env, agent, p); },
    stop: () => { if (env && agent) void runs.stop(env, agent); },
    retry: () => { if (!env || !agent) return; if (e.period) runs.start(env, agent, e.period); else runs.open(env, agent); },
    canAnalyzeOlder: e.status === "limit" && !!e.analysis?.olderBefore,
    analyzeOlder: () => { if (env && agent) runs.more(env, agent); },
  }), [e, env, agent]);
}
const IDLE_ENTRY: Entry = { ...BLANK, status: "idle" };

/** Reads an agent's analysis again, as when it's opened. Pass a known SavedAnalysis to overlap digest loading with the fresh check. */
export function reopenAgentScan(env: string, agent: string, hint?: SavedAnalysis): void {
  if (env && agent) runs.open(env, agent, hint);
}

/** Starts analyzing an agent's conversations of a period. */
export function startAgentScan(env: string, agent: string, p: Period): void {
  if (env && agent) runs.start(env, agent, p);
}

/** Records the grid counts saved on the agent's open analysis, so they aren't saved again. */
export function countedAgentScan(env: string, agent: string, a: SavedAnalysis, failed: number, issues: number | undefined): void {
  runs.counted(env, agent, a, failed, issues);
}

/** Stops an agent's run in progress. */
export function stopAgentScan(env: string, agent: string): Promise<void> {
  return runs.stop(env, agent);
}

/** Runs this session knows about, per agent name in an environment, for the agents grid. */
export interface LiveScan { status: ScanStatus; progress: ScanProgress | null; conversations: number; period: Period | null }

export function useLiveScans(env: string): Map<string, LiveScan> {
  const version = useSyncExternalStore(runs.subscribe, () => runs.version());
  return useMemo(() => {
    const out = new Map<string, LiveScan>();
    for (const [agent, e] of runs.of(env))
      if (e.status !== "idle" && e.status !== "loading") out.set(agent, { status: e.status, progress: e.progress, conversations: e.items.length, period: e.period });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [env, version]);
}