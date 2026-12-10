// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { RunsTable } from "../components/RunsTable";
import type { Benchmark, BenchmarkStatus, PromptRunResult, ResultsMetric } from "../models/types";

// The run details drawer reads transcripts through the service layer (not used here; keeps the Power Apps SDK out).
vi.mock("../services", () => ({ responseTimeService: {}, USES_SAMPLE_DATA: true }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const result = (runIndex: number, sent: boolean): PromptRunResult => ({
  runIndex, status: sent ? "success" : "pending", agentMs: sent ? 2000 : null, agentTimeStatus: sent ? "done" : "pending",
  agentTimeSource: sent ? "transcripts" : null,
});

/** 2 prompts x 4 runs; Run000-Run001 complete, Run002 sent for the first prompt only, Run003 not sent. */
function benchmark(status: BenchmarkStatus): Benchmark {
  return {
    id: "t1", agentId: "a1", agentName: "Agent", dataSource: "transcripts", status, startedOn: "2026-11-16T04:00:00Z", updatedOn: null,
    runs: [0, 1, 2, 3].map((index) => ({ index, status: index < 2 ? "complete" as const : "pending" as const, startedOn: null })),
    prompts: [0, 1].map((i) => ({
      index: i, text: `p${i}`, source: "manual" as const,
      runs: [0, 1, 2, 3].map((r) => result(r, r < 2 || (r === 2 && i === 0))),
    })),
  };
}

function render(b: Benchmark, metric?: ResultsMetric) {
  host = document.createElement("div");
  document.body.appendChild(host);
  const r = createRoot(host);
  root = r;
  act(() => r.render(<FluentProvider theme={webLightTheme}><RunsTable benchmark={b} metric={metric} /></FluentProvider>));
  const headers = Array.from(host.querySelectorAll("thead th")).map((th) => th.textContent ?? "");
  const cells = Array.from(host.querySelectorAll("tbody tr")).map((tr) => Array.from(tr.querySelectorAll("td")).slice(-4).map((td) => td.textContent ?? ""));
  return { headers: headers.slice(-4), cells };
}

describe("RunsTable runs that were never sent", () => {
  it("marks runs of a stopped analysis as partly sent / not sent, and their cells as Not sent", () => {
    const { headers, cells } = render(benchmark("failed"));
    expect(headers).toEqual(["Run000", "Run001", "Run002partly sent", "Run003not sent"]);
    expect(cells[0][3]).toBe("Not sent");
    expect(cells[1][2]).toBe("Not sent");
    expect(cells[0][2]).not.toBe("Not sent");
  });

  it("makes Failed, Timeout and n/a cells buttons that open run details; a saved reason becomes the button's description", () => {
    const b = benchmark("completed");
    b.prompts[0].runs[0] = { ...result(0, false), status: "failed", error: "Unauthorized" };
    b.prompts[0].runs[1] = { ...result(1, true), agentMs: null, agentTimeStatus: "unavailable", error: "Agent time not found: No transcript was saved." };
    b.prompts[1].runs[0] = { ...result(0, false), status: "timeout" };
    b.prompts[1].runs[1] = { ...result(1, false), status: "error", error: "Agent error: Error code: SystemError" };
    render(b);
    const rows = Array.from(host?.querySelectorAll("tbody tr") ?? []);
    const cell = (row: number, run: number) => rows[row].querySelectorAll("td")[rows[row].querySelectorAll("td").length - 4 + run];
    const button = (row: number, run: number) => cell(row, run).querySelector("button");
    expect(cell(0, 0).textContent).toBe("Failed");
    expect(button(0, 0)?.getAttribute("aria-label")).toBe("Run000: Failed. Show run details");
    expect(button(0, 0)?.getAttribute("aria-describedby")).toBeTruthy();
    expect(cell(0, 1).textContent).toBe("n/a");
    expect(button(0, 1)?.getAttribute("aria-label")).toBe("Run001: n/a, agent time not available. Show run details");
    expect(cell(1, 0).textContent).toBe("Timeout");
    expect(button(1, 0)?.getAttribute("aria-expanded")).toBe("false");
    expect(button(1, 0)?.getAttribute("aria-describedby")).toBeNull();
    expect(cell(1, 1).textContent).toBe("Error");
    expect(button(1, 1)?.getAttribute("aria-label")).toBe("Run001: Error, the agent answered with an error. Show run details");
    // Not-sent cells stay plain text.
    expect(button(0, 3)).toBeNull();
  });

  it("keeps pending for a running analysis", () => {
    const { headers, cells } = render(benchmark("running"));
    expect(headers[3]).toBe("Run003pending");
    expect(cells[0][3]).not.toContain("Not sent");
  });

  it("shows a CV still waiting for agent time as the hourglass, not the word Awaiting", () => {
    const b = benchmark("completed");
    b.prompts[0].runs[1] = { ...result(1, true), agentMs: null, agentTimeStatus: "pending" };
    render(b);
    const cvCell = host!.querySelectorAll("tbody tr")[0].querySelectorAll("td")[3];
    expect(cvCell.querySelector("svg")).not.toBeNull();
    expect(cvCell.textContent).toBe("Awaiting agent time");
    const runCell = host!.querySelectorAll("tbody tr")[0].querySelectorAll("td");
    expect(runCell[runCell.length - 3].querySelector("button")?.getAttribute("aria-label")).toBe("Run001: awaiting agent time. Show run details");
    expect(cvCell.querySelector(".fui-Badge")).toBeNull();
  });
});

describe("RunsTable Copilot Credits", () => {
  it("shows each run's Copilot Credits in a summary row under the prompts, for Microsoft Copilot Harness analyses only", () => {
    const b: Benchmark = { ...benchmark("completed"), harness: "githubCopilot" };
    b.prompts[0].runs[0] = { ...b.prompts[0].runs[0], credits: 12.9518 };
    b.prompts[1].runs[0] = { ...b.prompts[1].runs[0], credits: 7.5 };
    b.prompts[0].runs[1] = { ...b.prompts[0].runs[1], credits: 10 };
    render(b);
    // The table's footer, after the prompts (the body holds only the prompts).
    const footer = host!.querySelectorAll("tfoot tr");
    expect(footer).toHaveLength(1);
    const cells = Array.from(footer[0].querySelectorAll("td")).map((td) => td.textContent);
    expect(cells[0]).toBe("Copilot CreditsTotal 30.45");
    expect(footer[0].querySelector("td svg")).not.toBeNull();
    // Run000: both prompts; Run001: one call reported credits; Run002 and Run003: none.
    expect(cells.slice(-4)).toEqual(["20.45", "10.00", "—", "—"]);
    expect(Array.from(host!.querySelectorAll("tbody tr")).map((tr) => tr.querySelector("td")?.textContent)).toEqual(["p0", "p1"]);
    // It stays last when the prompts are sorted (Prompt, descending).
    act(() => (host!.querySelector("thead th") as HTMLElement).click());
    act(() => (host!.querySelector("thead th") as HTMLElement).click());
    expect(Array.from(host!.querySelectorAll("tbody tr")).map((tr) => tr.querySelector("td")?.textContent)).toEqual(["p1", "p0"]);
    expect(host!.querySelector("table")?.lastElementChild?.tagName).toBe("TFOOT");

    act(() => root?.unmount());
    host?.remove();
    render(benchmark("completed"));
    expect(host!.textContent).not.toContain("Copilot Credits");
    expect(host!.querySelector("tfoot")).toBeNull();
  });

  it("shows each call's Copilot Credits and their statistics in the credits view, for Microsoft Copilot Harness analyses only", () => {
    const b: Benchmark = { ...benchmark("completed"), harness: "githubCopilot" };
    b.prompts[0].runs[0] = { ...b.prompts[0].runs[0], credits: 2 };
    b.prompts[0].runs[1] = { ...b.prompts[0].runs[1], credits: 4 };
    b.prompts[0].runs[2] = { ...b.prompts[0].runs[2], status: "failed" };
    const { cells } = render(b, "credits");
    expect(cells[0].slice(0, 3)).toEqual(["2.00", "4.00", "Failed"]);
    expect(cells[1][0]).toBe("n/a");
    const firstRow = host!.querySelectorAll("tbody tr")[0].querySelectorAll("td");
    expect(firstRow[1].textContent).toBe("3.00");
    expect(firstRow[2].textContent).toBe("1.41");
    expect(firstRow[firstRow.length - 4].querySelector("button")?.getAttribute("aria-label")).toBe("Run000: 2.00 Copilot Credits. Show run details");

    // Standard agents always show response time.
    act(() => root?.unmount());
    host?.remove();
    const standard = render(benchmark("completed"), "credits");
    expect(standard.cells[0][0]).toBe("2.00");
    expect(host!.querySelectorAll("tbody tr")[0].querySelectorAll("td")[1].textContent).toBe("2.00");
    expect(host!.textContent).not.toContain("Copilot Credits");
  });
});
