// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CompareRunsView } from "../components/CompareRunsView";
import { CompareFlows } from "../components/CompareFlows";
import { ExecutionFlow } from "../components/ExecutionFlow";
import { AgentReply } from "../components/RunDetailsMessages";
import { RunsTable } from "../components/RunsTable";
import { useKeepNavInPlace } from "../hooks/useKeepNavInPlace";
import type { Benchmark, RunSteps, RunStepsTarget } from "../models/types";

const { getRunSteps } = vi.hoisted(() => ({
  // Sample steps sized from the stored agent time: a knowledge search, with 0.5 s unattributed before and after it.
  getRunSteps: vi.fn(async (target: RunStepsTarget): Promise<RunSteps> => {
    const total = target.agentMs ?? 0;
    return {
      status: "ready", totalMs: total, ...(target.appInsights ? { source: "appInsights" as const } : {}),
      steps: [{ id: "k", name: "Search knowledge", typeLabel: "Knowledge", kind: "knowledge", startMs: 500, durationMs: total - 1000, depth: 0, finished: true, failed: false }],
    };
  }),
}));
vi.mock("../services", () => ({ responseTimeService: {
  getRunSteps, getComponentNames: async () => ({}),
  getAgentDebuggerApp: async () => ({ playUrl: "https://apps.powerapps.com/play/e/env-current/app/admin-app", tenantId: "t1" }),
}, USES_SAMPLE_DATA: true }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const benchmark: Benchmark = {
  id: "t1", agentId: "11111111-1111-1111-1111-111111111111@env1", agentName: "Agent", environmentName: "Contoso Dev",
  environmentUrl: "https://contoso.crm.dynamics.com", dataSource: "transcripts",
  status: "completed", startedOn: "2026-11-16T04:00:00Z", updatedOn: null,
  runs: [0, 1, 2].map((index) => ({ index, status: "complete" as const, startedOn: "2026-11-16T04:00:00Z" })),
  prompts: [{
    index: 0, text: "Which stores open on Sunday?", source: "manual",
    runs: [2000, 9000, 3000].map((agentMs, runIndex) => ({
      runIndex, status: "success" as const, agentMs, agentTimeStatus: "done" as const, agentTimeSource: "transcripts" as const, conversationId: `conv-${runIndex}`, reply: `Stores open on Sunday from 10 AM (run ${runIndex}).`,
    })),
  }],
};

const flush = async () => {
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const click = (el: Element | null | undefined) => act(() => { (el as HTMLElement).click(); });
const byText = (selector: string, text: string) => Array.from(document.querySelectorAll(selector)).find((e) => e.textContent === text);

describe("Run details and Compare runs", () => {
  it("opens a run's steps from its cell", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => r.render(
      <QueryClientProvider client={client}><FluentProvider theme={webLightTheme}><RunsTable benchmark={benchmark} /></FluentProvider></QueryClientProvider>,
    ));

    const cell = host.querySelector<HTMLButtonElement>("button[aria-label='Run001: 9.00 seconds, slow run. Show run details']");
    expect(cell?.getAttribute("aria-expanded")).toBe("false");
    // A slow run's flag comes before its time, so the times stay aligned on the right.
    expect(cell?.querySelector("svg")?.nextSibling?.textContent).toBe("9.00");
    click(cell);
    await flush();

    const drawerId = cell?.getAttribute("aria-controls") ?? "";
    expect(cell?.getAttribute("aria-expanded")).toBe("true");
    // The title is the run with its Agent Debugger icon; no "Run details" or separator.
    const title = document.getElementById(drawerId)?.querySelector("h2");
    expect(title?.textContent).toBe("Run001Open Run001 in Agent Debugger (opens in a new tab)");
    expect(document.getElementById(drawerId)?.textContent).not.toContain("Run details");
    // Two Fluent cards named by their headings: the turn's time in the Execution flow header; the Agent response has none.
    // No separate agent time, median or run start.
    const card = (name: string) => byText("h3", name)?.closest("[role='group']") as HTMLElement;
    expect(card("Execution flow").getAttribute("aria-labelledby")).toBe(byText("h3", "Execution flow")?.id);
    expect(card("Execution flow").querySelector(".fui-CardHeader")?.textContent).toBe("Execution flowTotal time 9.00 s");
    expect(card("Agent response").querySelector(".fui-CardHeader")?.textContent).toBe("Agent response");
    expect(document.body.textContent).not.toContain("median");
    expect(getRunSteps).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "conv-1", agentId: benchmark.agentId }));
    // Agent Debugger's cards, then the time no step covers.
    const flow = document.querySelector("ol[aria-label='Execution flow of Run001']");
    expect(Array.from(flow?.children ?? []).map((li) => li.textContent)).toEqual(["Search knowledgeKnowledge8.00 s"]);
    expect(flow?.parentElement?.nextElementSibling?.textContent).toBe("Unattributed time1.00 s");
    // The run's reply is in its own card, below the execution flow's.
    expect(card("Agent response").textContent).toBe("Agent responseStores open on Sunday from 10 AM (run 1).");
    expect(card("Execution flow").contains(card("Agent response"))).toBe(false);
    expect(card("Execution flow").compareDocumentPosition(card("Agent response")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No "Turn 1" or repeated prompt (shown once above).
    expect(document.getElementById(drawerId)?.textContent).not.toContain("Turn 1");
    // Run details has no tabs; the notes about the flow are in its info button.
    expect(document.getElementById(drawerId)?.querySelector("[role='tab']")).toBeNull();
    expect(document.body.textContent).not.toContain("orchestrator planning");
    click(document.querySelector("button[aria-label='About the execution flow']"));
    await flush();
    // Short notes about this feature only: what the steps and times are, no other feature named.
    const flowInfo = document.querySelector(".fui-PopoverSurface")?.textContent ?? "";
    expect(flowInfo).toContain("The steps the agent ran for this prompt, from the conversation transcript.");
    expect(flowInfo).toContain("The time in the header is the response time: the whole turn, until the agent completes it just after its last reply.");
    expect(flowInfo).not.toContain("first reply");
    expect(flowInfo).toContain("Unattributed time: the part of the turn no step covers");
    expect(flowInfo).not.toContain("Agent Debugger");
    expect(document.body.textContent).not.toContain("Orchestrator");
    const debuggerLink = title?.querySelector("a") as HTMLAnchorElement | null;
    expect(debuggerLink?.target).toBe("_blank");
    expect(debuggerLink?.href).toContain("conversationId%3Dconv-1");
    // The prompt name is plain text: Compare runs is a page of its own.
    expect(host.querySelector("button[aria-label$='Compare runs']")).toBeNull();
    // Standard agents: Execute Agent and wait reports no Copilot Credits, so none are shown.
    expect(document.getElementById(drawerId)?.querySelector("[aria-label^='Copilot Credits']")).toBeNull();

    // Closed with the header's close (X) button only: no Close button in a footer.
    expect(byText("button", "Close")).toBeUndefined();
    click(document.getElementById(drawerId)?.querySelector("button[aria-label='Close']") ?? null);
    await flush();
    expect(document.getElementById(drawerId)).toBeNull();

  }, 60_000);

  it("keeps the page's sticky navigation in place while open: <body> keeps a visible overflow until it closes", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><RunsTable benchmark={benchmark} /></FluentProvider>
      </QueryClientProvider>,
    ));
    const cell = host.querySelector("button[aria-label='Run002: 3.00 seconds. Show run details']");
    click(cell);
    await flush();
    // Fluent's modal lock on <body> would make it the navigation's scroll container; its lock on <html> stops scrolling.
    expect(document.body.style.overflowY).toBe("visible");
    click(document.getElementById(cell?.getAttribute("aria-controls") ?? "")?.querySelector("button[aria-label='Close']") ?? null);
    await flush();
    expect(document.body.style.overflowY).toBe("");
  }, 60_000);

  it("shows a Microsoft Copilot Harness call's Copilot Credits after the run label in the title", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const harness: Benchmark = {
      ...benchmark, harness: "githubCopilot",
      prompts: [{ ...benchmark.prompts[0], runs: benchmark.prompts[0].runs.map((run) => ({ ...run, credits: run.runIndex === 1 ? 12.9518 : null })) }],
    };
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><RunsTable benchmark={harness} /></FluentProvider>
      </QueryClientProvider>,
    ));
    const titleOf = async (run: string) => {
      const cell = host?.querySelector(`button[aria-label^='${run}:']`);
      click(cell);
      await flush();
      return document.getElementById(cell?.getAttribute("aria-controls") ?? "")?.querySelector("h2") as HTMLElement;
    };
    const title = await titleOf("Run001");
    // A coin and the value, named for screen readers, between the run label and its Agent Debugger link.
    const credits = title.querySelector("[role='img']");
    expect(credits?.getAttribute("aria-label")).toBe("Copilot Credits: 12.95");
    expect(credits?.querySelector("svg")).not.toBeNull();
    expect(title.textContent).toBe("Run00112.95Open Run001 in Agent Debugger (opens in a new tab)");

    // A call that reported none (e.g. a failed call).
    click(document.querySelector("button[aria-label='Close']"));
    await flush();
    expect((await titleOf("Run000")).querySelector("[role='img']")?.getAttribute("aria-label")).toBe("Copilot Credits: Not reported");
  }, 60_000);

  it("compares a prompt's runs side by side, each with its Agent Debugger link", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onPromptChange = vi.fn();
    act(() => r.render(
      <QueryClientProvider client={client}><FluentProvider theme={webLightTheme}>
        <CompareRunsView benchmark={benchmark} prompt={benchmark.prompts[0]} onPromptChange={onPromptChange} selected={[0, 1, 2]} onSelect={() => {}} />
      </FluentProvider></QueryClientProvider>,
    ));
    await flush();
    const flows = document.querySelector("[aria-label='Compared runs']");
    const columns = Array.from(flows?.querySelectorAll("section[aria-label^='Run']") ?? []);
    expect(columns.map((sec) => sec.getAttribute("aria-label"))).toEqual(["Run000", "Run001", "Run002"]);
    expect(flows?.textContent).toContain("Slower than in the other runs");
    // A slower step's card looks like the others, as in Agent Debugger: only its time is marked (amber, with a tooltip).
    const cards = Array.from(flows?.querySelectorAll("section[aria-label^='Run'] ol > li > div") ?? []);
    expect(cards).toHaveLength(3);
    expect(cards[1].className).toBe(cards[0].className);
    expect(cards.map((c) => Boolean(c.querySelector("[title='Slower than in the other runs']")))).toEqual([false, true, false]);
    // Each column is laid out as Run details: the run as its heading, then its Execution flow and Agent response cards
    // (the prompt is picked above; no tabs). The replies share a grid row, so they start on the same line.
    expect(Array.from(flows?.querySelectorAll("h2") ?? []).map((h) => h.textContent)).toEqual(["Run000", "Run001", "Run002"]);
    expect(columns.map((c) => Array.from(c.querySelectorAll("h3")).map((h) => h.textContent))).toEqual([0, 1, 2].map(() => ["Execution flow", "Agent response"]));
    const responseCard = (c: Element) => Array.from(c.querySelectorAll("h3")).find((h) => h.textContent === "Agent response")?.closest("[role='group']");
    expect(columns.map((c) => responseCard(c)?.textContent)).toEqual([0, 1, 2].map((i) => `Agent responseStores open on Sunday from 10 AM (run ${i}).`));
    const links = Array.from(flows?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
    // Icon only: the link's name is for screen readers.
    expect(links.map((a) => a.textContent)).toEqual([0, 1, 2].map((i) => `Open Run00${i} in Agent Debugger (opens in a new tab)`));
    expect(flows?.textContent).not.toContain("Agent Debugger for");
    expect(links[1].href).toContain("conversationId%3Dconv-1");
    expect(links[1].target).toBe("_blank");
    // The link sits right after the run label.
    expect(flows?.querySelectorAll("h2")[1]?.nextElementSibling?.tagName).toBe("A");
    expect(flows?.textContent).not.toContain("Turn 1");
    expect(host.querySelector("[role='tab']")).toBeNull();
    expect(host.querySelector("[role='combobox']")?.textContent).toContain("Which stores open on Sunday?");
    // Prompt and Runs have an info icon (Fluent InfoLabel); the dropdowns keep their names.
    const named = (name: string) => {
      const label = Array.from(host?.querySelectorAll("label") ?? []).find((l) => l.textContent === name);
      return label && host?.querySelector(`[role='combobox'][id='${label.htmlFor}']`);
    };
    expect(named("Prompt")).toBeTruthy();
    expect(named("Runs")).toBeTruthy();
    expect(host.querySelector("button[aria-label='About the prompt']")).not.toBeNull();
    expect(host.querySelector("button[aria-label='About the runs']")).not.toBeNull();
    // No summary sentence: the flows and their notes show where the time went.
    expect(document.body.textContent).not.toContain("longer than");
    click(document.querySelector("button[aria-label='About the execution flow of Run000']"));
    await flush();
    const flowInfo = document.querySelector(".fui-PopoverSurface")?.textContent ?? "";
    expect(flowInfo).toContain("A time in amber took at least 1 s and 25% longer than the same step in the fastest of these runs.");
    expect(flowInfo).toContain("Reasoning: a thought of the model");
    expect(flowInfo).not.toContain("Agent Debugger");
  }, 60_000);

  it("reads the steps of a run timed with Application Insights from there, so the turn's time is the agent time", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const config = { configId: "22222222-2222-2222-2222-222222222222" };
    const timed: Benchmark = {
      ...benchmark, dataSource: "appInsights", appInsightsConfig: config,
      prompts: benchmark.prompts.map((p) => ({
        ...p, runs: p.runs.map((run) => ({ ...run, agentTimeSource: "appInsights" as const, startedOn: "2026-11-16T04:00:05Z" })),
      })),
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => r.render(
      <QueryClientProvider client={client}><FluentProvider theme={webLightTheme}><RunsTable benchmark={timed} /></FluentProvider></QueryClientProvider>,
    ));
    click(host.querySelector("button[aria-label='Run001: 9.00 seconds, slow run. Show run details']"));
    await flush();
    expect(getRunSteps).toHaveBeenLastCalledWith(expect.objectContaining({ conversationId: "conv-1", appInsights: { ...config, startedOn: "2026-11-16T04:00:05Z" } }));
    expect(byText("h3", "Execution flow")?.closest("[role='group']")?.querySelector(".fui-CardHeader")?.textContent).toBe("Execution flowTotal time 9.00 s");
    expect(document.body.textContent).not.toContain("transcript");
    click(document.querySelector("button[aria-label='About the execution flow']"));
    await flush();
    expect(document.querySelector(".fui-PopoverSurface")?.textContent).toContain(
      "The steps the agent ran for this prompt, from the conversation transcript, timed with Application Insights where it logs them.");
  }, 60_000);

  it("shows the reply below the message when a run has no flow", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    getRunSteps.mockResolvedValueOnce({ status: "notSaved", totalMs: null, steps: [] });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => r.render(
      <QueryClientProvider client={client}><FluentProvider theme={webLightTheme}><RunsTable benchmark={benchmark} /></FluentProvider></QueryClientProvider>,
    ));
    click(host.querySelector("button[aria-label='Run002: 3.00 seconds. Show run details']"));
    await flush();
    const reply = byText("h3", "Agent response")?.closest("[role='group']") as HTMLElement;
    const message = byText("div", "The transcript isn't saved yet. Copilot Studio saves it about 30 minutes after the conversation.") as HTMLElement;
    // No flow yet: the message stands on its own, without an Execution flow card; the reply's card follows it.
    expect(byText("h3", "Execution flow")).toBeUndefined();
    expect(reply.contains(message)).toBe(false);
    expect(reply.textContent).toContain("Stores open on Sunday from 10 AM (run 2).");
    expect(message.compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }, 60_000);

  it("shows why a turn has no steps above its Execution flow card, which keeps the turn's time", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    getRunSteps.mockResolvedValueOnce({ status: "noSteps", totalMs: 7021, firstReplyMs: 7021, steps: [] });
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FluentProvider theme={webLightTheme}><RunsTable benchmark={benchmark} /></FluentProvider>
      </QueryClientProvider>,
    ));
    click(host.querySelector("button[aria-label='Run002: 3.00 seconds. Show run details']"));
    await flush();
    const flowCard = byText("h3", "Execution flow")?.closest("[role='group']") as HTMLElement;
    const message = Array.from(document.querySelectorAll(".fui-MessageBar")).find((m) => m.textContent?.startsWith("The transcript records no steps")) as HTMLElement;
    expect(flowCard.contains(message)).toBe(false);
    expect(message.compareDocumentPosition(flowCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(flowCard.textContent).toBe("Execution flowTotal time 7.02 sNo execution steps captured for this turn.Unattributed time7.02 s");
  }, 60_000);

  it("shows a long prompt in the Prompt dropdown on one line, with Show more below it and no copy of the prompt", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    // jsdom has no layout: the prompt's text reports more than 1 line.
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(90);
    const client = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(40);
    act(() => r.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}>
        <CompareRunsView benchmark={benchmark} prompt={benchmark.prompts[0]} onPromptChange={() => {}} selected={[0, 1]} onSelect={() => {}} />
      </FluentProvider></QueryClientProvider>,
    ));
    await flush();
    const combobox = host.querySelector("[role='combobox']") as HTMLElement;
    const text = combobox.querySelector("span[id^='clamped-text']") as HTMLElement;
    expect(text.textContent).toBe("Which stores open on Sunday?");
    expect(text.style.webkitLineClamp).toBe("1");
    // The prompt is only in the dropdown (and its list), not repeated below it.
    expect(Array.from(host.querySelectorAll("span[id^='clamped-text']")).filter((s) => s.textContent === "Which stores open on Sunday?")).toHaveLength(1);
    const more = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Show more") as HTMLButtonElement;
    expect(more.getAttribute("aria-controls")).toBe(text.id);
    expect(combobox.contains(more)).toBe(false);
    act(() => more.click());
    expect(more.textContent).toBe("Show less");
    expect(text.style.webkitLineClamp).toBe("");
    scroll.mockRestore();
    client.mockRestore();
  }, 60_000);

  it("shows a read error as a short message with the service's text as collapsed technical details", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const raw = `Token generation failed: ${"x".repeat(400)} AADSTS900023 ${"y".repeat(400)}`;
    getRunSteps.mockRejectedValueOnce(Object.assign(new Error("No access token was issued for the agent configuration."), { details: raw, retryable: false }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => r.render(
      <QueryClientProvider client={client}><FluentProvider theme={webLightTheme}><RunsTable benchmark={benchmark} /></FluentProvider></QueryClientProvider>,
    ));
    click(host.querySelector("button[aria-label='Run002: 3.00 seconds. Show run details']"));
    await flush();
    const alert = document.body.textContent ?? "";
    expect(alert).toContain("Couldn't read the conversation transcriptNo access token was issued for the agent configuration.Technical details:");
    // The long service text is cut short until Show more is selected.
    expect(alert).not.toContain(raw);
    expect(byText("button", "Show more")).toBeDefined();
    // A wrong configuration can't be fixed by trying again: no Retry.
    expect(byText("button", "Retry")).toBeUndefined();
  }, 60_000);

  it("draws a child agent without steps as its agent card, followed by the untimed cards, as Agent Debugger", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const agent = { id: "s1", name: "Agent", typeLabel: "Child agent", kind: "childAgent" as const, startMs: 11_000, durationMs: 4180, depth: 0, finished: true, failed: false };
    act(() => r.render(
      <FluentProvider theme={webLightTheme}>
        <ExecutionFlow steps={[agent]} events={[{ id: "e1", name: "Answer", typeLabel: "Scope: local", atMs: 23_000, failed: false }]}
          label="Execution flow of Run003" totalMs={23_310} names={{}} />
      </FluentProvider>,
    ));
    const items = Array.from(document.querySelector("ol[aria-label='Execution flow of Run003']")?.children ?? []);
    expect(items.map((li) => li.textContent)).toEqual(["AgentChild agent4.18 s", "AnswerScope: local"]);
    expect(document.body.textContent).toContain("Unattributed time19.13 s");
    expect(document.querySelector("ol[aria-label='Steps inside Agent']")).toBeNull();
  });

  it("shows a Copilot Harness thought as Agent Debugger's Reasoning box with its time", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const reasoning = { id: "r1", name: "Reasoning", typeLabel: "Reasoning", kind: "reasoning" as const, startMs: 100, durationMs: 1200, depth: 0, finished: true, failed: false };
    act(() => r.render(
      <FluentProvider theme={webLightTheme}>
        <ExecutionFlow steps={[reasoning]} label="Execution flow of Run000" totalMs={2000} names={{}} />
      </FluentProvider>,
    ));
    const item = document.querySelector("ol[aria-label='Execution flow of Run000'] > li") as HTMLElement;
    expect(item.textContent).toBe("Reasoning1.20 s");
  });

  it("cuts a long prompt after 4 lines in Run details, with Show more on the 5th", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    // jsdom has no layout: the clamped texts report more content than they show.
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(200);
    const client = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(60);
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => r.render(
      <QueryClientProvider client={queries}><FluentProvider theme={webLightTheme}><RunsTable benchmark={benchmark} /></FluentProvider></QueryClientProvider>,
    ));
    const cell = host.querySelector<HTMLButtonElement>("button[aria-label^='Run000:']");
    click(cell);
    await flush();
    const drawer = document.getElementById(cell?.getAttribute("aria-controls") ?? "") as HTMLElement;
    const prompt = Array.from(drawer.querySelectorAll<HTMLElement>("p > span[id]")).find((s) => s.textContent === benchmark.prompts[0].text);
    expect(prompt?.style.maxHeight).toContain("* 4");
    const more = drawer.querySelector<HTMLButtonElement>(`button[aria-controls='${prompt?.id}']`);
    expect(more?.textContent).toBe("Show more");
    expect(more?.getAttribute("aria-expanded")).toBe("false");
    click(more);
    expect(more?.textContent).toBe("Show less");
    expect(more?.getAttribute("aria-expanded")).toBe("true");
    expect(prompt?.style.maxHeight).toBe("");
    scroll.mockRestore();
    client.mockRestore();
  }, 60_000);

  it("cuts a long agent response after 3 lines with Show more, and keeps the box the same size in Compare runs", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    // jsdom has no layout: the clamped text reports more content than it shows.
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(200);
    const client = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(60);
    act(() => r.render(
      <FluentProvider theme={webLightTheme}>
        <AgentReply reply="A long reply" uniform />
      </FluentProvider>,
    ));
    const more = byText("button", "Show more") as HTMLButtonElement;
    expect(more.getAttribute("aria-expanded")).toBe("false");
    const text = document.getElementById(more.getAttribute("aria-controls") ?? "") as HTMLElement;
    expect(text.style.minHeight).toContain("* 3");
    act(() => more.click());
    expect(byText("button", "Show less")?.getAttribute("aria-expanded")).toBe("true");
    scroll.mockRestore();
    client.mockRestore();
  });

  it("shows a thought's text in the Reasoning box", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const reasoning = { id: "r1", name: "Reasoning", typeLabel: "Reasoning", kind: "reasoning" as const, startMs: 100, durationMs: 1200, depth: 0, finished: true, failed: false,
      thought: "I'm skipping inactive roles." };
    act(() => r.render(
      <FluentProvider theme={webLightTheme}>
        <ExecutionFlow steps={[reasoning]} label="Execution flow of Run000" totalMs={2000} names={{}} />
      </FluentProvider>,
    ));
    expect(document.querySelector("ol[aria-label='Execution flow of Run000'] > li")?.textContent).toBe("Reasoning1.20 sI'm skipping inactive roles.");
  });
  it("orders the cards as in the transcript and leaves out a topic card a step already shows by its display name", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const topic = { id: "s1", name: "ThankYou", typeLabel: "Topic", kind: "topic" as const, startMs: 100, durationMs: 50, depth: 0, finished: true, failed: false,
      component: "cr_x.topic.ThankYou", seq: 2 };
    const card = (id: string, name: string, typeLabel: string, seq: number) => ({ id, name, typeLabel, atMs: 0, failed: false, seq });
    act(() => r.render(
      <FluentProvider theme={webLightTheme}>
        <ExecutionFlow steps={[topic]} events={[card("e1", "Vielen Dank", "Topic", 3), card("e2", "Greeting", "Intent Recognition", 1), card("e3", "On Error", "Topic", 4)]}
          label="Execution flow of Run000" totalMs={1000} names={{ "cr_x.topic.ThankYou": "Vielen Dank" }} />
      </FluentProvider>,
    ));
    const items = Array.from(document.querySelector("ol[aria-label='Execution flow of Run000']")?.children ?? []);
    expect(items.map((li) => li.textContent)).toEqual(["GreetingIntent Recognition", "Vielen DankTopic50 ms", "On ErrorTopic"]);
  });

  it("Compare: a run whose agent replied without any step keeps its time, all of it unattributed", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(
      <FluentProvider theme={webLightTheme}>
        <CompareFlows runIndexes={[2, 3]} steps={[{ status: "noSteps", totalMs: 7021, steps: [] }, undefined]} debuggerUrls={[null, null]}
          columnNotes={["No step details", "Loading"]} replies={[null, null]} credits={[3.5, null]} flowInfo={null} notes={[new Map(), new Map()]} names={{}} />
      </FluentProvider>,
    ));
    const column = document.querySelector("section[aria-label='Run002']") as HTMLElement;
    // Microsoft Copilot Harness: the run's Copilot Credits after its label.
    expect(column.querySelector("h2")?.parentElement?.textContent).toBe("Run0023.50");
    expect(column.textContent).toContain("Execution flowTotal time 7.02 s");
    expect(column.textContent).toContain("No execution steps captured for this turn.");
    expect(column.textContent).toContain("Unattributed time7.02 s");
    // No run has a saved reply: no Agent response cards.
    expect(Array.from(column.querySelectorAll("h3")).map((h) => h.textContent)).toEqual(["Execution flow"]);
    // A run without a flow shows why in place of the card.
    const pending = document.querySelector("section[aria-label='Run003']") as HTMLElement;
    expect(pending.querySelector("[role='group']")).toBeNull();
    expect(pending.textContent).toBe("Run003Not reportedLoading");
  });
});

function Overlay({ open }: { open: boolean }) {
  useKeepNavInPlace(open);
  return null;
}

describe("useKeepNavInPlace", () => {
  it("restores <body>'s own overflow only when the last open overlay closes, in either order", () => {
    document.body.style.overflowY = "scroll";
    const panel = createRoot(document.createElement("div"));
    const confirmation = createRoot(document.createElement("div"));
    act(() => panel.render(<Overlay open />));
    act(() => confirmation.render(<Overlay open />));
    expect(document.body.style.overflowY).toBe("visible");
    act(() => panel.unmount());
    expect(document.body.style.overflowY).toBe("visible");
    act(() => confirmation.render(<Overlay open={false} />));
    expect(document.body.style.overflowY).toBe("scroll");
    act(() => confirmation.unmount());
    document.body.style.removeProperty("overflow-y");
  });
});
