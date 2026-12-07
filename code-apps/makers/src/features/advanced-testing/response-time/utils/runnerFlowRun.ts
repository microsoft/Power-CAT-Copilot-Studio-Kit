/**
 * The run of the runner flow that sent an analysis's prompts, in Power Automate.
 *
 * A failed analysis names its run in its error. Otherwise the run is found in the flow's run history in Dataverse
 * (flowrun) by its start time: the runner starts when the analysis row is added, but nothing in the run names the row.
 * Analyses of the same runner started within RUNNER_START_WINDOW_MS of each other are matched together, in the order
 * they started, and only when the window has exactly one run for each of them. Otherwise the run isn't identified and
 * the link opens the flow's run history instead.
 */
import type { Benchmark } from "../models/types";

/** Which runner flow sends an analysis's prompts: the Copilot Studio workflow for Microsoft Copilot Harness agents. */
export type Runner = "standard" | "githubCopilot";

/** What the matching needs of an analysis: its runner, when its row was added, and why it stopped (failed analyses). */
export type AnalysisStart = Pick<Benchmark, "id" | "startedOn" | "harness" | "lastError">;

/** A run of a runner flow: its run name (as in Power Automate) and start time. */
export interface RunnerRunCandidate {
  name: string;
  startTime: string;
}

/** The runner starts seconds after the analysis row is added; this also allows for a delayed trigger. */
export const RUNNER_START_WINDOW_MS = 10 * 60_000;
/** Allowed clock difference between Dataverse (row created) and Power Automate (run started). */
export const RUNNER_START_TOLERANCE_MS = 30_000;
/** More analyses started close together than this aren't told apart. */
const MAX_GROUP = 20;

export const runnerOf = (harness: Benchmark["harness"]): Runner => (harness === "githubCopilot" ? "githubCopilot" : "standard");

/** The runner run named at the end of a failed analysis's error ("… Flow run: <run name>"); null when it isn't there. */
export function runNameFromLastError(lastError: string | null | undefined): string | null {
  return /\bFlow run: ([A-Za-z0-9]+)\s*$/.exec(lastError ?? "")?.[1] ?? null;
}

const time = (iso: string) => Date.parse(iso);

/** `analysis` and the analyses of its runner started a window or less apart from the next one, oldest first. */
export function analysisGroup(analysis: AnalysisStart, others: AnalysisStart[]): AnalysisStart[] {
  const runner = runnerOf(analysis.harness);
  const sorted = [analysis, ...others.filter((o) => o.id !== analysis.id && runnerOf(o.harness) === runner && Number.isFinite(time(o.startedOn)))]
    .sort((a, b) => time(a.startedOn) - time(b.startedOn));
  let first = sorted.indexOf(analysis);
  let last = first;
  while (first > 0 && time(sorted[first].startedOn) - time(sorted[first - 1].startedOn) <= RUNNER_START_WINDOW_MS) first -= 1;
  while (last < sorted.length - 1 && time(sorted[last + 1].startedOn) - time(sorted[last].startedOn) <= RUNNER_START_WINDOW_MS) last += 1;
  return sorted.slice(first, last + 1);
}

/** When the runner runs of `analysis` and the analyses matched with it start; null when its start time isn't known. */
export function runnerRunWindow(analysis: AnalysisStart, others: AnalysisStart[]): { from: string; to: string } | null {
  if (!Number.isFinite(time(analysis.startedOn))) return null;
  const group = analysisGroup(analysis, others);
  return {
    from: new Date(time(group[0].startedOn) - RUNNER_START_TOLERANCE_MS).toISOString(),
    to: new Date(time(group[group.length - 1].startedOn) + RUNNER_START_WINDOW_MS).toISOString(),
  };
}

/**
 * The run name of `analysis`'s runner run among `runs` (runs of its runner flow, see runnerRunWindow), or null when it
 * can't be told apart: not exactly one run for each analysis started at about the same time (for example, when one of
 * them was deleted, or was started by someone whose analyses aren't listed).
 */
export function matchRunnerRun(analysis: AnalysisStart, others: AnalysisStart[], runs: RunnerRunCandidate[]): string | null {
  const window = runnerRunWindow(analysis, others);
  if (!window) return null;
  const group = analysisGroup(analysis, others);
  if (group.length > MAX_GROUP) return null;
  const from = time(window.from);
  const to = time(window.to);
  const inWindow = runs
    .filter((r) => r.name && Number.isFinite(time(r.startTime)) && time(r.startTime) >= from && time(r.startTime) <= to)
    .sort((a, b) => time(a.startTime) - time(b.startTime));
  return inWindow.length === group.length ? inWindow[group.indexOf(analysis)].name : null;
}

/** A flow's run history in Power Automate (`baseUrl`: the Power Automate portal of the environment's cloud). */
export function flowRunHistoryUrl(baseUrl: string, environmentId: string, flowId: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/environments/${encodeURIComponent(environmentId)}/flows/${encodeURIComponent(flowId)}/runs`;
}

/** One run of a flow in Power Automate, by its run name (not the Dataverse flowrun row id). */
export function flowRunUrl(baseUrl: string, environmentId: string, flowId: string, runName: string): string {
  return `${flowRunHistoryUrl(baseUrl, environmentId, flowId)}/${encodeURIComponent(runName)}`;
}
