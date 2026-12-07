/**
 * Compare runs: which runs to compare by default, the side-by-side rows (top-level steps matched by kind, name and
 * occurrence) and a one-line summary of what made the slowest selected run slower than the fastest.
 */
import type { Benchmark, PromptRunResult, RunStep, RunSteps, RunStepsStatus, RunStepsTarget } from "../models/types";

export const MAX_COMPARE_RUNS = 3;
/** Marks a step clearly slower than in the other compared runs; the flow shows its time in amber (the note is read by screen readers). */
export const SLOWER_NOTE = "Slower than in the other runs";
/** A row's slowest cell is marked only when it differs this much from the fastest. */
const MIN_DIFFERENCE_MS = 1000;
const MIN_DIFFERENCE_RATIO = 1.25;

export interface CompareCell { durationMs: number; stepId: string }
export interface CompareRow {
  key: string;
  name: string;
  typeLabel: string;
  kind: RunStep["kind"];
  /** The step's own component (topic, tool, agent), from the first run that had it. */
  component?: string;
  /** Where the step ran in any compared run (knowledge sources, tool servers, cited sources). */
  sources: string[];
  /** One per compared run, in the same order; null when that run had no such step (or no steps). */
  cells: (CompareCell | null)[];
  /** Index of the clearly slowest cell among the runs that had the step, if any. */
  slowestIndex: number | null;
}

/** Runs that can be compared: the call reached the agent and has a conversation. */
export const isComparable = (r: PromptRunResult) => r.status !== "pending" && Boolean(r.conversationId);

/**
 * Where to read a run's steps; null when the call has no conversation. A run whose agent time comes from Application
 * Insights (or will, in an Application Insights analysis) reads its steps from there too, so they add up to that time;
 * other runs read the conversation transcript.
 */
export function runStepsTarget(
  benchmark: Pick<Benchmark, "agentId" | "environmentUrl"> & Partial<Pick<Benchmark, "dataSource" | "appInsightsConfig">>,
  result: PromptRunResult | undefined,
): RunStepsTarget | null {
  if (!result?.conversationId) return null;
  const target: RunStepsTarget = { environmentUrl: benchmark.environmentUrl ?? "", agentId: benchmark.agentId, conversationId: result.conversationId, agentMs: result.agentMs };
  const timedByAppInsights = result.agentTimeSource ? result.agentTimeSource === "appInsights" : benchmark.dataSource === "appInsights";
  if (!timedByAppInsights || !benchmark.appInsightsConfig || !result.startedOn) return target;
  return { ...target, appInsights: { ...benchmark.appInsightsConfig, startedOn: result.startedOn } };
}

/**
 * A transcript is saved about 30 minutes after the conversation and Application Insights events arrive within minutes,
 * so missing this long after the prompt means they were deleted (retention), not that they're still to come.
 */
const AVAILABLE_WITHIN_MS = 2 * 60 * 60_000;

/** The run's transcript or Application Insights events were deleted: its steps can't be shown any more. */
export function isNoLongerAvailable(steps: RunSteps | undefined, startedOn: string | null | undefined, now = Date.now()): boolean {
  if (steps?.status !== "notSaved" && steps?.status !== "notLogged") return false;
  const sent = startedOn ? Date.parse(startedOn) : NaN;
  return Number.isFinite(sent) && now - sent > AVAILABLE_WITHIN_MS;
}

export const NO_LONGER_AVAILABLE = "No longer available";

/** Short reason a run has no steps to compare (column caption in Compare runs). */
export const STEPS_STATUS_SHORT: Record<Exclude<RunStepsStatus, "ready">, string> = {
  notSaved: "Transcript not saved",
  notLogged: "Not in Application Insights yet",
  noSteps: "No step details",
  noReply: "No reply found",
};

/** Runs to compare when a prompt is opened: the fastest, the slowest and the median run by agent time (at most 3). */
export function defaultCompareRuns(runs: PromptRunResult[]): number[] {
  const comparable = runs.filter(isComparable);
  const timed = comparable.filter((r) => r.agentMs !== null).sort((a, b) => (a.agentMs as number) - (b.agentMs as number));
  const picks: number[] = [];
  const add = (r: PromptRunResult | undefined) => {
    if (r && !picks.includes(r.runIndex) && picks.length < MAX_COMPARE_RUNS) picks.push(r.runIndex);
  };
  add(timed[0]);
  add(timed[timed.length - 1]);
  add(timed[Math.floor((timed.length - 1) / 2)]);
  // Fewer than 3 timed runs: fill with other runs that reached the agent (e.g. failed calls).
  comparable.forEach(add);
  return picks.sort((a, b) => a - b);
}

/** A prompt can be compared when at least two of its runs reached the agent with a conversation. */
export const canCompareRuns = (runs: PromptRunResult[]) => runs.filter(isComparable).length >= 2;

/** Index of the clearly slowest value, or null when the values are close. Null values (unknown) are left out. */
export function slowestIndex(values: (number | null)[]): number | null {
  const known = values.flatMap((v, i) => (v === null ? [] : [{ v, i }]));
  if (known.length < 2) return null;
  const max = known.reduce((a, b) => (b.v > a.v ? b : a));
  const min = known.reduce((a, b) => (b.v < a.v ? b : a));
  return max.v - min.v >= MIN_DIFFERENCE_MS && max.v >= MIN_DIFFERENCE_RATIO * min.v ? max.i : null;
}

/** Id of the longest top-level step, or null when there is only one. */
export function slowestStepId(steps: RunStep[]): string | null {
  const top = steps.filter((s) => s.depth === 0);
  if (top.length < 2) return null;
  return top.reduce((a, b) => (b.durationMs > a.durationMs ? b : a)).id;
}

/** Steps are matched by kind, name and occurrence: a run's 2nd "Reasoning" with the other runs' 2nd "Reasoning". */
export const stepKey = (step: Pick<RunStep, "kind" | "name">, occurrence: number) => `${step.kind}:${step.name}#${occurrence}`;

/**
 * Rows for the compared runs: one per top-level step, matched across runs by kind, name and occurrence (repeated steps
 * aren't added up, so a run with an extra step isn't "slower" on the first one), in order of first appearance.
 */
export function compareRunSteps(runs: (RunSteps | undefined)[]): CompareRow[] {
  const rows = new Map<string, {
    name: string; typeLabel: string; kind: RunStep["kind"]; component?: string; sources: Set<string>; firstStart: number; cells: (CompareCell | null)[];
  }>();
  runs.forEach((run, i) => {
    const seen = new Map<string, number>();
    for (const step of run?.status === "ready" ? run.steps : []) {
      if (step.depth > 0) continue;
      const base = `${step.kind}:${step.name}`;
      const occurrence = (seen.get(base) ?? 0) + 1;
      seen.set(base, occurrence);
      const key = stepKey(step, occurrence);
      const row = rows.get(key) ?? {
        name: step.name, typeLabel: step.typeLabel, kind: step.kind, component: step.component, sources: new Set<string>(),
        firstStart: step.startMs, cells: runs.map(() => null),
      };
      row.firstStart = Math.min(row.firstStart, step.startMs);
      step.sources?.forEach((s) => row.sources.add(s));
      row.cells[i] = { durationMs: step.durationMs, stepId: step.id };
      rows.set(key, row);
    }
  });
  return [...rows.entries()]
    .sort(([, a], [, b]) => a.firstStart - b.firstStart)
    // Only the runs that had the step are compared: a step another run didn't have isn't "slower" (the flows side by
    // side show it's extra), and a run without steps (transcript not read) is unknown.
    .map(([key, r]) => ({
      key, name: r.name, typeLabel: r.typeLabel, kind: r.kind, component: r.component, sources: [...r.sources], cells: r.cells,
      slowestIndex: slowestIndex(r.cells.map((c) => c?.durationMs ?? null)),
    }));
}

/**
 * Notes for the execution flows in Compare runs, one map (step id → notes) per compared run: a top-level step clearly
 * slower than the same step (same kind, name and occurrence) in the other compared runs that had it, shown by its time in amber.
 */
export function flowCompareNotes(runs: (RunSteps | undefined)[], rows: CompareRow[]): Map<string, string[]>[] {
  return runs.map((_, i) => {
    const notes = new Map<string, string[]>();
    for (const row of rows) {
      const cell = row.cells[i];
      if (cell && row.slowestIndex === i) notes.set(cell.stepId, [SLOWER_NOTE]);
    }
    return notes;
  });
}

