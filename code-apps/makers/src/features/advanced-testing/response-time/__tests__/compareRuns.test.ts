import { describe, expect, it } from "vitest";
import type { PromptRunResult, RunStep, RunSteps } from "../models/types";
import {
  canCompareRuns, compareRunSteps, isNoLongerAvailable, defaultCompareRuns, flowCompareNotes, runStepsTarget, slowestIndex, slowestStepId,
} from "../utils/compareRuns";
import { sampleRunSteps } from "../services/mock/mockData";
import { unattributedMs } from "../utils/stepSources";

const run = (runIndex: number, agentMs: number | null, extra: Partial<PromptRunResult> = {}): PromptRunResult => ({
  runIndex, status: "success", agentMs, agentTimeStatus: agentMs === null ? "unavailable" : "done", agentTimeSource: "transcripts", conversationId: `conv-${runIndex}`, ...extra,
});
const step = (name: string, kind: RunStep["kind"], startMs: number, durationMs: number, depth = 0): RunStep => ({
  id: `${name}-${startMs}`, name, typeLabel: kind, kind, startMs, durationMs, depth, finished: true, failed: false,
});
const ready = (...steps: RunStep[]): RunSteps => ({ status: "ready", totalMs: Math.max(...steps.map((s) => s.startMs + s.durationMs)), steps });

describe("defaultCompareRuns", () => {
  it("picks the fastest, slowest and median timed runs with a conversation", () => {
    const runs = [run(0, 5000), run(1, 3000), run(2, 9000), run(3, 4000), run(4, null), run(5, 1000, { conversationId: null }), run(6, null, { status: "pending" })];
    // Timed: Run001 3.0 s, Run003 4.0 s, Run000 5.0 s, Run002 9.0 s → fastest, slowest, median (lower of the middle two).
    expect(defaultCompareRuns(runs)).toEqual([1, 2, 3]);
  });

  it("fills up with other runs that reached the agent when fewer than 3 have a time", () => {
    expect(defaultCompareRuns([run(0, 2000), run(1, null, { status: "failed" }), run(2, 1000, { conversationId: null })])).toEqual([0, 1]);
    expect(canCompareRuns([run(0, 2000), run(1, 1000, { conversationId: null })])).toBe(false);
    expect(canCompareRuns([run(0, 2000), run(1, null, { status: "timeout" })])).toBe(true);
  });
});

describe("slowestIndex", () => {
  it("marks the slowest value only when it is at least 1 s and 25% above the fastest", () => {
    expect(slowestIndex([1000, 3000])).toBe(1);
    expect(slowestIndex([1000, 1800])).toBeNull();
    expect(slowestIndex([10_000, 11_500])).toBeNull();
    expect(slowestIndex([0, 2000])).toBe(1);
    // Unknown (no transcript) is left out rather than counted as 0.
    expect(slowestIndex([null, 2000])).toBeNull();
    expect(slowestIndex([null, 1000, 3000])).toBe(2);
    expect(slowestIndex([4000])).toBeNull();
  });
});

describe("compareRunSteps and flow notes", () => {
  const a = ready(step("Search knowledge", "knowledge", 1000, 2000), step("Topic", "topic", 3000, 2000));
  const b = ready(
    step("Search knowledge", "knowledge", 1000, 4000), step("Search knowledge", "knowledge", 5000, 4000), step("Search knowledge", "knowledge", 9000, 4000),
    step("Inside", "knowledge", 9500, 1000, 1),
    step("Interview agent", "connectedAgent", 13_000, 1500),
    step("Topic", "topic", 14_500, 2000),
  );

  it("matches repeated top-level steps by occurrence, skips nested steps and leaves missing steps empty", () => {
    const rows = compareRunSteps([a, b, { status: "notSaved", totalMs: null, steps: [] }]);
    expect(rows.map((r) => r.name)).toEqual(["Search knowledge", "Topic", "Search knowledge", "Search knowledge", "Interview agent"]);
    expect(rows[0].cells).toEqual([{ durationMs: 2000, stepId: "Search knowledge-1000" }, { durationMs: 4000, stepId: "Search knowledge-1000" }, null]);
    expect(rows[0].slowestIndex).toBe(1);
    // Only b had a 2nd and 3rd search and the connected agent: nothing to compare them with.
    expect(rows[2]).toMatchObject({ cells: [null, { durationMs: 4000, stepId: "Search knowledge-5000" }, null], slowestIndex: null });
    expect(rows[4]).toMatchObject({ cells: [null, { durationMs: 1500, stepId: "Interview agent-13000" }, null], slowestIndex: null });
    // Equal in both runs with steps; the run without a transcript doesn't make them "slowest".
    expect(rows[1]).toMatchObject({ cells: [{ durationMs: 2000 }, { durationMs: 2000 }, null], slowestIndex: null });
  });

  it("notes in each run's flow which steps were slower than the same step in the other runs", () => {
    const rows = compareRunSteps([a, b]);
    const [notesA, notesB] = flowCompareNotes([a, b], rows);
    expect(notesA.size).toBe(0);
    expect(notesB.get("Search knowledge-1000")).toEqual(["Slower than in the other runs"]);
    // Extra steps only one run had aren't highlighted.
    expect(notesB.has("Search knowledge-5000")).toBe(false);
    expect(notesB.has("Interview agent-13000")).toBe(false);
  });

  it("doesn't add a run's extra reasoning to its first one (the fastest first reasoning isn't highlighted)", () => {
    const run2 = ready(step("Reasoning", "reasoning", 0, 1950), step("Search", "knowledge", 2000, 1760), step("Reasoning", "reasoning", 4000, 33_400));
    const run3 = ready(step("Reasoning", "reasoning", 0, 2310), step("Search", "knowledge", 2400, 2180));
    const run4 = ready(step("Reasoning", "reasoning", 0, 2060), step("Search", "knowledge", 2100, 1870));
    const notes = flowCompareNotes([run2, run3, run4], compareRunSteps([run2, run3, run4]));
    expect(notes.map((n) => n.size)).toEqual([0, 0, 0]);
  });

  it("finds the slowest top-level step", () => {
    expect(slowestStepId(b.steps)).toBe("Search knowledge-1000");
    expect(slowestStepId([step("Only", "topic", 0, 10)])).toBeNull();
  });
});

describe("runStepsTarget and sample steps", () => {
  it("needs a conversation", () => {
    expect(runStepsTarget({ agentId: "bot@env", environmentUrl: "https://org.crm.dynamics.com" }, run(1, 2000, { conversationId: null }))).toBeNull();
    expect(runStepsTarget({ agentId: "bot@env" }, run(1, 2000))).toEqual({ environmentUrl: "", agentId: "bot@env", conversationId: "conv-1", agentMs: 2000 });
  });

  it("reads the steps from Application Insights when the run's agent time comes from there", () => {
    const benchmark = { agentId: "bot@env", dataSource: "appInsights" as const, appInsightsConfig: { configId: "cfg" } };
    const startedOn = "2026-11-23T14:07:27Z";
    const appInsights = { configId: "cfg", startedOn };
    expect(runStepsTarget(benchmark, run(1, 2000, { agentTimeSource: "appInsights", startedOn }))?.appInsights).toEqual(appInsights);
    // Not read yet: the analysis's source decides.
    expect(runStepsTarget(benchmark, run(1, null, { agentTimeSource: null, startedOn }))?.appInsights).toEqual(appInsights);
    // Timed from the transcript (older analyses fell back to it): the transcript's steps.
    expect(runStepsTarget(benchmark, run(1, 2000, { agentTimeSource: "transcripts", startedOn }))?.appInsights).toBeUndefined();
    expect(runStepsTarget({ ...benchmark, appInsightsConfig: undefined }, run(1, 2000, { agentTimeSource: "appInsights", startedOn }))?.appInsights).toBeUndefined();
  });

  it("builds sample steps within the run's agent time, with unattributed time between them", () => {
    const steps = sampleRunSteps({ environmentUrl: "", agentId: "a", conversationId: "sample-1-3", agentMs: 7321 });
    expect(steps.status).toBe("ready");
    expect(Math.max(...steps.steps.map((s) => s.startMs + s.durationMs))).toBeLessThan(7321);
    expect(unattributedMs(steps.steps, 7321)).toBeGreaterThan(0);
    expect(steps.steps.filter((s) => s.kind === "knowledge")).toHaveLength(3);
    expect(sampleRunSteps({ environmentUrl: "", agentId: "a", conversationId: "x", agentMs: null }).status).toBe("notSaved");
  });
});

describe("isNoLongerAvailable", () => {
  const now = Date.parse("2026-12-30T10:00:00Z");
  const missing = (status: "notSaved" | "notLogged") => ({ status, totalMs: null, steps: [] });

  it("treats a missing transcript or Application Insights events as deleted only for an old run", () => {
    expect(isNoLongerAvailable(missing("notSaved"), "2026-11-16T04:00:00Z", now)).toBe(true);
    expect(isNoLongerAvailable(missing("notLogged"), "2026-11-16T04:00:00Z", now)).toBe(true);
    // A recent run's transcript or events can still arrive.
    expect(isNoLongerAvailable(missing("notSaved"), "2026-12-30T09:30:00Z", now)).toBe(false);
    expect(isNoLongerAvailable(missing("notSaved"), null, now)).toBe(false);
    expect(isNoLongerAvailable({ status: "noSteps", totalMs: 2000, steps: [] }, "2026-11-16T04:00:00Z", now)).toBe(false);
  });
});
