import type { BenchmarkPrompt, CvBand, PromptRunResult, PromptStats } from "../models/types";

export const CV_RED_THRESHOLD = 0.5;
export const CV_AMBER_THRESHOLD = 0.25;
export const OUTLIER_MEDIAN_FACTOR = 1.5;

/** Runs (Run000–Run008) that succeeded. Every run counts, Run000 included. */
function getSuccessfulRuns(runs: PromptRunResult[]): PromptRunResult[] {
  return runs.filter((r) => r.status === "success");
}

/** Successful runs with a positive agent time (from Application Insights or the transcript). */
export function getMeasuredRuns(runs: PromptRunResult[]): PromptRunResult[] {
  return getSuccessfulRuns(runs).filter((r) => r.agentMs !== null && r.agentMs > 0);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function mean(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((s, v) => s + v, 0) / values.length;
}

/**
 * CV band: agent time still awaited for a successful run is "awaiting"; fewer than 2 measured runs is "error" when
 * agent errors are why, else "insufficient"; ≥ 50% red; ≥ 25% amber; else green.
 */
export function getCvBand(cv: number | null, n: number, awaitingAgentTime = 0, agentErrors = 0): CvBand {
  if (awaitingAgentTime > 0) return "awaiting";
  if (n < 2 && agentErrors > 0) return "error";
  if (n < 2 || cv === null) return "insufficient";
  if (cv >= CV_RED_THRESHOLD) return "red";
  if (cv >= CV_AMBER_THRESHOLD) return "amber";
  return "green";
}

/**
 * Per-prompt statistics over the agent time of all runs (Run000–Run008): mean, median, sample SD (n − 1),
 * CV = SD ÷ mean, min, max and slow outliers (> 1.5 × median).
 */
export function computePromptStats(runs: PromptRunResult[]): PromptStats {
  const successful = getSuccessfulRuns(runs);
  const measured = getMeasuredRuns(runs);
  const awaitingAgentTime = successful.filter((r) => r.agentMs === null && r.agentTimeStatus === "pending").length;
  return summarize(runs, measured.map((r) => ({ runIndex: r.runIndex, value: r.agentMs as number })), awaitingAgentTime, true);
}

/**
 * Per-prompt statistics over the Copilot Credits that the calls reported (Microsoft Copilot Harness): mean, median,
 * sample SD, CV, min and max, as computePromptStats. No slow-run flags; credits aren't awaited, as Run an agent
 * reports them with the reply.
 */
export function computePromptCreditStats(runs: PromptRunResult[]): PromptStats {
  const values = runs.flatMap((r) => (typeof r.credits === "number" ? [{ runIndex: r.runIndex, value: r.credits }] : []));
  return summarize(runs, values, 0, false);
}

function summarize(runs: PromptRunResult[], points: { runIndex: number; value: number }[], awaitingAgentTime: number, flagOutliers: boolean): PromptStats {
  const values = points.map((p) => p.value);
  const n = values.length;
  const m = mean(values);
  const med = median(values);
  const sd = n >= 2 && m !== null ? Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1)) : null;
  const cv = sd !== null && m !== null && m > 0 ? sd / m : null;
  const outlierRunIndexes =
    flagOutliers && n >= 2 && med !== null
      ? points.filter((p) => p.value > OUTLIER_MEDIAN_FACTOR * med).map((p) => p.runIndex)
      : [];
  return {
    n,
    mean: m,
    median: med,
    sd,
    cv,
    min: n ? Math.min(...values) : null,
    max: n ? Math.max(...values) : null,
    // Agent errors aren't successful runs, so they're already left out of the values above.
    band: getCvBand(cv, n, awaitingAgentTime, runs.filter((r) => r.status === "error").length),
    outlierRunIndexes,
    awaitingAgentTime,
  };
}

/** 0.219 → "22%"; null → "—". */
export function formatCv(cv: number | null): string {
  return cv === null ? "—" : `${Math.round(cv * 100)}%`;
}

export const CV_BAND_LABEL: Record<CvBand, string> = {
  red: "High variation",
  amber: "Medium variation",
  green: "Low variation",
  insufficient: "Insufficient data",
  awaiting: "Awaiting agent time",
  error: "Agent errors",
};

export const CV_BAND_COLOR: Record<CvBand, "danger" | "warning" | "success" | "informative"> = {
  red: "danger",
  amber: "warning",
  green: "success",
  insufficient: "informative",
  awaiting: "informative",
  error: "danger",
};

/** Bands shown as a label only (no CV value). */
export const isUnratedBand = (band: CvBand): boolean => band === "insufficient" || band === "awaiting" || band === "error";

/** 60 → "1 hour", 30 → "30 minutes". */
export function formatInterval(minutes: number): string {
  if (minutes < 60) return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  const hours = minutes / 60;
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

/** ISO → "Nov 3, 2026, 2:15 PM" in the user's locale; null → "—". */
export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Milliseconds as seconds, e.g. 9976 → "9.98". */
export function formatSeconds(ms: number, digits = 2): string {
  return (ms / 1000).toFixed(digits);
}

/** "Run001" style label of a run (Run000 is the first). */
export function formatRunLabel(runIndex: number): string {
  return `Run${String(runIndex).padStart(3, "0")}`;
}

/** Copilot Credits with 2 decimals, e.g. 12.9518 → "12.95". */
export function formatCredits(credits: number): string {
  return credits.toFixed(2);
}

/** The Copilot Credits of the calls that reported them; null when none did. */
function sumCredits(results: (PromptRunResult | undefined)[]): number | null {
  const values = results.map((r) => r?.credits).filter((c): c is number => typeof c === "number");
  return values.length ? values.reduce((sum, c) => sum + c, 0) : null;
}

/** A run's Copilot Credits (0 = Run000): the sum over its prompt calls; null when none reported any. */
export function runCredits(prompts: Pick<BenchmarkPrompt, "runs">[], runIndex: number): number | null {
  return sumCredits(prompts.map((p) => p.runs.find((r) => r.runIndex === runIndex)));
}

/** The Copilot Credits of all runs; null when no call reported any. */
export function totalCredits(prompts: Pick<BenchmarkPrompt, "runs">[]): number | null {
  return sumCredits(prompts.flatMap((p) => p.runs));
}
