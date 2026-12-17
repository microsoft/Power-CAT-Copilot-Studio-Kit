// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgentAnalysisPage from "../AgentAnalysisPage";
import { agentAnalysisService } from "../services/AgentAnalysisService";
import { demoAgent, demoEnvironment } from "./fixtures";
import { analyzerAgentHref, analyzerAgentOf } from "../../utils/deep-link";
import { Clipped } from "../components/common";
import { DataTable } from "../components/DataTable";

const state = vi.hoisted(() => ({ scenario: "ready" }));
vi.mock("../services/AgentAnalysisService", async () => {
  const { createFixtureService } = await import("./fixtures");
  const progress = { found: [], done: true };
  return {
    agentAnalysisService: createFixtureService(() => state.scenario),
    environmentProgress: { subscribe: () => () => undefined, get: () => progress },
    lastEnvironment: () => null, rememberEnvironment: () => undefined,
    preferredEnvironment: (envs: { id: string }[]) => envs[0]?.id ?? null,
  };
});
vi.mock("../../../../shared/hooks/useFeatureTelemetry", () => ({ useFeatureTelemetry: () => undefined }));

let host: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function mount() {
  await act(async () => { root.render(<QueryClientProvider client={client}><main><AgentAnalysisPage /></main></QueryClientProvider>); });
}
async function waitForUI(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    assertion();
  }, { timeout: 5000 });
}
async function ready() {
  await waitForUI(() => expect(host.querySelector('[data-screen-id="agents"]')?.getAttribute("data-ui-state")).toBe("ready"));
}
function button(name: string) {
  const found = [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.getAttribute("aria-label") === name || b.textContent === name);
  if (!found) throw new Error(`Missing button: ${name}`);
  return found;
}
async function click(element: HTMLElement) { await act(async () => { element.click(); }); }
async function openAnalysis() {
  const link = [...host.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent === demoAgent)!;
  await click(link);
  await waitForUI(() => expect(host.querySelector('[data-screen-id="analysis"]')?.getAttribute("data-ui-state")).toBe("ready"));
}

beforeEach(() => {
  state.scenario = "ready";
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollTo = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
});
afterEach(async () => {
  vi.useRealTimers();
  await act(async () => { root.unmount(); });
  client.clear();
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Analyzer recovery and accessibility", { timeout: 15000 }, () => {
  it("shows a recoverable environment error rather than an endless loading state", async () => {
    state.scenario = "environment-error";
    await mount();
    await waitForUI(() => expect(host.querySelector('[data-screen-id="agents"]')?.getAttribute("data-ui-state")).toBe("error"));
    expect(host.textContent).toContain("Your environments couldn't be listed.");
    state.scenario = "ready";
    await click(button("Try again"));
    await ready();
  });

  it("does not label agents Not analyzed when saved analyses failed; retries the request", async () => {
    state.scenario = "saved-error";
    await mount();
    await waitForUI(() => expect(host.textContent).toContain("Couldn't load saved analyses."));
    expect(host.textContent).not.toContain("Not analyzed");
    state.scenario = "ready";
    await click(button("Try again"));
    await ready();
    expect(host.textContent).toContain(demoAgent);
  });

  it("shows setup request errors without falsely reporting missing installation", async () => {
    state.scenario = "setup-error";
    await mount();
    await ready();
    await click(button("Setup"));
    await waitForUI(() => expect(host.textContent).toContain("Couldn't read the setup."));
    expect(host.textContent).not.toContain("Not installed");
    state.scenario = "ready";
    await click(button("Try again"));
    await waitForUI(() => expect(host.textContent).toContain("Sample Dataverse connection"));
  });

  it("opens setup information without toggling its disclosure", async () => {
    await mount(); await ready(); await click(button("Setup"));
    const disclosure = button("Connection References");
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
    await click(button("About Connection References"));
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.textContent).toContain("Analyses run as this connection's account.");
    await click(disclosure);
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
  });

  it("lets the environment search be cleared instead of restoring the selected name", async () => {
    await mount(); await ready();
    const box = host.querySelector<HTMLInputElement>('input[aria-label="Environment"]')!;
    await waitForUI(() => expect(box.value).toBe(demoEnvironment.name));
    const type = async (text: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, text);
        box.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    await type("Syn");
    expect(box.value).toBe("Syn");
    await type("");
    expect(box.value).toBe("");
  });

  it("keeps incomplete-analysis warnings until dismissed and associates the selected tabs", async () => {
    await mount(); await ready(); await openAnalysis();
    expect(host.textContent).toContain("couldn't be analyzed");
    vi.useFakeTimers();
    await act(async () => { await vi.advanceTimersByTimeAsync(11000); });
    expect(host.textContent).toContain("couldn't be analyzed");
    vi.useRealTimers();
    for (const tab of host.querySelectorAll('[role="tab"][aria-selected="true"]')) {
      const panel = document.getElementById(tab.getAttribute("aria-controls")!);
      expect(panel?.getAttribute("aria-labelledby")).toBe(tab.id);
    }
    expect(document.querySelectorAll("main")).toHaveLength(1);
    await click(button("Dismiss incomplete analysis warning"));
    expect(host.textContent).not.toContain("couldn't be analyzed");
  });

  it("offers a count retry and never enables Analyze after a failed count", async () => {
    state.scenario = "count-error";
    const preview = vi.spyOn(agentAnalysisService, "preview");
    await mount(); await ready(); await openAnalysis();
    await click(button("Analyze again"));
    await waitForUI(() => expect(document.body.textContent).toContain("Couldn't count conversations."));
    expect((button("Analyze") as HTMLButtonElement).disabled).toBe(true);
    const previous = preview.mock.calls.length;
    state.scenario = "ready";
    await click(button("Try again"));
    await waitForUI(() => expect((button("Analyze") as HTMLButtonElement).disabled).toBe(false));
    expect(preview.mock.calls.length).toBeGreaterThan(previous);
  });

  it("opens clipped cell text without activating its drill-through row", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
    const drill = vi.fn();
    await act(async () => root.render(<DataTable items={["A long synthetic prompt"]} getRowId={(r) => r}
      ariaLabel="Synthetic grid" onRowClick={drill}
      columns={[{ key: "text", label: "Prompt", width: 200, render: (r) => <Clipped text={r} /> }]} />));
    const trigger = host.querySelector<HTMLElement>('[role="button"][aria-label^="Show full text"]')!;
    expect(trigger.tabIndex).toBe(0);
    await click(trigger);
    const surface = document.querySelector<HTMLElement>(".fui-PopoverSurface")!;
    expect(surface.textContent).toBe("A long synthetic prompt");
    await click(surface);
    expect(drill).not.toHaveBeenCalled();
  });

  it.each(["null", "capped"])("renders synthetic %s results without losing their state", async (scenario) => {
    state.scenario = scenario;
    await mount(); await ready(); await openAnalysis();
    expect(host.textContent).not.toContain("Something went wrong");
    if (scenario === "capped") expect(host.textContent).toContain("Analyze next 10,000");
    else expect(host.textContent).not.toContain("NaN");
  });
});

describe("Links to an agent's analysis", { timeout: 15000 }, () => {
  const linkedAgent = () => analyzerAgentOf(new URLSearchParams(window.location.hash.split("?")[1] ?? ""));
  afterEach(() => { window.history.replaceState(null, "", "#"); });

  it("opens the linked agent, and the URL follows the agent that's open", async () => {
    window.history.replaceState(null, "", analyzerAgentHref({ environmentId: demoEnvironment.id, agent: demoAgent }));
    await mount();
    await waitForUI(() => expect(host.querySelector('[data-screen-id="analysis"]')?.getAttribute("data-ui-state")).toBe("ready"));
    expect(host.querySelector("h1")?.textContent).toBe(demoAgent);

    const crumb = [...host.querySelectorAll<HTMLElement>("a, button")].find((e) => e.textContent === "Agent Debugger")!;
    await click(crumb);
    await ready();
    expect(linkedAgent()).toBeNull();

    await openAnalysis();
    expect(linkedAgent()).toEqual({ environmentId: demoEnvironment.id, agent: demoAgent });
  });

  it("opens the agent a Back or Forward entry names when another agent or none is open", async () => {
    window.history.replaceState(null, "", "#/agent-debugger");
    await mount(); await ready();
    const entry = { agentAnalysisScreen: "analysis" };
    await act(async () => {
      window.history.pushState(entry, "", analyzerAgentHref({ environmentId: demoEnvironment.id, agent: demoAgent }));
      window.dispatchEvent(new PopStateEvent("popstate", { state: entry }));
    });
    await waitForUI(() => expect(host.querySelector('[data-screen-id="analysis"]')?.getAttribute("data-ui-state")).toBe("ready"));
    expect(host.querySelector("h1")?.textContent).toBe(demoAgent);
    expect(linkedAgent()).toEqual({ environmentId: demoEnvironment.id, agent: demoAgent });
  });

  it("continues the history depth of the entry Back from a conversation returns to", async () => {
    window.history.replaceState({ agentAnalysis: 1 }, "", analyzerAgentHref({ environmentId: demoEnvironment.id, agent: demoAgent }));
    await mount();
    await waitForUI(() => expect(host.querySelector('[data-screen-id="analysis"]')?.getAttribute("data-ui-state")).toBe("ready"));
    const tab = (label: string) => [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.startsWith(label))!;
    await click(tab("Conversations"));
    expect(tab("Conversations").getAttribute("aria-selected")).toBe("true");
    expect((window.history.state as { agentAnalysis?: number }).agentAnalysis).toBe(2);
    await act(async () => { window.history.back(); });
    await waitForUI(() => expect(tab("General").getAttribute("aria-selected")).toBe("true"));
  });
});
