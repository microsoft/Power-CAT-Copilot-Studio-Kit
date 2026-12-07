import type { Benchmark } from "../models/types";
import { WAIT_BETWEEN_RUNS_MINUTES } from "../models/types";
import { formatInterval } from "./responseTimeStats";

export interface TestProgress {
  percent: number;
  /** Index of the run being sent, or of the next run while waiting; the run count when all runs are done. */
  currentRun: number;
  promptsDone: number;
  waitingUntil: string | null;
  minutesLeft: number | null;
  callsDone: number;
  callsTotal: number;
}

/** Progress of a running test, derived from its result rows. */
export function testProgress(b: Benchmark, now = Date.now()): TestProgress {
  const prompts = b.prompts.length;
  const runCount = b.runs.length;
  const done = b.prompts.reduce((n, p) => n + p.runs.filter((r) => r.status !== "pending").length, 0);
  const completeRuns = b.runs.filter((r) => r.status === "complete").length;
  const currentRun = Math.min(completeRuns, runCount);
  const promptsDone = currentRun < runCount ? b.prompts.filter((p) => p.runs[currentRun]?.status !== "pending").length : prompts;
  // Only between runs: the next run starts WAIT_BETWEEN_RUNS_MINUTES after the runner saved the previous run's progress.
  // Results are saved when their call ends, so until the next run's first result arrives it's waiting or sending it.
  const due = currentRun > 0 && currentRun < runCount && promptsDone === 0 ? nextRunDue(b) : null;
  const waitingUntil = due && new Date(due).getTime() > now ? due : null;

  // Time per run from the completed runs' start times; before that, a rough guess of 10 s per prompt.
  const starts = b.runs.map((r) => r.startedOn).filter((s): s is string => Boolean(s)).map((s) => new Date(s).getTime()).sort((x, y) => x - y);
  const perRunMs = starts.length >= 2 ? (starts[starts.length - 1] - starts[0]) / (starts.length - 1) : prompts * 10_000 + WAIT_BETWEEN_RUNS_MINUTES * 60_000;
  const runsLeft = runCount - currentRun - (prompts ? promptsDone / prompts : 0);
  const minutesLeft = prompts ? Math.max(1, Math.round((runsLeft * perRunMs) / 60_000)) : null;
  return {
    percent: prompts ? Math.round((done / (prompts * runCount)) * 100) : 0, currentRun, promptsDone, waitingUntil, minutesLeft,
    callsDone: done, callsTotal: prompts * runCount,
  };
}

/** When the next run starts: WAIT_BETWEEN_RUNS_MINUTES after the run's last change (the runner's progress save). */
function nextRunDue(b: Benchmark): string | null {
  if (b.status !== "running" || !b.updatedOn) return null;
  const saved = new Date(b.updatedOn).getTime();
  return Number.isFinite(saved) ? new Date(saved + WAIT_BETWEEN_RUNS_MINUTES * 60_000).toISOString() : null;
}

export interface ProgressStep {
  title: string;
  /** What the step does, while it's active and there's no live status. */
  desc?: string;
  state: "done" | "active" | "pending";
  /** Live status of the active step (current run and prompt, or the wait until the next run). */
  status?: string;
}

const runLabel = (index: number) => `Run${String(index).padStart(3, "0")}`;
// With seconds: the wait between runs is 1 minute, so "15:12" for 15:12:58 would look like a missed start.
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" });

/**
 * The steps shown in the progress dialog, in the Agent Review Tool's stage format. The flow saves a prompt's result when
 * its call ends, so the prompt being sent is the one after the last saved result.
 */
export function progressSteps(b: Benchmark, p: TestProgress = testProgress(b)): ProgressStep[] {
  const prompts = b.prompts.length;
  const runCount = b.runs.length;
  // Started once the runner flow saves the first prompt's result; until then it starts and sends the first prompt.
  const started = p.callsDone > 0 || p.currentRun > 0 || b.runs.some((r) => r.status === "running");
  const allSent = p.currentRun >= runCount;
  // After the wait between runs the runner sends the next run's first prompt right away.
  const status = p.waitingUntil
    ? `Waiting ${formatInterval(WAIT_BETWEEN_RUNS_MINUTES)} — ${runLabel(p.currentRun)} starts at ${timeOf(p.waitingUntil)}`
    : `${runLabel(p.currentRun)} · Prompt ${Math.min(p.promptsDone + 1, prompts)} of ${prompts}`;
  return [
    { title: "Initializing the run", state: started ? "done" : "active", desc: started ? undefined : "Starting the runner flow and sending the first prompt" },
    { title: "Executing prompts", state: !started ? "pending" : allSent ? "done" : "active", status: started && !allSent ? status : undefined },
    { title: "Calculating response time metrics", state: allSent ? "active" : "pending" },
    // Done when the analysis is Completed (the dialog then marks every step completed).
    { title: "Complete", state: "pending" },
  ];
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "3 prompts · 3 runs": what the analysis covers, for the progress dialog's footer. */
export function runScopeSummary(b: Benchmark): string {
  return `${plural(b.prompts.length, "prompt")} · ${plural(b.runs.length, "run")}`;
}

/**
 * What cancelling does now, by run label: "Run000–Run002 are kept, Run003 finishes, and Run004–Run008 aren't sent."
 * The runner checks for a cancel before each run, so the run being sent finishes. A run without a saved result yet may not
 * have started (the result is saved when its call ends): it "finishes if it has started".
 */
export function cancelSummary(b: Benchmark, p: TestProgress = testProgress(b)): string {
  const runCount = b.runs.length;
  const range = (from: number, to: number) => (from === to ? runLabel(from) : `${runLabel(from)}–${runLabel(to)}`);
  const done = Math.min(p.currentRun, runCount);
  const parts: string[] = [];
  if (done > 0) parts.push(`${range(0, done - 1)} ${done === 1 ? "is" : "are"} kept`);
  const inProgress = done < runCount && !p.waitingUntil;
  if (inProgress) parts.push(`${runLabel(done)} finishes${p.promptsDone > 0 ? "" : " if it has started"}`);
  const next = inProgress ? done + 1 : done;
  if (next < runCount) parts.push(`${range(next, runCount - 1)} ${next === runCount - 1 ? "isn't" : "aren't"} sent`);
  const sentence = parts.length > 2 ? `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}` : parts.join(" and ");
  return `${sentence}. A cancelled run can't be resumed.`;
}
