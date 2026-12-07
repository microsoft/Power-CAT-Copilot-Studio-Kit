// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResponseTimeAgent } from "../models/types";

const { getEvaluationPrompts, createAgentConfiguration, getAgentConfiguration, updateAgentConfiguration, startBenchmark, testAgentConfigurationInput, testAgentConfiguration } = vi.hoisted(() => ({
  startBenchmark: vi.fn(),
  testAgentConfigurationInput: vi.fn(async () => {}),
  testAgentConfiguration: vi.fn(async () => {}),
  getAgentConfiguration: vi.fn(async (id: string) => ({
    id, hasSecret: true, name: "Hiring Agent config", agentName: "Hiring Agent",
    agentId: "00000000-0000-4000-8000-0000000000b1", dataverseUrl: "https://dev.crm.dynamics.com", applicationId: "11111111-2222-3333-4444-555555555555",
    tenantId: "sad", clientId: "11111111-2222-3333-4444-555555555555", secretLocation: "dataverse" as const, secret: "",
  })),
  updateAgentConfiguration: vi.fn(async () => {}),
  getEvaluationPrompts: vi.fn(async () => [{ id: "p1", text: "How do I apply?", source: "evaluation" as const }]),
  createAgentConfiguration: vi.fn(async () => "cfg-new"),
}));
vi.mock("../services", () => ({
  USES_SAMPLE_DATA: true,
  responseTimeService: {
    listAgents: async () => [],
    listEnvironments: async () => [],
    getCurrentEnvironmentId: async () => null,
    getSettings: async () => ({ maxPrompts: 15, runCount: 9 }),
    getRecentPrompts: async () => ({ prompts: [] }),
    listEvaluationTestSets: async () => [
      { id: "set-1", name: "Kit Eval Repro - Generative Answers (Excel) with a very long test set name", caseCount: 16 },
      { id: "set-2", name: "Evaluate Hiring Agent", caseCount: 10 },
    ],
    getEvaluationPrompts,
    createAgentConfiguration,
    getAgentConfiguration,
    updateAgentConfiguration,
    startBenchmark,
    testAgentConfigurationInput,
    testAgentConfiguration,
  },
}));
vi.mock("../../../../shared/utils/mda-navigation", () => ({ buildMdaUrl: () => null, navigateToMda: vi.fn() }));

const { TestSetup } = await import("../components/TestSetup");
const { isConnectionTested } = await import("../hooks/useConnectionTested");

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
// Each test is a new browser session: no connection tested yet.
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; sessionStorage.clear(); });
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

const BOT = "00000000-0000-4000-8000-0000000000b1";
const GUID = "11111111-2222-3333-4444-555555555555";
const agent: ResponseTimeAgent = {
  id: "bot1@env1", botId: "bot1", name: "Hiring Agent", schemaName: "cr_hiring", environmentId: "env1", environmentName: "Dev",
  environmentUrl: "https://dev.crm.dynamics.com", published: true, harness: "standard", dataSource: "transcripts",
};

describe("Test set picker", () => {
  it("is a Fluent Dropdown (its list stays on the screen) that loads the chosen test set's prompts", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={agent} onStarted={() => {}} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    act(() => (Array.from(host?.querySelectorAll("input[type='radio']") ?? []).find((i) => i.getAttribute("value") === "evaluation") as HTMLInputElement).click());
    await flush();

    // Not a native select, whose list the browser draws as wide as the longest option.
    expect(host.querySelector("select")).toBeNull();
    const picker = host.querySelector("button[aria-label='Evaluation test set']") as HTMLButtonElement;
    expect(picker.getAttribute("role")).toBe("combobox");
    expect(picker.textContent).toBe("Select a test set");
    act(() => picker.click());
    const options = Array.from(document.querySelectorAll("[role='option']"));
    expect(options.map((o) => o.textContent)).toEqual([
      "Kit Eval Repro - Generative Answers (Excel) with a very long test set name (16 test cases)", "Evaluate Hiring Agent (10 test cases)",
    ]);
    act(() => (options[1] as HTMLElement).click());
    await flush();
    expect(picker.textContent).toBe("Evaluate Hiring Agent (10 test cases)");
    expect(getEvaluationPrompts).toHaveBeenCalledWith(agent.id, "set-2");
  }, 60_000);
});

describe("Response time input info", () => {
  it("explains both inputs in a few words: no transcript fallback for Application Insights and no other feature named", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={agent} onStarted={() => {}} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    act(() => (host?.querySelector("button[aria-label='About response time input']") as HTMLButtonElement).click());
    await flush();
    expect(Array.from(document.querySelectorAll(".fui-PopoverSurface li")).map((li) => li.textContent)).toEqual([
      "Conversation transcripts: the time is read from the transcript Copilot Studio saves for each conversation.",
      "Application Insights: the time is read from the agent's telemetry. The agent must send it there (in Copilot Studio, Settings › Advanced › Application Insights).",
      "To use Application Insights, select New agent configuration and add the agent's Application Insights details.",
    ]);
  }, 60_000);
});

describe("New agent configuration", () => {
  it("opens a side panel with the agent's details filled in and saves the configuration there", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={{ ...agent, botId: BOT }} onStarted={() => {}} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    const open = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "New agent configuration") as HTMLButtonElement;
    expect(host.querySelector("a[target='_blank']")).toBeNull();
    act(() => open.click());
    await flush();

    const panel = document.querySelector("[role='dialog']") as HTMLElement;
    expect(panel.textContent).toContain("New agent configuration");
    const input = (label: string) => {
      const l = Array.from(panel.querySelectorAll("label")).find((x) => x.textContent?.replace("*", "").trim() === label) as HTMLLabelElement;
      return document.getElementById(l.htmlFor) as HTMLInputElement;
    };
    expect(input("Name").value).toBe("Hiring Agent");
    expect(input("Agent ID (botid)").value).toBe(BOT);
    expect(input("Dataverse URL").value).toBe("https://dev.crm.dynamics.com");
    // Field details are in info icons, not below the inputs; no configuration type or section headings; Key Vault can't be chosen.
    expect(panel.querySelector("button[aria-label='About Dataverse URL']")).not.toBeNull();
    expect(panel.textContent).not.toContain("The agent's environment.");
    expect(panel.textContent).not.toContain("Configuration type");
    expect(panel.textContent).not.toContain("Base configuration");
    const keyVault = Array.from(panel.querySelectorAll<HTMLInputElement>("input[type='radio']")).find((x) => x.value === "keyVault");
    expect(keyVault?.disabled).toBe(true);
    expect(Array.from(panel.querySelectorAll<HTMLInputElement>("input[type='radio']")).find((x) => x.checked)?.value).toBe("dataverse");

    const type = (label: string, value: string) => act(() => {
      const el = input(label);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = () => act(() => (Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Save") as HTMLButtonElement).click());
    const testConnection = () => act(() => (Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Test connection") as HTMLButtonElement).click());
    // Test connection first checks the Application Insights fields it needs.
    testConnection();
    await flush();
    expect(testAgentConfigurationInput).not.toHaveBeenCalled();
    expect(panel.textContent).toContain("Enter the Application Insights application ID.");

    type("App Insights Application ID", GUID);
    type("App Insights Tenant ID", GUID);
    type("App Insights Client ID", GUID);
    type("App Insights Secret", "secret-value");
    // Save stays disabled until Test connection passes for these details.
    save();
    await flush();
    expect(createAgentConfiguration).not.toHaveBeenCalled();
    expect((Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Save") as HTMLButtonElement).getAttribute("aria-disabled")).toBe("true");
    // A failed test shows the plain message only, not the service's text.
    testAgentConfigurationInput.mockRejectedValueOnce(Object.assign(new Error("No access token was issued with the Application Insights tenant ID, client ID and secret."),
      { name: "AppInsightsCheckError", title: "Sign-in failed", serviceReason: "Tenant 'x' not found.", details: "Plugin stack trace" }));
    testConnection();
    await flush();
    expect(panel.textContent).toContain("Connection failed: Sign-in failedNo access token was issued with the Application Insights tenant ID, client ID and secret.Error: Tenant 'x' not found.");
    expect(panel.textContent).not.toContain("Plugin stack trace");
    save();
    await flush();
    expect(createAgentConfiguration).not.toHaveBeenCalled();
    testConnection();
    await flush();
    expect(testAgentConfigurationInput).toHaveBeenLastCalledWith(expect.objectContaining({ applicationId: GUID, secret: "secret-value" }), undefined);
    expect(panel.textContent).toContain("Test connection succeeded");
    // Once it passed, Test connection is disabled until a tested detail changes.
    const testButton = () => Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Test connection") as HTMLButtonElement;
    expect(testButton().getAttribute("aria-disabled")).toBe("true");
    // Changing a tested detail needs a new test.
    type("App Insights Secret", "other");
    expect(panel.textContent).not.toContain("Test connection succeeded");
    expect(testButton().getAttribute("aria-disabled")).not.toBe("true");
    // Back to the details that passed: no new test needed.
    type("App Insights Secret", "secret-value");
    expect(panel.textContent).toContain("Test connection succeeded");
    expect(testButton().getAttribute("aria-disabled")).toBe("true");
    save();
    await flush();
    expect(createAgentConfiguration).toHaveBeenCalledWith(expect.objectContaining({
      name: "Hiring Agent", agentId: BOT, dataverseUrl: "https://dev.crm.dynamics.com", applicationId: GUID, secretLocation: "dataverse", secret: "secret-value",
    }));
    expect(document.querySelector("[role='dialog']")).toBeNull();
    // Saved only after the test passed: the new configuration counts as tested for the rest of the session.
    expect(isConnectionTested("cfg-new")).toBe(true);
  }, 60_000);

  it("points to the agent's existing configuration when Test connection finds one, instead of saving a second one", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={{ ...agent, botId: BOT }} onStarted={() => {}} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    act(() => (Array.from(host?.querySelectorAll("button") ?? []).find((b) => b.textContent === "New agent configuration") as HTMLButtonElement).click());
    await flush();
    const panel = document.querySelector("[role='dialog']") as HTMLElement;
    for (const [label, value] of [["App Insights Application ID", GUID], ["App Insights Tenant ID", GUID], ["App Insights Client ID", GUID], ["App Insights Secret", "s"]]) {
      act(() => {
        const l = Array.from(panel.querySelectorAll("label")).find((x) => x.textContent?.replace("*", "").trim() === label) as HTMLLabelElement;
        const el = document.getElementById(l.htmlFor) as HTMLInputElement;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    testAgentConfigurationInput.mockRejectedValueOnce(Object.assign(
      new Error("This agent already has the agent configuration \"Contoso Flights\". Close this panel and select Update agent configuration to add its Application Insights details."),
      { name: "AgentConfigurationConflictError", conflict: "agent", heading: "Agent configuration already exists" }));
    act(() => (Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Test connection") as HTMLButtonElement).click());
    await flush();
    expect(panel.textContent).toContain("Agent configuration already existsThis agent already has the agent configuration \"Contoso Flights\".");
    expect(panel.textContent).not.toContain("Connection failed");
    expect((Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Save") as HTMLButtonElement).getAttribute("aria-disabled")).toBe("true");
  }, 60_000);
});

describe("Start run", () => {
  it("still hands the run to the progress tracker when the page is left while it starts", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    let finish: (test: unknown) => void = () => {};
    startBenchmark.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const onStarted = vi.fn();
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={agent} onStarted={onStarted} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    act(() => (Array.from(host?.querySelectorAll("input[type='radio']") ?? []).find((i) => i.getAttribute("value") === "evaluation") as HTMLInputElement).click());
    await flush();
    act(() => (host?.querySelector("button[aria-label='Evaluation test set']") as HTMLButtonElement).click());
    act(() => (document.querySelectorAll("[role='option']")[1] as HTMLElement).click());
    await flush();
    act(() => (Array.from(host?.querySelectorAll("button") ?? []).find((b) => b.textContent === "Start run") as HTMLButtonElement).click());
    await flush();
    expect(startBenchmark).toHaveBeenCalledTimes(1);
    // Back is selected before the run is created: the page goes away.
    act(() => r.unmount());
    root = null;
    const test = { id: "run-1", agentName: "Hiring Agent" };
    await act(async () => { finish(test); await new Promise((res) => setTimeout(res, 0)); });
    expect(onStarted).toHaveBeenCalledWith(test);
  }, 60_000);

  it("with Application Insights, is enabled only after Test connection passes", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    startBenchmark.mockClear();
    startBenchmark.mockResolvedValueOnce({ id: "run-2", agentName: "Hiring Agent" });
    const configured: ResponseTimeAgent = { ...agent, dataSource: "appInsights", appInsightsConfigId: "cfg-1", appInsightsConfigName: "Hiring Agent config" };
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={configured} onStarted={() => {}} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    act(() => (Array.from(host?.querySelectorAll("input[type='radio']") ?? []).find((i) => i.getAttribute("value") === "evaluation") as HTMLInputElement).click());
    await flush();
    act(() => (host?.querySelector("button[aria-label='Evaluation test set']") as HTMLButtonElement).click());
    act(() => (document.querySelectorAll("[role='option']")[1] as HTMLElement).click());
    await flush();
    const button = (text: string) => Array.from(host?.querySelectorAll("button") ?? []).find((b) => b.textContent === text) as HTMLButtonElement;
    act(() => button("Start run").click());
    await flush();
    expect(startBenchmark).not.toHaveBeenCalled();
    expect(button("Start run").getAttribute("aria-disabled")).toBe("true");
    act(() => button("Test connection").click());
    await flush();
    expect(testAgentConfiguration).toHaveBeenCalledWith("cfg-1");
    expect(host.textContent).toContain("Test connection succeeded");
    act(() => button("Start run").click());
    await flush();
    expect(startBenchmark).toHaveBeenCalledWith(expect.objectContaining({ dataSource: "appInsights" }));
  }, 60_000);

  it("keeps a passed Test connection for the session: Test connection stays disabled and Start run waits only for prompts", async () => {
    testAgentConfiguration.mockClear();
    const configured: ResponseTimeAgent = { ...agent, dataSource: "appInsights", appInsightsConfigId: "cfg-1", appInsightsConfigName: "Hiring Agent config" };
    const openPage = () => {
      const el = document.createElement("div");
      document.body.appendChild(el);
      const r = createRoot(el);
      host = el;
      root = r;
      act(() => r.render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <FluentProvider theme={webLightTheme}><TestSetup agent={configured} onStarted={() => {}} /></FluentProvider>
        </QueryClientProvider>,
      ));
      return el;
    };
    let page = openPage();
    await flush();
    const button = (text: string) => Array.from(page.querySelectorAll("button")).find((b) => b.textContent === text) as HTMLButtonElement;
    expect(button("Test connection").getAttribute("aria-disabled")).not.toBe("true");
    act(() => button("Test connection").click());
    await flush();
    expect(button("Test connection").getAttribute("aria-disabled")).toBe("true");

    // The page is left and opened again (as after starting a run): the passed test still counts.
    act(() => root?.unmount());
    page.remove();
    page = openPage();
    await flush();
    expect(page.textContent).toContain("Test connection succeeded");
    expect(button("Test connection").getAttribute("aria-disabled")).toBe("true");
    expect(button("Start run").getAttribute("aria-disabled")).toBe("true");
    act(() => (Array.from(page.querySelectorAll("input[type='radio']")).find((i) => i.getAttribute("value") === "evaluation") as HTMLInputElement).click());
    await flush();
    act(() => (page.querySelector("button[aria-label='Evaluation test set']") as HTMLButtonElement).click());
    act(() => (document.querySelectorAll("[role='option']")[1] as HTMLElement).click());
    await flush();
    expect(button("Start run").getAttribute("aria-disabled")).not.toBe("true");
    expect(testAgentConfiguration).toHaveBeenCalledTimes(1);
  }, 60_000);
});

describe("Update agent configuration", () => {
  it("opens the agent's configuration in the side panel and saves the changes, keeping the saved secret", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const configured: ResponseTimeAgent = { ...agent, botId: BOT, dataSource: "appInsights", appInsightsConfigId: "cfg-1", appInsightsConfigName: "Hiring Agent config" };
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={configured} onStarted={() => {}} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    expect(Array.from(host.querySelectorAll("button")).some((b) => b.textContent === "New agent configuration")).toBe(false);
    act(() => (Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Update agent configuration") as HTMLButtonElement).click());
    // While the configuration loads, the panel is already open with a loader ...
    const panel = document.querySelector("[role='dialog']") as HTMLElement;
    expect(panel.textContent).toContain("Loading the agent configuration");
    await flush();
    expect(getAgentConfiguration).toHaveBeenCalledWith("cfg-1");
    // ... and the fields then appear in that same panel: it isn't closed and opened again.
    expect(document.querySelectorAll("[role='dialog']")).toHaveLength(1);
    expect(document.querySelector("[role='dialog']")).toBe(panel);
    expect(panel.textContent).toContain("Update agent configuration");
    expect(panel.textContent).not.toContain("Agent Insights; Response Analyzer");
    // The saved secret is kept when the field is left empty (explained in its info icon), so it isn't required.
    expect(panel.querySelector("button[aria-label='About App Insights Secret']")).not.toBeNull();
    expect(panel.textContent).not.toContain("Leave it empty to keep the saved secret.");
    const input = (label: string) => {
      const l = Array.from(panel.querySelectorAll("label")).find((x) => x.textContent?.replace("*", "").trim() === label) as HTMLLabelElement;
      return document.getElementById(l.htmlFor) as HTMLInputElement;
    };
    expect(input("Name").value).toBe("Hiring Agent config");
    // The saved secret shows masked, as on the Dataverse form (its value never reaches the browser).
    expect(input("App Insights Secret").value).toBe("");
    expect(input("App Insights Secret").placeholder).toMatch(/^•+$/);
    act(() => {
      const el = input("App Insights Tenant ID");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, GUID);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => (Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Test connection") as HTMLButtonElement).click());
    await flush();
    expect(testAgentConfigurationInput).toHaveBeenLastCalledWith(expect.objectContaining({ tenantId: GUID, secret: "" }), "cfg-1");
    act(() => (Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Save") as HTMLButtonElement).click());
    await flush();
    expect(updateAgentConfiguration).toHaveBeenCalledWith("cfg-1", expect.objectContaining({ tenantId: GUID, secret: "" }));
    expect(document.querySelector("[role='dialog']")).toBeNull();
  }, 60_000);

  it("completes the agent's configuration that has no Application Insights details instead of adding a new one", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    createAgentConfiguration.mockClear();
    updateAgentConfiguration.mockClear();
    testAgentConfiguration.mockClear();
    startBenchmark.mockClear();
    // Its App Insights details and agent name were cleared: nothing saved to keep.
    getAgentConfiguration.mockResolvedValueOnce({
      id: "cfg-2", hasSecret: false, name: "Contoso Flights", agentName: "", agentId: BOT, dataverseUrl: "https://dev.crm.dynamics.com",
      applicationId: "", tenantId: "", clientId: "", secretLocation: "dataverse" as const, secret: "",
    });
    const incomplete: ResponseTimeAgent = { ...agent, botId: BOT, incompleteConfigId: "cfg-2", incompleteConfigName: "Contoso Flights" };
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={incomplete} onStarted={() => {}} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    const buttons = () => Array.from(host?.querySelectorAll("button") ?? []);
    const button = (text: string) => buttons().find((b) => b.textContent === text) as HTMLButtonElement;
    // Found by its bot ID: Update, never New; Application Insights can be chosen, and Test connection says what's missing.
    expect(buttons().some((b) => b.textContent === "New agent configuration")).toBe(false);
    const appInsights = host.querySelector("input[type='radio'][value='appInsights']") as HTMLInputElement;
    expect(appInsights.disabled).toBe(false);
    act(() => appInsights.click());
    await flush();
    testAgentConfiguration.mockRejectedValueOnce(Object.assign(new Error("The agent configuration \"Contoso Flights\" has no App Insights Application ID, Tenant ID and Client ID. Select Update agent configuration, enter them, then test the connection again."),
      { name: "AppInsightsCheckError", title: "Application Insights details missing" }));
    act(() => button("Test connection").click());
    await flush();
    expect(testAgentConfiguration).toHaveBeenCalledWith("cfg-2");
    expect(host.textContent).toContain("Connection failed: Application Insights details missingThe agent configuration \"Contoso Flights\" has no App Insights Application ID, Tenant ID and Client ID.");
    expect(button("Start run").getAttribute("aria-disabled")).toBe("true");

    act(() => button("Update agent configuration").click());
    await flush();
    expect(getAgentConfiguration).toHaveBeenLastCalledWith("cfg-2");
    const panel = document.querySelector("[role='dialog']") as HTMLElement;
    expect(panel.textContent).toContain("Update agent configuration");
    const input = (label: string) => {
      const l = Array.from(panel.querySelectorAll("label")).find((x) => x.textContent?.replace("*", "").trim() === label) as HTMLLabelElement;
      return document.getElementById(l.htmlFor) as HTMLInputElement;
    };
    expect(input("Name").value).toBe("Contoso Flights");
    // The agent's name fills the cleared field; the secret must be entered (no saved one to keep).
    expect(input("Agent name").value).toBe("Hiring Agent");
    expect(input("App Insights Secret").placeholder).toBe("");
    const type = (label: string, value: string) => act(() => {
      const el = input(label);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const click = (text: string) => act(() => (Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === text) as HTMLButtonElement).click());
    type("App Insights Application ID", GUID);
    type("App Insights Tenant ID", GUID);
    type("App Insights Client ID", GUID);
    testAgentConfigurationInput.mockClear();
    click("Test connection");
    await flush();
    expect(testAgentConfigurationInput).not.toHaveBeenCalled();
    expect(panel.textContent).toContain("Enter the secret.");
    type("App Insights Secret", "secret-value");
    click("Test connection");
    await flush();
    expect(testAgentConfigurationInput).toHaveBeenLastCalledWith(expect.objectContaining({ applicationId: GUID, secret: "secret-value" }), "cfg-2");
    click("Save");
    await flush();
    expect(updateAgentConfiguration).toHaveBeenCalledWith("cfg-2", expect.objectContaining({ agentName: "Hiring Agent", applicationId: GUID, secret: "secret-value" }));
    expect(createAgentConfiguration).not.toHaveBeenCalled();
    expect(document.querySelector("[role='dialog']")).toBeNull();
  }, 60_000);

  it("enables Save only for changes, and a passed test of the saved configuration counts for the session", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    testAgentConfiguration.mockClear();
    testAgentConfigurationInput.mockClear();
    updateAgentConfiguration.mockClear();
    const saved = {
      id: "cfg-1", hasSecret: true, name: "Hiring Agent config", agentName: "Hiring Agent", agentId: BOT, dataverseUrl: "https://dev.crm.dynamics.com",
      applicationId: GUID, tenantId: GUID, clientId: GUID, secretLocation: "dataverse" as const, secret: "",
    };
    // Read again each time the panel opens.
    getAgentConfiguration.mockResolvedValueOnce(saved).mockResolvedValueOnce(saved);
    const configured: ResponseTimeAgent = { ...agent, botId: BOT, dataSource: "appInsights", appInsightsConfigId: "cfg-1", appInsightsConfigName: "Hiring Agent config" };
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><TestSetup agent={configured} onStarted={() => {}} /></FluentProvider>
      </QueryClientProvider>,
    ));
    await flush();
    const page = host;
    const pageButton = (text: string) => Array.from(page.querySelectorAll("button")).find((b) => b.textContent === text) as HTMLButtonElement;
    const openPanel = async () => {
      act(() => pageButton("Update agent configuration").click());
      await flush();
      return document.querySelector("[role='dialog']") as HTMLElement;
    };
    const panelButton = (panel: HTMLElement, text: string) => Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === text) as HTMLButtonElement;
    const description = (button: HTMLButtonElement) => document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent;

    let panel = await openPanel();
    // No changes: Save stays disabled, also after the connection test passes.
    expect(panelButton(panel, "Save").getAttribute("aria-disabled")).toBe("true");
    act(() => panelButton(panel, "Test connection").click());
    await flush();
    expect(testAgentConfigurationInput).toHaveBeenLastCalledWith(expect.objectContaining({ secret: "" }), "cfg-1");
    expect(panel.textContent).toContain("Test connection succeeded");
    expect(panelButton(panel, "Test connection").getAttribute("aria-disabled")).toBe("true");
    expect(panelButton(panel, "Save").getAttribute("aria-disabled")).toBe("true");
    expect(description(panelButton(panel, "Save"))).toBe("Save is enabled when you change the agent configuration.");
    // With its saved secret, the saved configuration itself was tested: the run page doesn't ask for another test.
    expect(page.textContent).toContain("Test connection succeeded");
    expect(pageButton("Test connection").getAttribute("aria-disabled")).toBe("true");

    // Opened again in the same session: the configuration as saved needs no new test, and still no Save without a change.
    act(() => (panel.querySelector("button[aria-label='Close']") as HTMLButtonElement).click());
    await flush();
    expect(document.querySelector("[role='dialog']")).toBeNull();
    panel = await openPanel();
    expect(panel.textContent).toContain("Test connection succeeded");
    expect(panelButton(panel, "Test connection").getAttribute("aria-disabled")).toBe("true");
    expect(panelButton(panel, "Save").getAttribute("aria-disabled")).toBe("true");
    // A change enables Save; the agent name isn't one of the details the connection test covers.
    act(() => {
      const label = Array.from(panel.querySelectorAll("label")).find((x) => x.textContent?.replace("*", "").trim() === "Agent name") as HTMLLabelElement;
      const el = document.getElementById(label.htmlFor) as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, "Hiring Agent v2");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(panelButton(panel, "Save").getAttribute("aria-disabled")).not.toBe("true");
    act(() => panelButton(panel, "Save").click());
    await flush();
    expect(updateAgentConfiguration).toHaveBeenCalledWith("cfg-1", expect.objectContaining({ agentName: "Hiring Agent v2", secret: "" }));
    expect(testAgentConfigurationInput).toHaveBeenCalledTimes(1);
    expect(testAgentConfiguration).not.toHaveBeenCalled();
  }, 60_000);
});
