import { describe, expect, it } from "vitest";
import type { RunEvent, RunStep, RunSteps } from "../models/types";
import { AppInsightsQueryError, parseAppInsightsSteps, runStepsKql, withAppInsightsTimes } from "../utils/appInsightsSteps";
import { unattributedMs } from "../utils/stepSources";

const T0 = Date.parse("2026-11-23T14:07:32.470Z");
const COLUMNS = ["timestamp", "itemType", "name", "type", "target", "duration", "success", "dims"].map((name) => ({ name }));
/** Seven fractional digits, as Application Insights returns them. */
const at = (ms: number) => new Date(T0 + ms).toISOString().replace("Z", "0000Z");
const ev = (ms: number, name: string, dims: Record<string, unknown> = {}) => [at(ms), "customEvent", name, null, null, null, "", JSON.stringify(dims)];
const dep = (ms: number, name: string, target: string, duration: number, success = true, type = "Connector") =>
  [at(ms), "dependency", name, type, target, duration, String(success), "{}"];
const response = (...rows: unknown[][]) => JSON.stringify({ tables: [{ name: "PrimaryResult", columns: COLUMNS, rows }] });
const TOPIC = "cr7f9_agent.topic.AccountManagement";
const TOOL = "cr7f9_agent.action.Office365Outlook-SendanemailV2_8xT";

describe("parseAppInsightsSteps", () => {
  it("times the steps in the agent-time window, the rest of the agent time being unattributed", () => {
    const r = parseAppInsightsSteps(response(
      ev(0, "BotMessageReceived"),
      dep(3612, "Office 365 Outlook", "shared_office365/TestConnection", 863),
      dep(3617, "Office 365 Outlook", "shared_office365/TestConnection", 740),
      dep(7058, "Office 365 Outlook", "shared_office365/mcp_MeetingManagement", 21),
      dep(7326, "Office 365 Outlook", "shared_office365/mcp_MeetingManagement", 19),
      ev(10_861, "TopicStart", { TopicName: TOPIC }),
      ev(10_862, "TopicAction", { TopicName: "Account Management", TopicId: TOPIC, Kind: "Question" }),
      ev(10_869, "BotMessageSend"),
      // The Inactive topic minutes later isn't this prompt's response.
      ev(900_000, "TopicStart", { TopicName: "cr7f9_agent.topic.Inactive" }),
      ev(900_001, "BotMessageSend"),
    ));
    expect(r).toMatchObject({ status: "ready", source: "appInsights", totalMs: 10_869, turnNumber: 1 });
    expect(r.steps.map((s) => [s.typeLabel, s.name, s.startMs, s.durationMs, s.detail])).toEqual([
      ["Connection check", "Office 365 Outlook", 3612, 863, "2 calls"],
      ["MCP server", "Office 365 Outlook - Meeting Management", 7058, 287, "2 calls"],
      ["Topic", "Account Management", 10_861, 8, undefined],
    ]);
    expect(unattributedMs(r.steps, 10_869)).toBe(10_869 - 863 - 287 - 8);
    // The topic waits for an answer: it runs until the reply.
    expect(r.steps[2]).toMatchObject({ finished: false, component: TOPIC });
  });

  it("folds a tool's failed connector call into the tool, as Agent Debugger shows only the tool, and adds the error", () => {
    const r = parseAppInsightsSteps(response(
      ev(0, "BotMessageReceived"),
      ev(1000, "TopicStart", { TopicName: TOOL }),
      dep(1100, "Office 365 Outlook", "shared_office365/SendEmailV2", 198, false),
      ev(1500, "TopicStart", { TopicName: "cr7f9_agent.topic.OnError" }),
      ev(1509, "OnErrorLog", { ErrorCode: "ConnectorConnectionRevoked" }),
      ev(1510, "TopicStart", { TopicName: "PowerVirtualAgentRoot" }),
      ev(1510, "BotMessageSend"),
    ));
    expect(r.steps.map((s) => [s.typeLabel, s.component, s.failed, s.depth])).toEqual([
      ["Connector Action", TOOL, true, 0],
      ["Topic", "cr7f9_agent.topic.OnError", false, 0],
    ]);
    // A tool has no end event: it ends with its call (1100 + 198); the time until On Error starts is unattributed.
    expect(r.steps.map((s) => [s.name, s.startMs, s.durationMs])).toEqual([["Office365Outlook — SendanemailV2_8xT", 1000, 298], ["OnError", 1500, 10]]);
    expect(r.events).toEqual([{ id: expect.any(String), name: "ConnectorConnectionRevoked", typeLabel: "Error", atMs: 1509, failed: true }]);
  });

  it("times a topic that runs generative answers, which are part of it", () => {
    const action = { TopicName: "GenAI Answer", TopicId: "cr7f9_agent.topic.GenAIAnswer", ActionId: "YA490h", Kind: "SearchAndSummarizeContent" };
    const r = parseAppInsightsSteps(response(
      ev(0, "BotMessageReceived"),
      ev(2242, "TopicStart", { TopicName: "cr7f9_agent.topic.GenAIAnswer" }),
      ev(2245, "TopicAction", action),
      ev(16_768, "TopicAction", action),
      ev(16_771, "GenerativeAnswers", { ...action, Result: "Answered", Sources: "https://en.wikipedia.org/wiki/Pi,https://www.britannica.com/x" }),
      ev(16_774, "BotMessageSend"),
      ev(17_000, "TopicEnd", { TopicName: "cr7f9_agent.topic.GenAIAnswer" }),
    ));
    expect(r.steps.map((s) => [s.depth, s.name, s.startMs, s.durationMs])).toEqual([[0, "GenAI Answer", 2242, 14_532]]);
  });

  it("says when the events aren't there yet, when there's no reply and when only the message and reply are logged", () => {
    expect(parseAppInsightsSteps(response())).toEqual({ status: "notLogged", source: "appInsights", totalMs: null, steps: [] });
    expect(parseAppInsightsSteps(response(ev(0, "BotMessageReceived"), ev(6 * 60_000, "BotMessageSend")))).toMatchObject({ status: "noReply" });
    expect(parseAppInsightsSteps(response(ev(0, "BotMessageReceived"), ev(4331, "BotMessageSend")))).toEqual({ status: "noSteps", source: "appInsights", totalMs: 4331, firstReplyMs: 4331, steps: [] });
  });

  it("ends the turn at the last BotMessageSend and records the first (a progress message first)", () => {
    const twoReplies = response(ev(0, "BotMessageReceived"), ev(2000, "BotMessageSend"), ev(9000, "BotMessageSend"));
    expect(parseAppInsightsSteps(twoReplies)).toMatchObject({ totalMs: 9000, firstReplyMs: 2000 });
    // With the transcript's cards, both times are still Application Insights' (the stored response time's source).
    expect(withAppInsightsTimes(twoReplies, { status: "ready", totalMs: 11_000, firstReplyMs: 4000, steps: [] }))
      .toMatchObject({ totalMs: 9000, firstReplyMs: 2000 });
  });

  it("throws for an Application Insights error or an unreadable response", () => {
    expect(() => parseAppInsightsSteps(JSON.stringify({ error: { message: "Invalid token" } }))).toThrow("Application Insights returned an error: Invalid token");
    expect(() => parseAppInsightsSteps("not json")).toThrow(AppInsightsQueryError);
    expect(() => parseAppInsightsSteps(undefined)).toThrow(AppInsightsQueryError);
  });
});

describe("withAppInsightsTimes", () => {
  const MCP = "cr7f9_agent.action.Office365Outlook-MeetingManagementMCPServer";
  const step = (name: string, kind: RunStep["kind"], typeLabel: string, startMs: number, durationMs: number, seq: number, extra: Partial<RunStep> = {}): RunStep =>
    ({ id: name, name, kind, typeLabel, startMs, durationMs, depth: 0, finished: true, failed: false, seq, ...extra });
  const card = (name: string, typeLabel: string, atMs: number, seq: number, failed = false): RunEvent => ({ id: name, name, typeLabel, atMs, seq, failed });
  // Contoso Support Assistant - Auth, Run000: the transcript stamps the prompt 4,187 ms earlier than Application Insights.
  const events = response(
    ev(0, "BotMessageReceived"),
    dep(244, "Office 365 Outlook", "shared_office365/mcp_MeetingManagement", 591),
    dep(1037, "Office 365 Outlook", "shared_office365/mcp_MeetingManagement", 24),
    dep(1315, "Office 365 Outlook", "shared_office365/mcp_MeetingManagement", 96),
    ev(39_625, "TopicStart", { TopicName: TOOL }),
    dep(39_880, "Office 365 Outlook", "shared_office365/SendEmailV2", 557, false),
    ev(40_752, "TopicStart", { TopicName: "cr7f9_agent.topic.OnError" }),
    ev(40_753, "TopicAction", { TopicName: "On Error", TopicId: "cr7f9_agent.topic.OnError", Kind: "SetVariable" }),
    ev(40_759, "OnErrorLog", { ErrorCode: "ConnectorConnectionRevoked" }),
    ev(40_760, "BotMessageSend"),
  );
  const transcript: RunSteps = {
    status: "ready", totalMs: 44_947, turnNumber: 1,
    steps: [
      step("Meeting Management MCP Server", "setup", "MCP server", 5068, 568, 2, { component: MCP }),
      step("Search Sources", "knowledge", "Knowledge", 9195, 12_687, 8),
      step("Office365Outlook — SendanemailV2_8xT", "action", "Connector Action", 43_000, 1400, 20, { component: TOOL, failed: true }),
    ],
    events: [card("ConnectorConnectionRevoked", "Error", 44_947, 23, true), card("CurrentTime", "Scope: local", 44_947, 24),
      card("On Error", "Topic", 44_947, 25), card("Else: Else", "Condition branch", 44_947, 26), card("Inactive", "Topic", 900_000, 33)],
  };

  it("keeps the transcript's cards, times the ones Application Insights logs and moves the others back from the shared reply", () => {
    const r = withAppInsightsTimes(events, transcript);
    expect(r).toMatchObject({ status: "ready", source: "appInsights", totalMs: 40_760, turnNumber: 1 });
    expect(r.steps.map((s) => [s.name, s.typeLabel, s.startMs, s.durationMs, s.failed, s.seq])).toEqual([
      // The server's three MCP calls; the search only the transcript records; the tool until its failed call ends.
      ["Meeting Management MCP Server", "MCP server", 244, 1167, false, 2],
      ["Search Sources", "Knowledge", 9195 - 4187, 12_687, false, 8],
      ["Office365Outlook — SendanemailV2_8xT", "Connector Action", 39_625, 812, true, 20],
      // On Error, a node-trace card in the transcript, is timed by its TopicStart up to the reply.
      ["On Error", "Topic", 40_752, 8, false, 25],
    ]);
    expect(r.events?.map((e) => [e.name, e.atMs])).toEqual([["ConnectorConnectionRevoked", 40_760], ["CurrentTime", 40_760], ["Else: Else", 40_760],
      ["Inactive", 900_000 - 4187]]);
  });

  it("keeps the transcript's time for a tool Application Insights didn't time (no end event or call)", () => {
    const r = withAppInsightsTimes(response(
      ev(0, "BotMessageReceived"), ev(1000, "TopicStart", { TopicName: TOOL }), ev(3000, "TopicStart", { TopicName: "cr7f9_agent.topic.Goodbye" }),
      ev(3500, "BotMessageSend"),
    ), { status: "ready", totalMs: 4000, steps: [step("Send", "action", "Connector Action", 1600, 400, 5, { component: TOOL })] });
    expect(r.steps.map((s) => [s.name, s.startMs, s.durationMs])).toEqual([["Send", 1100, 400]]);
  });

  it("keeps a Reasoning step, only the transcript records it", () => {
    const r = withAppInsightsTimes(response(ev(0, "BotMessageReceived"), ev(3000, "BotMessageSend")),
      { status: "ready", totalMs: 3500, steps: [step("Reasoning", "reasoning", "Reasoning", 1000, 300, 2)] });
    expect(r.steps.map((s) => [s.name, s.startMs, s.durationMs])).toEqual([["Reasoning", 500, 300]]);
  });

  it("times a child agent's topic too, and moves a card back without shortening it", () => {
    const CHILD_TOPIC = "cr7f9_agent.topic.Lookup";
    const r = withAppInsightsTimes(response(
      ev(0, "BotMessageReceived"), ev(2500, "TopicStart", { TopicName: CHILD_TOPIC }), ev(5500, "TopicEnd", { TopicName: CHILD_TOPIC }), ev(6000, "BotMessageSend"),
    ), { status: "ready", totalMs: 9000, steps: [
      step("Research", "childAgent", "Child agent", 1000, 7000, 3, { component: "cr7f9_agent.agent.Research" }),
      step("Lookup", "topic", "Topic", 5000, 100, 4, { component: CHILD_TOPIC, depth: 1 }),
    ] });
    expect(r.steps.map((s) => [s.name, s.depth, s.startMs, s.durationMs])).toEqual([["Research", 0, -2000, 7000], ["Lookup", 1, 2500, 3000]]);
    // Only the part within the turn counts as covered.
    expect(unattributedMs(r.steps, 6000)).toBe(1000);
  });

  it("shows the steps Application Insights logs alone until the transcript is saved", () => {
    const alone = parseAppInsightsSteps(events);
    expect(withAppInsightsTimes(events, null)).toEqual(alone);
    expect(withAppInsightsTimes(events, { status: "notSaved", totalMs: null, steps: [] })).toEqual(alone);
    expect(alone.steps.map((s) => [s.typeLabel, s.name])).toEqual([["MCP server", "Office 365 Outlook - Meeting Management"],
      ["Connector Action", "Office365Outlook — SendanemailV2_8xT"], ["Topic", "On Error"]]);
    expect(withAppInsightsTimes(response(), transcript)).toMatchObject({ status: "notLogged" });
  });
});
describe("runStepsKql", () => {
  it("queries the conversation's events around the prompt, as the agent-time query", () => {
    const kql = runStepsKql("00000000-0000-4000-8000-0000000000c2", "2026-11-23T14:07:27.000Z");
    expect(kql).toContain('let sent = todatetime("2026-11-23T14:07:27.000Z");');
    expect(kql).toContain("union customEvents, dependencies");
    expect(kql).toContain("(sent - 10m) .. (sent + 1h)");
    expect(kql).toContain('tostring(customDimensions.conversationId) == "00000000-0000-4000-8000-0000000000c2"');
  });
});
