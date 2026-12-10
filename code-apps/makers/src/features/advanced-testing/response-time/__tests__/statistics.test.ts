import { describe, expect, it } from "vitest";
import type { Benchmark, BenchmarkPrompt, PromptRunResult } from "../models/types";
import { buildBenchmarkCsv, csvCell } from "../utils/exportCsv";
import { cancelSummary, progressSteps, runScopeSummary, testProgress } from "../utils/testProgress";
import { computePromptCreditStats, computePromptStats, formatCv, formatInterval, formatRunLabel, getCvBand } from "../utils/responseTimeStats";

/** `values` are agent times (App Insights or transcript); null = failed run. */
function runs(values: (number | null)[], overrides: Partial<PromptRunResult>[] = []): PromptRunResult[] {
  return values.map((v, i) => ({
    runIndex: i,
    status: v === null ? "failed" : "success",
    agentMs: v,
    agentTimeStatus: v === null ? "pending" : "done",
    agentTimeSource: v === null ? null : "transcripts",
    ...overrides[i],
  }));
}

function prompt(values: (number | null)[], overrides: Partial<PromptRunResult>[] = []): BenchmarkPrompt {
  return { index: 0, text: "t", source: "manual", runs: runs(values, overrides) };
}

function test(prompts: BenchmarkPrompt[], over: Partial<Benchmark> = {}): Benchmark {
  return {
    id: "t1", agentId: "a1", agentName: "Agent", dataSource: "transcripts",
    status: "completed", startedOn: "2026-11-02T09:00:00Z", updatedOn: null,
    runs: Array.from({ length: 9 }, (_, i) => ({ index: i, status: "complete" as const, startedOn: new Date(Date.UTC(2026, 10, 2, 9 + i)).toISOString() })),
    prompts,
    ...over,
  };
}

describe("computePromptStats", () => {
  it("matches the worked example and counts every run, Run000 included", () => {
    const stats = computePromptStats(runs([3400, 3200, 3400, 2900, 3100, 5200, 3000, 3300, 3100]));
    expect(stats.n).toBe(9);
    expect(stats.mean).toBe(3400);
    expect(stats.sd).toBeCloseTo(696.42, 2);
    expect(stats.cv).toBeCloseTo(0.2048, 4);
    expect(stats.band).toBe("green");
    expect(stats.median).toBe(3200);
    expect(stats.min).toBe(2900);
    expect(stats.max).toBe(5200);
    expect(stats.outlierRunIndexes).toEqual([5]);
  });

  it("excludes failed runs and needs at least two runs for CV", () => {
    expect(computePromptStats(runs([5000, null, 2700, null, null, null, null, null, null]))).toMatchObject({ n: 2, mean: 3850 });
    const stats = computePromptStats(runs([null, null, 2700, null, null, null, null, null, null]));
    expect(stats.n).toBe(1);
    expect(stats.mean).toBe(2700);
    expect(stats.cv).toBeNull();
    expect(stats.band).toBe("insufficient");
  });

  it("waits for pending agent times and leaves unavailable ones out", () => {
    const awaiting = computePromptStats(runs([3000, 2000, 2100, 2000], [{}, {}, {}, { agentMs: null, agentTimeStatus: "pending" }]));
    expect(awaiting).toMatchObject({ n: 3, awaitingAgentTime: 1, band: "awaiting" });
    const unavailable = computePromptStats(runs([3000, 2000, 2100, 2000], [{}, {}, {}, { agentMs: null, agentTimeStatus: "unavailable" }]));
    expect(unavailable).toMatchObject({ n: 3, awaitingAgentTime: 0, band: "green" });
  });

  it("leaves agent errors out of the mean, SD, CV and median, and shows Errors when fewer than 2 runs are left", () => {
    const err = { status: "error" as const, agentMs: null, agentTimeStatus: "unavailable" as const };
    const withErrors = computePromptStats(runs([3000, 2000, 9000, 2000], [{}, {}, err, {}]));
    expect(withErrors).toMatchObject({ n: 3, median: 2000, band: "green" });
    expect(withErrors.mean).toBeCloseTo(2333.33, 1);
    expect(computePromptStats(runs([3000, 9000, 9000], [{}, err, err]))).toMatchObject({ n: 1, cv: null, band: "error" });
  });

  it("returns empty stats when nothing was measured", () => {
    expect(computePromptStats(runs([null]))).toMatchObject({ n: 0, mean: null, cv: null, band: "insufficient" });
  });
});

describe("computePromptCreditStats", () => {
  it("summarizes the Copilot Credits the calls reported, without waiting for agent time or flagging slow runs", () => {
    const stats = computePromptCreditStats(runs([3000, 2000, null, 2000], [
      { credits: 2, agentMs: null, agentTimeStatus: "pending" }, { credits: 4 }, {}, { credits: 12 },
    ]));
    expect(stats).toMatchObject({ n: 3, mean: 6, median: 4, min: 2, max: 12, awaitingAgentTime: 0, outlierRunIndexes: [] });
    expect(stats.sd).toBeCloseTo(5.2915, 4);
    expect(stats.band).toBe("red");
    expect(computePromptCreditStats(runs([3000]))).toMatchObject({ n: 0, mean: null, band: "insufficient" });
  });
});

describe("getCvBand", () => {
  it("applies the 25% / 50% thresholds", () => {
    expect(getCvBand(0.5, 8)).toBe("red");
    expect(getCvBand(0.4999, 8)).toBe("amber");
    expect(getCvBand(0.25, 8)).toBe("amber");
    expect(getCvBand(0.2499, 8)).toBe("green");
    expect(getCvBand(0.9, 1)).toBe("insufficient");
    expect(getCvBand(0.9, 8, 1)).toBe("awaiting");
  });
});

describe("formatting", () => {
  it("formats CV, intervals and run labels", () => {
    expect(formatCv(0.219)).toBe("22%");
    expect(formatInterval(30)).toBe("30 minutes");
    expect(formatInterval(60)).toBe("1 hour");
    expect(formatInterval(480)).toBe("8 hours");
    expect(formatRunLabel(3)).toBe("Run003");
  });
});

describe("CSV export", () => {
  it("neutralises spreadsheet formulas and quotes special characters", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-5 items")).toBe("'-5 items");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell("a,b")).toBe("\"a,b\"");
    expect(csvCell(null)).toBe("");
  });

  it("writes one row per prompt with Run000-Run008", () => {
    const csv = buildBenchmarkCsv(test([prompt([3000, 2000, 2100, 1900, 2000, 2050, 1950, 2000, 2100])]));
    const [header, row] = csv.split("\n");
    expect(header.split(",")).toHaveLength(10 + 9);
    expect(header).not.toMatch(/end-to-end|overhead/i);
    expect(row.startsWith("t,manual,9,")).toBe(true);
  });
});

describe("testProgress", () => {
  const pending = (runIndex: number): PromptRunResult => ({ runIndex, status: "pending", agentMs: null, agentTimeStatus: "pending", agentTimeSource: null });
  const ok = (runIndex: number): PromptRunResult => ({ ...pending(runIndex), status: "success", agentMs: 2000, agentTimeStatus: "done" });
  // `updatedOn`: the runner's last progress save (the next run starts 1 minute later). The flow saves a prompt's result
  // when its call ends, so the current run is "running" once one of its prompts has a result.
  const build = (completeRuns: number, currentDone: number, updatedOn: string | null): Benchmark => test(
    [0, 1].map((i) => ({ index: i, text: `p${i}`, source: "manual" as const,
      runs: Array.from({ length: 9 }, (_, r) => (r < completeRuns || (r === completeRuns && i < currentDone) ? ok(r) : pending(r))) })),
    {
      status: "running", updatedOn,
      runs: Array.from({ length: 9 }, (_, index) => {
        const current = index === completeRuns && currentDone > 0;
        return { index, status: index < completeRuns ? "complete" as const : current ? "running" as const : "pending" as const,
          startedOn: index < completeRuns || current ? new Date(Date.UTC(2026, 10, 4, 10, index * 3)).toISOString() : null };
      }),
    });

  it("counts finished prompt calls and the prompt being sent", () => {
    const p = testProgress(build(3, 1, null), Date.UTC(2026, 10, 4, 10, 10));
    expect(p).toMatchObject({ percent: Math.round((7 / 18) * 100), currentRun: 3, promptsDone: 1, waitingUntil: null });
    expect(p.minutesLeft).toBe(Math.round((5.5 * 3)));
  });

  it("reports the wait between runs until the next run starts, 1 minute after the runner saved the progress", () => {
    const saved = new Date(Date.UTC(2026, 10, 4, 10, 11)).toISOString();
    const next = new Date(Date.UTC(2026, 10, 4, 10, 12)).toISOString();
    expect(testProgress(build(4, 0, saved), Date.UTC(2026, 10, 4, 10, 11, 30)).waitingUntil).toBe(next);
    expect(testProgress(build(4, 0, saved), Date.UTC(2026, 10, 4, 10, 13)).waitingUntil).toBeNull();

    // The dialog's status: the start time with seconds, then the first prompt once it has passed (the runner sends it right away).
    const waiting = build(4, 0, new Date(Date.UTC(2026, 10, 4, 10, 11, 58)).toISOString());
    const at = (ms: number) => progressSteps(waiting, testProgress(waiting, ms))[1].status;
    expect(at(Date.UTC(2026, 10, 4, 10, 12, 30))).toMatch(/^Waiting 1 minute — Run004 starts at .*:58\b/);
    expect(at(Date.UTC(2026, 10, 4, 10, 13, 5))).toBe("Run004 · Prompt 1 of 2");
  });

  it("lists the initializing, executing, metrics and complete steps shown in the progress dialog", () => {
    const t = build(3, 1, null);
    const steps = progressSteps(t, testProgress(t, Date.UTC(2026, 10, 4, 10, 10)));
    expect(steps.map((s) => s.title)).toEqual(["Initializing the run", "Executing prompts", "Calculating response time metrics", "Complete"]);
    expect(steps.map((s) => s.state)).toEqual(["done", "active", "pending", "pending"]);
    expect(steps[1]).toMatchObject({ title: "Executing prompts", status: "Run003 · Prompt 2 of 2" });
    expect(steps.every((s) => s.desc === undefined)).toBe(true);
    // No result yet: the runner flow is starting and sending the first prompt.
    const starting = progressSteps(build(0, 0, null));
    expect(starting.map((s) => s.state)).toEqual(["active", "pending", "pending", "pending"]);
    expect(starting[0].desc).toBe("Starting the runner flow and sending the first prompt");
    // The first prompt's result is saved: initializing is over.
    const firstSaved = progressSteps(build(0, 1, null));
    expect(firstSaved.map((s) => s.state)).toEqual(["done", "active", "pending", "pending"]);
    expect(firstSaved[1].status).toBe("Run000 · Prompt 2 of 2");
    expect(progressSteps(build(9, 0, null)).map((s) => s.state)).toEqual(["done", "done", "active", "pending"]);
    expect(runScopeSummary(t)).toBe("2 prompts · 9 runs");
  });

  it("says by run label what cancelling keeps, finishes and skips", () => {
    const t = build(3, 1, null);
    expect(cancelSummary(t, testProgress(t, Date.UTC(2026, 10, 4, 10, 10))))
      .toBe("Run000–Run002 are kept, Run003 finishes, and Run004–Run008 aren't sent. A cancelled run can't be resumed.");
    const waiting = build(1, 0, new Date(Date.UTC(2026, 10, 4, 10, 11)).toISOString());
    expect(cancelSummary(waiting, testProgress(waiting, Date.UTC(2026, 10, 4, 10, 11))))
      .toBe("Run000 is kept and Run001–Run008 aren't sent. A cancelled run can't be resumed.");
    // The wait is over but no result of the next run is saved yet: the runner may already be sending it.
    expect(cancelSummary(waiting, testProgress(waiting, Date.UTC(2026, 10, 4, 10, 13))))
      .toBe("Run000 is kept, Run001 finishes if it has started, and Run002–Run008 aren't sent. A cancelled run can't be resumed.");
    const starting = build(0, 0, null);
    expect(cancelSummary(starting, testProgress(starting)))
      .toBe("Run000 finishes if it has started and Run001–Run008 aren't sent. A cancelled run can't be resumed.");
  });
});