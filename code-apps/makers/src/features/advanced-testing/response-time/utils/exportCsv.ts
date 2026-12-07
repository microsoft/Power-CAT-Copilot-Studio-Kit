import type { Benchmark } from "../models/types";
import { CV_BAND_LABEL, computePromptStats } from "./responseTimeStats";

/** CSV cell. Text starting with = + - @ (or tab/CR) is prefixed with ' so spreadsheets don't run it as a formula. */
export function csvCell(value: string | number | null): string {
  if (value === null) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * CSV with one row per prompt: agent-time statistics (Application Insights or transcript) and every run's agent time
 * (incl. Run000).
 */
export function buildBenchmarkCsv(benchmark: Benchmark): string {
  const label = (index: number) => `Run${String(index).padStart(3, "0")}`;
  const agentHeaders = benchmark.runs.map((r) => `${label(r.index)} agent time (ms)`);
  const header = ["Prompt", "Source", "Runs with agent time", "Mean agent time (ms)", "Median (ms)", "SD (ms)", "CV (%)", "Consistency",
    "Min (ms)", "Max (ms)", ...agentHeaders];
  const round = (v: number | null) => (v === null ? null : Math.round(v));
  const rows = benchmark.prompts.map((p) => {
    const s = computePromptStats(p.runs);
    return [p.text, p.source, s.n, round(s.mean), round(s.median), round(s.sd), s.cv === null ? null : Math.round(s.cv * 1000) / 10,
      CV_BAND_LABEL[s.band], round(s.min), round(s.max),
      ...p.runs.map((r) => r.agentMs)];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

/** Downloads the test's CSV in the browser. */
export function downloadBenchmarkCsv(benchmark: Benchmark): void {
  const url = URL.createObjectURL(new Blob([buildBenchmarkCsv(benchmark)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${benchmark.agentName.replace(/[\\/:*?"<>|]/g, "_")} - response time - ${benchmark.startedOn.slice(0, 10)}.csv`;
  link.click();
  // Revoking synchronously can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
