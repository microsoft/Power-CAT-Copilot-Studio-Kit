// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { Benchmark, ResponseTimeAgent } from "../models/types";
import { AgentsView } from "../components/AgentsView";

const agent: ResponseTimeAgent = {
  id: "bot1@env1", botId: "bot1", name: "Zava Agent", schemaName: "cr_zava", environmentId: "env1", environmentName: "Dev",
  environmentUrl: "https://dev.crm.dynamics.com", published: true, harness: "standard", dataSource: "transcripts",
};
const run = (id: string, startedOn: string): Benchmark => ({
  id, agentId: agent.id, agentName: agent.name, environmentUrl: agent.environmentUrl, dataSource: "transcripts", status: "completed", startedOn, updatedOn: null, runs: [], prompts: [],
});
const { runs } = vi.hoisted(() => {
  let resolve: (value: unknown) => void = () => {};
  const promise = new Promise((r) => { resolve = r; });
  return { runs: { promise, resolve } };
});

vi.mock("../services", () => ({
  USES_SAMPLE_DATA: true,
  responseTimeService: {
    listEnvironments: async () => [{ id: "env1", name: "Dev", url: "https://dev.crm.dynamics.com" }],
    listAgents: async () => [agent],
    listBenchmarks: () => runs.promise,
    getAgentLiveDetails: async () => ({ icons: {}, names: {} }),
    getCurrentEnvironmentId: async () => "env1",
    getSettings: async () => ({ maxPrompts: 15, runCount: 9 }),
  },
}));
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

describe("Agents grid while the runs load", () => {
  it("shows a loading View button and no 'Never' until the runs are read, then View (n)", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><MemoryRouter>
          <AgentsView onAnalyze={() => {}} onOpenResults={() => {}} />
        </MemoryRouter></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    const loading = host.querySelector("button[aria-label='Loading runs of Zava Agent']");
    expect(loading?.getAttribute("aria-disabled")).toBe("true");
    expect(loading?.querySelector("[role='progressbar']")).not.toBeNull();
    expect(host.textContent).not.toContain("Never");

    await act(async () => { runs.resolve([run("r1", "2026-11-23T10:00:00Z"), run("r2", "2026-11-22T10:00:00Z")]); });
    await flush();
    const view = host.querySelector("button[aria-label='View the latest run of Zava Agent']");
    expect(view?.textContent).toBe("View (2)");
    expect(view?.hasAttribute("disabled")).toBe(false);
    expect(host.querySelector("button[aria-label='Loading runs of Zava Agent']")).toBeNull();
  }, 60_000);
});

describe("Agents grid sort", () => {
  it("keeps the sort when the user opens a run and comes back, like the environment and search", async () => {
    sessionStorage.clear();
    const render = async () => {
      host = document.createElement("div");
      document.body.appendChild(host);
      const r = createRoot(host);
      root = r;
      act(() => r.render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <FluentProvider theme={webLightTheme}><MemoryRouter>
            <AgentsView onAnalyze={() => {}} onOpenResults={() => {}} />
          </MemoryRouter></FluentProvider>
        </QueryClientProvider>,
      ));
      await flush();
      return host;
    };
    const header = (h: HTMLElement) => Array.from(h.querySelectorAll<HTMLElement>("[role='columnheader']")).find((c) => c.textContent?.includes("Last analyzed"));

    let h = await render();
    expect(header(h)?.getAttribute("aria-sort")).toBe("none");
    const button = () => header(h)?.querySelector<HTMLElement>("button, [role='button']") ?? header(h);
    act(() => { button()?.click(); });
    act(() => { button()?.click(); });
    expect(header(h)?.getAttribute("aria-sort")).toBe("descending");

    // Leave (the page shows the run instead) and come back.
    act(() => root?.unmount()); host?.remove(); root = null;
    h = await render();
    expect(header(h)?.getAttribute("aria-sort")).toBe("descending");
  }, 60_000);
});
