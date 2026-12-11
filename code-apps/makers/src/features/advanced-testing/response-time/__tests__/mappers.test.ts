import { describe, expect, it } from "vitest";
import type { ResponseTimeAgent } from "../models/types";
import type { AgentConfiguration } from "../services/dataverse/agentConfigurations";
import { appInsightsConfigsByAgent, toResponseTimeAgent } from "../services/dataverse/agentMapping";
import type { BotRow } from "../services/dataverse/agentMapping";
import { parseStoredPrompts, toBenchmark, toNewTestRow } from "../services/dataverse/mappers";
import { RESULT, TEST } from "../services/dataverse/schema";

const testRow = (over: Record<string, unknown> = {}) => ({
  [TEST.id]: "t-1",
  [TEST.agentConfigLookup]: "cfg-1",
  [TEST.agentName]: "Store Ops",
  [TEST.agentId]: "8D2B3C4E-0000-4000-8000-000000000001",
  [TEST.environmentId]: "ENV-1",
  [TEST.dataSource]: 1,
  [TEST.status]: 1,
  [TEST.startedOn]: "2026-11-02T09:00:00Z",
  [TEST.modifiedOn]: "2026-11-02T09:59:00Z",
  [TEST.completedRuns]: 2,
  [TEST.promptsJson]: JSON.stringify([
    { index: 0, text: "where is my order", contextTurns: ["hi"], sourceCode: 1 },
    { index: 1, text: "reset password", sourceCode: 2 },
  ]),
  ...over,
});

const resultRow = (promptIndex: number, runIndex: number, over: Record<string, unknown> = {}) => ({
  [RESULT.testLookup]: "t-1",
  [RESULT.promptIndex]: promptIndex,
  [RESULT.runIndex]: runIndex,
  [RESULT.status]: 2,
  [RESULT.agentMs]: 2500,
  [RESULT.startedOn]: `2026-11-02T0${9 + runIndex}:00:0${promptIndex}Z`,
  ...over,
});

describe("toBenchmark", () => {
  it("maps choices, prompts and derives run status from result rows", () => {
    const b = toBenchmark(testRow(), [resultRow(0, 0), resultRow(1, 0), resultRow(0, 1), resultRow(1, 1), resultRow(0, 2, { [RESULT.status]: 4, [RESULT.agentMs]: null })]);
    expect(b).toMatchObject({ id: "t-1", agentId: "8d2b3c4e-0000-4000-8000-000000000001@env-1", agentName: "Store Ops", dataSource: "appInsights", status: "running",
      startedOn: "2026-11-02T09:00:00Z", updatedOn: "2026-11-02T09:59:00Z" });
    expect(b.runs.map((r) => r.status)).toEqual(["complete", "complete", "running", "pending", "pending", "pending", "pending", "pending", "pending"]);
    expect(b.runs[0].startedOn).toBe("2026-11-02T09:00:00Z");
    expect(b.prompts[0]).toMatchObject({ text: "where is my order", source: "recent" });
    // Context turns of older analyses aren't used any more (prompts are single messages).
    expect(b.prompts[0]).not.toHaveProperty("contextTurns");
    expect(b.prompts[0].runs[1]).toMatchObject({ status: "success", agentMs: 2500, agentTimeStatus: "done" });
    expect(b.prompts[0].runs[2]).toMatchObject({ status: "timeout", agentMs: null });
    expect(b.prompts[1].runs[5].status).toBe("pending");
  });

  it("maps the agent time status", () => {
    const b = toBenchmark(testRow(), [
      resultRow(0, 0, { [RESULT.agentMs]: null, [RESULT.agentTimeStatus]: 1 }),
      resultRow(0, 1, { [RESULT.agentMs]: null, [RESULT.agentTimeStatus]: 3 }),
    ]);
    expect(b.prompts[0].runs.slice(0, 2).map((r) => r.agentTimeStatus)).toEqual(["pending", "unavailable"]);
  });

  it("shows a call the action refused (the agent never ran) as failed, with no conversation, reply or agent time", () => {
    const refusal = "This action doesn't support agents built with the GitHub Copilot harness. [Learn more](https://learn.microsoft.com/en-us/power-automate/call-copilot-studio-agent)";
    const [run] = toBenchmark(testRow(), [resultRow(0, 0, { [RESULT.agentMs]: null, [RESULT.agentTimeStatus]: 1, [RESULT.conversationId]: "c-1", [RESULT.lastResponse]: refusal })]).prompts[0].runs;
    expect(run).toMatchObject({ status: "failed", agentMs: null, agentTimeStatus: "unavailable", conversationId: null, reply: null });
    expect(run.error).toBe("Microsoft didn't run this agent: the action used to call it doesn't support this agent, so no conversation or transcript was created and "
      + "this call isn't counted. Error: \"This action doesn't support agents built with the GitHub Copilot harness.\"");
  });

  it("reads an agent error from the saved reason or, for older results, from an \"Error code:\" reply", () => {
    const b = toBenchmark(testRow(), [
      resultRow(0, 0, { [RESULT.status]: 3, [RESULT.agentMs]: null, [RESULT.error]: "Agent error: ErrorTraceData SystemError: boom" }),
      resultRow(0, 1, { [RESULT.agentMs]: 4100, [RESULT.lastResponse]: "Sorry, something unexpected happened. Error code: SystemError" }),
      resultRow(0, 2, { [RESULT.status]: 3, [RESULT.agentMs]: null, [RESULT.error]: "HTTP 502" }),
    ]);
    expect(b.prompts[0].runs.slice(0, 3).map((r) => [r.status, r.agentMs, r.error])).toEqual([
      ["error", null, "Agent error: ErrorTraceData SystemError: boom"],
      ["error", null, "Agent error: Sorry, something unexpected happened. Error code: SystemError"],
      ["failed", null, "HTTP 502"],
    ]);
    // The saved reply is kept as the run's response, also when it is an error.
    expect(b.prompts[0].runs[1].reply).toBe("Sorry, something unexpected happened. Error code: SystemError");
  });

  it("takes where each agent time came from from the run, as the Enrich Agent Time flow reads it", () => {
    const sources = (over: Record<string, unknown>) => toBenchmark(testRow(over), [resultRow(0, 0), resultRow(0, 1, { [RESULT.agentMs]: null })])
      .prompts[0].runs.slice(0, 2).map((r) => r.agentTimeSource);
    expect(sources({ [TEST.dataSource]: 1, [TEST.agentHarness]: 1 })).toEqual(["appInsights", null]);
    expect(sources({ [TEST.dataSource]: 2, [TEST.agentHarness]: 1 })).toEqual(["transcripts", null]);
    // Microsoft Copilot Harness agents send no agent telemetry: always the transcript.
    expect(sources({ [TEST.dataSource]: 1, [TEST.agentHarness]: 2 })).toEqual(["transcripts", null]);
  });

  it("reads the run's agent configuration from its Agent configuration lookup", () => {
    expect(toBenchmark(testRow(), []).appInsightsConfig).toEqual({ configId: "cfg-1" });
    expect(toBenchmark(testRow({ [TEST.agentConfigLookup]: null }), []).appInsightsConfig).toBeUndefined();
  });

  it("reads the Copilot Credits of Microsoft Copilot Harness calls, and the run's harness", () => {
    const b = toBenchmark(testRow({ [TEST.agentHarness]: 2 }), [resultRow(0, 0, { [RESULT.credits]: 12.9518 }), resultRow(0, 1)]);
    expect(b.harness).toBe("githubCopilot");
    expect(b.prompts[0].runs.slice(0, 2).map((r) => r.credits)).toEqual([12.9518, null]);
    // Empty Agent Harness = standard (runs before the column existed).
    expect(toBenchmark(testRow({ [TEST.agentHarness]: null }), []).harness).toBe("standard");
  });

  it("reads when all the prompts were sent (Completed On), empty until then", () => {
    expect(toBenchmark(testRow({ [TEST.status]: 2, [TEST.completedOn]: "2026-11-02T10:12:30Z" }), []).completedOn).toBe("2026-11-02T10:12:30Z");
    expect(toBenchmark(testRow(), []).completedOn).toBeNull();
  });

  it("keeps the last progress save only while running and survives bad prompt JSON", () => {
    const b = toBenchmark(testRow({ [TEST.status]: 2, [TEST.promptsJson]: "{oops" }), []);
    expect(b.status).toBe("completed");
    expect(b.updatedOn).toBeNull();
    expect(b.prompts).toEqual([]);
    expect(parseStoredPrompts(undefined)).toEqual([]);
  });

  it("reads the Run Status choice cat_jobstatus (1 Running, 2 Completed, 3 Cancelled, 4 Failed)", () => {
    expect([1, 2, 3, 4].map((code) => toBenchmark(testRow({ [TEST.status]: code }), []).status)).toEqual(["running", "completed", "cancelled", "failed"]);
    // A row without a known status: shown as running, as a run row is created.
    expect(toBenchmark(testRow({ [TEST.status]: null }), []).status).toBe("running");
  });

  it("reads why a call failed and, for a failed test only, why it stopped", () => {
    const failed = toBenchmark(testRow({ [TEST.status]: 4, [TEST.lastError]: "Run 6 failed at Save_prompt_result: Forbidden. Flow run: 0858" }),
      [resultRow(0, 0, { [RESULT.status]: 3, [RESULT.agentMs]: null, [RESULT.error]: "{\"code\":\"Unauthorized\"}" })]);
    expect(failed.lastError).toBe("Run 6 failed at Save_prompt_result: Forbidden. Flow run: 0858");
    expect(failed.prompts[0].runs[0].error).toBe("{\"code\":\"Unauthorized\"}");
    expect(failed.prompts[0].runs[1].error).toBeUndefined();
    expect(toBenchmark(testRow({ [TEST.status]: 2, [TEST.lastError]: "" }), []).lastError).toBeNull();
    expect(toBenchmark(testRow({ [TEST.status]: 1, [TEST.lastError]: "old" }), []).lastError).toBeNull();
  });

  it("reads the runner flow's run link saved on the run, only as an https link", () => {
    const url = "https://make.gov.powerautomate.us/environments/env-1/solutions/sol-1/flows/flow-1/runs/run-1";
    expect(toBenchmark(testRow({ [TEST.status]: 1, [TEST.flowRunUrl]: url }), []).flowRunUrl).toBe(url);
    expect(toBenchmark(testRow({ [TEST.flowRunUrl]: null }), []).flowRunUrl).toBeNull();
    expect(toBenchmark(testRow({ [TEST.flowRunUrl]: "javascript:alert(1)" }), []).flowRunUrl).toBeNull();
  });

  it("takes the number of runs from the setting until the run completes, then from its completed runs", () => {
    // Running: the Number of runs setting (the runner flow read it when the run started); 9 by default.
    expect(toBenchmark(testRow(), []).runs).toHaveLength(9);
    expect(toBenchmark(testRow(), [], 3).runs).toHaveLength(3);
    // Never fewer than the runs it already has (the setting was lowered since).
    expect(toBenchmark(testRow(), [resultRow(0, 4)], 3).runs).toHaveLength(5);
    // Completed: all of its runs were sent.
    const five = toBenchmark(testRow({ [TEST.status]: 2, [TEST.completedRuns]: 5 }), [resultRow(0, 4)], 9);
    expect(five.runs).toHaveLength(5);
    expect(five.prompts[0].runs).toHaveLength(5);
    expect(five.runs.every((r) => r.status === "complete")).toBe(true);
    expect(five.prompts[0].runs[4].status).toBe("success");
  });

  it("drops prompts with duplicate or missing indexes and unknown sources fall back to Entered", () => {
    const json = JSON.stringify([
      { index: 0, text: "a", sourceCode: 9 },
      { index: 0, text: "dup" },
      { text: "no index" },
      { index: 1, text: "b", contextTurns: ["x", 3] },
    ]);
    expect(parseStoredPrompts(json)).toEqual([
      { index: 0, text: "a", source: "manual" },
      { index: 1, text: "b", source: "manual" },
    ]);
  });
});

const agent = (over: Partial<ResponseTimeAgent> = {}): ResponseTimeAgent => ({
  id: "8d2b3c4e-0000-4000-8000-000000000001@11111111-2222-3333-4444-555555555555", botId: "8d2b3c4e-0000-4000-8000-000000000001",
  name: "Store Ops", schemaName: "cr123_storeOps",
  environmentId: "11111111-2222-3333-4444-555555555555", environmentName: "Contoso Dev", environmentUrl: "https://contoso.crm.dynamics.com",
  published: true, harness: "standard", dataSource: "transcripts", ...over,
});

describe("toNewTestRow", () => {
  const input = { agentId: "8d2b3c4e-0000-4000-8000-000000000001@11111111-2222-3333-4444-555555555555",
    prompts: [{ text: "q1", source: "evaluation" as const }] };

  it("writes a running test that is due immediately, with the agent identity the flow needs", () => {
    const now = new Date("2026-11-03T18:00:00Z");
    const row = toNewTestRow("id-1", input, agent(), now);
    expect(row).toMatchObject({
      [TEST.id]: "id-1",
      [TEST.agentId]: "8d2b3c4e-0000-4000-8000-000000000001",
      [TEST.agentSchemaName]: "cr123_storeOps",
      [TEST.environmentId]: "11111111-2222-3333-4444-555555555555",
      [TEST.environmentUrl]: "https://contoso.crm.dynamics.com",
      [TEST.agentHarness]: 1,
      [TEST.dataSource]: 2,
      [TEST.status]: 1,
      [TEST.completedRuns]: 0,
      // Elastic table: the run is deleted 30 days after its last change.
      [TEST.ttl]: 2592000,
    });
    // Only the columns the flows and the app use: the run starts when it's created, the flows read the run count setting.
    expect(Object.keys(row).sort()).toEqual([TEST.agentHarness, TEST.agentId, TEST.agentName, TEST.agentSchemaName, TEST.completedRuns, TEST.dataSource,
      TEST.environmentId, TEST.environmentUrl, TEST.id, TEST.name, TEST.promptsJson, TEST.status, TEST.ttl].sort());
    expect(row[TEST.promptsJson]).toBe(JSON.stringify([{ index: 0, text: "q1", sourceCode: 3 }]));
    expect(parseStoredPrompts(row[TEST.promptsJson])).toEqual([{ index: 0, text: "q1", source: "evaluation" }]);
  });

  it("routes Microsoft Copilot Harness agents to the Copilot Studio workflow", () => {
    expect(toNewTestRow("id-3", input, agent({ harness: "githubCopilot" }), new Date())[TEST.agentHarness]).toBe(2);
  });

  it("links the Agent Insights configuration when agent time comes from Application Insights", () => {
    const row = toNewTestRow("id-2", input, agent({ dataSource: "appInsights", appInsightsConfigId: "cfg-9" }), new Date());
    expect(row).toMatchObject({ [TEST.dataSource]: 1, [TEST.agentConfigBind]: "/cat_copilotconfigurations(cfg-9)" });
  });

  it("uses conversation transcripts when chosen, even for an agent with Application Insights", () => {
    const appInsightsAgent = agent({ dataSource: "appInsights", appInsightsConfigId: "cfg-9" });
    const row = toNewTestRow("id-5", { ...input, dataSource: "transcripts" }, appInsightsAgent, new Date());
    expect(row[TEST.dataSource]).toBe(2);
    expect(row[TEST.agentConfigBind]).toBeUndefined();
    // Application Insights can't be chosen for an agent without a configuration.
    expect(toNewTestRow("id-6", { ...input, dataSource: "appInsights" }, agent(), new Date())[TEST.dataSource]).toBe(2);
  });
});

describe("agent mapping from the bots table", () => {
  const ENV = { id: "env-1", name: "Contoso Dev", url: "https://contoso.crm.dynamics.com/" };
  const bot = (over: Partial<BotRow> = {}): BotRow => ({
    botid: "8D2B3C4E-0000-4000-8000-000000000001", name: "Store Ops", schemaname: "cr123_storeOps",
    publishedon: "2026-11-24T05:00:00Z", template: "default-2.1.0", ...over,
  });
  const toAgent = (over: Partial<BotRow>, configs: ReturnType<typeof appInsightsConfigsByAgent>, env: Partial<typeof ENV> = {}) =>
    toResponseTimeAgent(bot(over), { ...ENV, ...env }, configs);
  const config = (over: Partial<AgentConfiguration>) => ({ cat_copilotconfigurationid: "cfg-1", cat_name: "Store Ops AI", cat_copilotid: "", ...over }) as AgentConfiguration;

  const noConfigs = appInsightsConfigsByAgent([]);

  it("reads the agent's current name, published state and type from its bots row", () => {
    expect(toAgent({}, noConfigs)).toMatchObject({
      id: "8d2b3c4e-0000-4000-8000-000000000001@env-1", botId: "8d2b3c4e-0000-4000-8000-000000000001", name: "Store Ops", schemaName: "cr123_storeOps",
      environmentId: "env-1", environmentName: "Contoso Dev", environmentUrl: "https://contoso.crm.dynamics.com", published: true, harness: "standard",
      customerConversation: false,
    });
    expect(toAgent({ name: "Store Ops V2" }, noConfigs)?.name).toBe("Store Ops V2");
    expect(toAgent({ template: "conversationalai-1.0.0" }, noConfigs)).toMatchObject({ harness: "standard", customerConversation: true });
    expect(toAgent({ template: "cliagent-1.0.0" }, noConfigs)?.harness).toBe("githubCopilot");
    // The default environment's id keeps its "Default-" prefix in the key, lower case.
    expect(toAgent({}, noConfigs, { id: "Default-00000000-0000-0000-0000-0000000000d1" })?.id).toBe("8d2b3c4e-0000-4000-8000-000000000001@default-00000000-0000-0000-0000-0000000000d1");
  });

  it("uses Application Insights only for agents with an App Insights configuration", () => {
    const configs = appInsightsConfigsByAgent([
      config({ cat_copilotid: "8d2b3c4e-0000-4000-8000-000000000001", cat_azureappinsightsapplicationid: "app-1" }),
      config({ cat_copilotconfigurationid: "cfg-2", cat_copilotid: "other", cat_azureappinsightsapplicationid: undefined }),
    ]);
    expect(toAgent({}, configs)).toMatchObject({ dataSource: "appInsights", appInsightsConfigId: "cfg-1", notRunnableReason: undefined });
    expect(toAgent({ botid: "other" }, configs)?.dataSource).toBe("transcripts");
  });

  it("always uses transcripts for Microsoft Copilot Harness agents, even with an App Insights configuration", () => {
    const configs = appInsightsConfigsByAgent([
      config({ cat_copilotid: "8d2b3c4e-0000-4000-8000-000000000001", cat_azureappinsightsapplicationid: "app-1" }),
    ]);
    expect(toAgent({ template: "cliagent-1.0.0" }, configs)).toMatchObject({ harness: "githubCopilot", dataSource: "transcripts", appInsightsConfigId: undefined });
  });

  it("keeps the same bot in two environments apart, each with its own configuration", () => {
    const id = "00000000-0000-4000-8000-0000000000d2";
    const configs = appInsightsConfigsByAgent([
      config({ cat_copilotid: id, cat_dataverseurl: "https://dev.crm.dynamics.com/", cat_azureappinsightsapplicationid: "app-dev" }),
    ]);
    expect(toAgent({ botid: id }, configs, { id: "ENV-DEV", url: "https://dev.crm.dynamics.com" })).toMatchObject({ id: `${id}@env-dev`, dataSource: "appInsights" });
    expect(toAgent({ botid: id }, configs, { id: "ENV-SB", url: "https://sb.crm.dynamics.com" })).toMatchObject({ id: `${id}@env-sb`, dataSource: "transcripts" });
  });

  it("matches a configuration without a Dataverse URL to the bot in any environment; the newest wins", () => {
    const id = "00000000-0000-4000-8000-0000000000d2";
    const configs = appInsightsConfigsByAgent([
      config({ cat_copilotconfigurationid: "newest", cat_copilotid: id, cat_dataverseurl: "https://dev.crm.dynamics.com/", cat_azureappinsightsapplicationid: "app-1" }),
      config({ cat_copilotconfigurationid: "older", cat_copilotid: id, cat_dataverseurl: "https://dev.crm.dynamics.com", cat_azureappinsightsapplicationid: "app-2" }),
      config({ cat_copilotconfigurationid: "no-url", cat_copilotid: id, cat_azureappinsightsapplicationid: "app-3" }),
    ]);
    expect(toAgent({ botid: id }, configs, { id: "D", url: "https://dev.crm.dynamics.com" })).toMatchObject({ dataSource: "appInsights", appInsightsConfigId: "newest" });
    expect(toAgent({ botid: id }, configs, { id: "S", url: "https://sb.crm.dynamics.com" })).toMatchObject({ appInsightsConfigId: "no-url" });
  });

  it("offers the agent's configuration without an App Insights application id to complete, instead of a new one", () => {
    const id = "00000000-0000-4000-8000-0000000000d3";
    const cleared = config({ cat_copilotconfigurationid: "cleared", cat_name: "Contoso Flights", cat_copilotid: id, cat_dataverseurl: "https://dev.crm.dynamics.com", cat_azureappinsightsapplicationid: undefined });
    const dev = { id: "D", url: "https://dev.crm.dynamics.com" };
    expect(toAgent({ botid: id }, appInsightsConfigsByAgent([cleared]), dev)).toMatchObject({
      dataSource: "transcripts", appInsightsConfigId: undefined, incompleteConfigId: "cleared", incompleteConfigName: "Contoso Flights",
    });
    // Not for the same bot in another environment, nor when the agent has a configuration with an application id.
    expect(toAgent({ botid: id }, appInsightsConfigsByAgent([cleared]), { id: "S", url: "https://sb.crm.dynamics.com" })?.incompleteConfigId).toBeUndefined();
    const complete = config({ cat_copilotconfigurationid: "complete", cat_copilotid: id, cat_azureappinsightsapplicationid: "app-1" });
    expect(toAgent({ botid: id }, appInsightsConfigsByAgent([cleared, complete]), dev)).toMatchObject({ dataSource: "appInsights", appInsightsConfigId: "complete" });
    expect(toAgent({ botid: id }, appInsightsConfigsByAgent([cleared, complete]), dev)).not.toHaveProperty("incompleteConfigId");
    // Microsoft Copilot Harness agents are always measured with transcripts: nothing to complete.
    expect(toAgent({ botid: id, template: "cliagent-1.0.0" }, appInsightsConfigsByAgent([cleared]), dev)).not.toHaveProperty("incompleteConfigId");
  });

  it("links an Application Insights run to its agent configuration with the lookup only", () => {
    const input = { agentId: "x", prompts: [{ text: "q", source: "manual" as const }] };
    const row = toNewTestRow("id-4", input, agent({ dataSource: "appInsights", appInsightsConfigId: "cfg-r" }), new Date());
    expect(row).toMatchObject({ [TEST.agentConfigBind]: "/cat_copilotconfigurations(cfg-r)" });
    expect(Object.keys(row).filter((k) => /appinsights(configid|orgurl)/.test(k))).toEqual([]);
  });

  it("marks agents no runner can call", () => {
    expect(toAgent({ publishedon: null }, noConfigs)?.notRunnableReason).toBe("Not published");
    expect(toAgent({ template: "cliagent-1.0.0" }, noConfigs)).toMatchObject({ harness: "githubCopilot", notRunnableReason: undefined });
    expect(toAgent({ template: "cliagent-1.0.0", publishedon: null }, noConfigs)?.notRunnableReason).toBe("Not published");
    expect(toAgent({ botid: "" }, noConfigs)).toBeNull();
  });
});
