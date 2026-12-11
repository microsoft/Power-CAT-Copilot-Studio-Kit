// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { Benchmark } from "../models/types";
import { CompareView } from "../components/CompareView";
import { ResultsView } from "../components/ResultsView";
import { formatDateTime } from "../utils/responseTimeStats";

const run = (id: string, startedOn: string, status: Benchmark["status"] = "completed"): Benchmark => ({
  id, agentId: "a@env", agentName: "German Agent", environmentUrl: "https://contoso.crm.dynamics.com",
  dataSource: "appInsights", status, startedOn, updatedOn: null, runs: [], prompts: [],
});
const noAgentTime = (runIndex: number) => ({
  runIndex, status: "success" as const, agentMs: null, agentTimeStatus: "unavailable" as const, agentTimeSource: null,
  error: "Agent time not found: Application Insights query failed: check the agent configuration (Application Insights client id, secret and access)",
});
const cancelled: Benchmark = {
  ...run("r4", "2026-11-24T08:30:00Z", "cancelled"),
  appInsightsConfig: { configId: "cfg-1" },
  runs: [{ index: 0, status: "complete", startedOn: "2026-11-24T08:30:00Z" }],
  prompts: [0, 1].map((index) => ({ index, text: `Prompt ${index}`, source: "manual" as const, runs: [noAgentTime(0)] })),
};
// Application Insights answered, but had no events for the conversations (the reason Enrich Agent Time saves).
const noEvents: Benchmark = {
  ...run("r5", "2026-12-02T05:45:00Z"),
  completedOn: "2026-12-02T05:52:10Z",
  appInsightsConfig: { configId: "cfg-1" },
  runs: [0, 1].map((index) => ({ index, status: "complete" as const, startedOn: "2026-12-02T05:45:00Z" })),
  prompts: [0, 1].map((index) => ({ index, text: `Prompt ${index}`, source: "manual" as const, runs: [0, 1].map((runIndex) => ({
    ...noAgentTime(runIndex), error: "Agent time not found: Application Insights had no events for this conversation. ",
  })) })),
};
const runs = [run("r1", "2026-11-23T12:18:00Z"), run("r2", "2026-11-23T11:33:00Z"), run("r3", "2026-11-23T10:46:00Z", "failed")];

vi.mock("../services", () => ({
  USES_SAMPLE_DATA: true,
  responseTimeService: {
    getBenchmark: async (id: string) => [...runs, cancelled, noEvents].find((r) => r.id === id) ?? null,
    listBenchmarks: async () => runs,
    getAgentLiveDetails: async () => ({ icons: {}, names: {} }),
    deleteBenchmarks: async () => 1,
    getRunnerFlowRun: async (analysis: Benchmark) => (analysis.id === "r5"
      ? { url: "https://make.powerautomate.com/environments/env-1/flows/flow-1/runs/run-5", matched: true }
      : { url: "https://make.powerautomate.com/environments/env-1/flows/flow-1/runs", matched: false }),
  },
}));
vi.mock("../../../../shared/utils/mda-navigation", () => ({ buildMdaUrl: (params: string) => `https://kit.crm.dynamics.com/main.aspx?${params}`, navigateToMda: vi.fn() }));
vi.mock("../context/responseAnalyzerRunnerContext", () => ({ useResponseAnalyzerRunner: () => ({ track: vi.fn() }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeAll(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

describe("Run picker", () => {
  it("searches runs like Agent Debugger's picker and keeps the selected run when closed without a choice", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const onSwitch = vi.fn();
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><MemoryRouter>
          <ResultsView benchmarkId="r1" onBack={() => {}} onSwitchBenchmark={onSwitch} onRunAgain={() => {}} onCompare={() => {}} />
        </MemoryRouter></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    const input = host.querySelector<HTMLInputElement>("input[role='combobox']") as HTMLInputElement;
    const selected = input.value;
    expect(selected).toContain("Completed");
    // Wide enough for the longest run label (date in the user's locale and status), so "Completed" isn't cut off.
    expect(input.size).toBeGreaterThanOrEqual(selected.length + 2);

    act(() => { input.click(); });
    expect(input.value).toBe("");
    expect(input.placeholder).toBe("Search by date or status…");
    expect(document.querySelectorAll("[role='option']")).toHaveLength(3);
    // The list is sized to its options (date + status badge), at least as wide as the input, so no date is cut off.
    expect((document.querySelector("[role='listbox']") as HTMLElement).style.minWidth).toBe(`${input.size}ch`);

    const setValue = (v: string) => act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, v);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    setValue("failed");
    expect(Array.from(document.querySelectorAll("[role='option']")).map((o) => o.textContent)).toEqual([expect.stringContaining("Failed")]);
    setValue("zzz");
    expect(document.querySelector("[role='option']")?.textContent).toBe("No run matches “zzz”");

    // Closed without a choice: the selected run is shown again, nothing switches.
    act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(input.value).toBe(selected);
    expect(onSwitch).not.toHaveBeenCalled();
  }, 60_000);
});

describe("Results without agent time", () => {
  const renderResults = async (benchmarkId: string): Promise<HTMLDivElement> => {
    const container = document.createElement("div");
    host = container;
    document.body.appendChild(container);
    const r = createRoot(container);
    root = r;
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><MemoryRouter>
          <ResultsView benchmarkId={benchmarkId} onBack={() => {}} onSwitchBenchmark={() => {}} onRunAgain={() => {}} onCompare={() => {}} />
        </MemoryRouter></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    return container;
  };
  const linkStartingWith = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll("a")).find((a) => a.textContent?.startsWith(text));

  it("says why agent time is missing and links to the agent configuration instead of 'No runs have an agent time yet'", async () => {
    const container = await renderResults("r4");
    const text = container.textContent ?? "";
    expect(text).toContain("Agent time couldn't be read from Application Insights");
    expect(text).toContain("Agent time could not be calculated for any of the 2 prompt calls, so they are shown as n/a and excluded from the statistics.");
    expect(text).toContain("tenant ID, client ID or secret");
    expect(text).not.toContain("No runs have an agent time yet");
    const link = linkStartingWith(container, "Open the agent configuration");
    expect(link?.getAttribute("href")).toBe("https://kit.crm.dynamics.com/main.aspx?pagetype=entityrecord&etn=cat_copilotconfiguration&id=cfg-1");
  }, 60_000);

  it("asks to verify the agent's Application Insights connection string, linked to Microsoft Learn, when there were no events", async () => {
    const container = await renderResults("r5");
    const text = container.textContent ?? "";
    expect(text).toContain("Agent time not available");
    expect(text).toContain("Agent time could not be calculated for any of the 4 prompt calls, so they are shown as n/a and excluded from the statistics. "
      + "No corresponding events were found in Application Insights. Verify that the agent has a valid Application Insights connection string "
      + "(opens in a new tab) configured.");
    const link = linkStartingWith(container, "Application Insights connection string");
    expect(link?.getAttribute("href")).toBe(
      "https://learn.microsoft.com/en-us/microsoft-copilot-studio/advanced-bot-framework-composer-capture-telemetry#connect-your-copilot-studio-agent-to-application-insights");
    expect(link?.getAttribute("target")).toBe("_blank");
    // The fix is in the agent (Copilot Studio), not in the agent configuration.
    expect(linkStartingWith(container, "Open the agent configuration")).toBeUndefined();
    // When all the prompts were sent, next to where the response times come from.
    expect(text).toContain(`Evaluated using Application Insights. Completed on ${formatDateTime("2026-12-02T05:52:10Z")}`);
  }, 60_000);

  it("shows no Completed on for a run whose prompts weren't all sent", async () => {
    const container = await renderResults("r4");
    expect(container.textContent).toContain("Evaluated using Application Insights");
    expect(container.textContent).not.toContain("Completed on");
  }, 60_000);

  it("links to the run of the flow that sent the prompts with an icon after Completed on, named on hover", async () => {
    const container = await renderResults("r5");
    const link = linkStartingWith(container, "Open flow run");
    expect(link?.getAttribute("href")).toBe("https://make.powerautomate.com/environments/env-1/flows/flow-1/runs/run-5");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
    // Only the icon, right after the completion time (no separator); its hidden text names it for screen readers.
    expect(link?.querySelector("svg")).not.toBeNull();
    expect(link?.parentElement?.textContent).toBe(
      `Evaluated using Application Insights. Completed on ${formatDateTime("2026-12-02T05:52:10Z")}Open flow run in Power Automate (opens in a new tab)`);
    // Hovering the icon shows its name.
    const tooltips = () => Array.from(document.querySelectorAll('[role="tooltip"]'), (t) => t.textContent);
    expect(tooltips()).not.toContain("Open flow run");
    act(() => { link?.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(tooltips()).toContain("Open flow run");
  }, 60_000);

  it("links to the flow's run history when the run's flow run isn't identified", async () => {
    const container = await renderResults("r4");
    expect(linkStartingWith(container, "Open flow run history")?.getAttribute("href")).toBe("https://make.powerautomate.com/environments/env-1/flows/flow-1/runs");
  }, 60_000);
});

describe("Compare runs page", () => {
  it("has a breadcrumb back to the agent's results and to the agents, and is opened from Compare next to Export CSV", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const toResults = vi.fn();
    const toAgents = vi.fn();
    const onCompare = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => r.render(
      <QueryClientProvider client={client}>
        <FluentProvider theme={webLightTheme}><MemoryRouter>
          <CompareView benchmarkId="r1" onBackToResults={toResults} onBackToAgents={toAgents} />
        </MemoryRouter></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    const crumbs = Array.from(host.querySelectorAll("nav[aria-label='Breadcrumb'] button")) as HTMLButtonElement[];
    expect(crumbs.map((b) => b.textContent)).toEqual(["Advanced Testing", "Response Analyzer", "German Agent", "Compare runs"]);
    act(() => crumbs[2].click());
    expect(toResults).toHaveBeenCalledTimes(1);
    act(() => crumbs[1].click());
    expect(toAgents).toHaveBeenCalledTimes(1);
    // No prompt with two runs yet: an empty state, not a blank page.
    expect(host.querySelector("[data-screen-id='benchmark-compare']")?.getAttribute("data-ui-state")).toBe("empty");

    act(() => r.render(
      <QueryClientProvider client={client}>
        <FluentProvider theme={webLightTheme}><MemoryRouter>
          <ResultsView benchmarkId="r1" onBack={() => {}} onSwitchBenchmark={() => {}} onRunAgain={() => {}} onCompare={onCompare} />
        </MemoryRouter></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    const actions = Array.from(host.querySelectorAll("button")).map((b) => b.textContent);
    expect(actions.indexOf("Compare")).toBe(actions.indexOf("Export CSV") - 1);
    // Nothing to compare in this run: the button stays focusable but disabled.
    const compare = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Compare");
    expect(compare?.getAttribute("aria-disabled")).toBe("true");
  }, 60_000);
});

describe("Deleting a run", () => {
  const render = (benchmarkId: string, props: Partial<{ onBack: () => void; onSwitchBenchmark: (id: string) => void }> = {}) => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><MemoryRouter>
          <ResultsView benchmarkId={benchmarkId} onBack={props.onBack ?? (() => {})} onSwitchBenchmark={props.onSwitchBenchmark ?? (() => {})}
            onRunAgain={() => {}} onCompare={() => {}} />
        </MemoryRouter></FluentProvider>
      </QueryClientProvider>,
    ));
  };

  it("goes to the agent's newest other run after deleting, not back to the deleted one", async () => {
    const onSwitch = vi.fn();
    render("r1", { onSwitchBenchmark: onSwitch });
    await flush();
    act(() => (host?.querySelector("button[aria-label='Delete this run']") as HTMLButtonElement).click());
    await flush();
    const confirm = Array.from(document.querySelectorAll("[role='alertdialog'] button, [role='dialog'] button")).find((b) => b.textContent === "Delete") as HTMLButtonElement;
    await act(async () => { confirm.click(); });
    await flush();
    expect(onSwitch).toHaveBeenCalledWith("r2");
  }, 60_000);

  it("says a run that no longer exists is gone, with a way back, instead of a load error", async () => {
    const onBack = vi.fn();
    render("deleted-run", { onBack });
    await flush();
    expect(host?.textContent).toContain("This run doesn't exist any more. It may have been deleted.");
    expect(host?.textContent).not.toContain("couldn't be loaded");
    act(() => (Array.from(host?.querySelectorAll("button") ?? []).find((b) => b.textContent === "Back to Response Analyzer") as HTMLButtonElement).click());
    expect(onBack).toHaveBeenCalled();
  }, 60_000);
});
