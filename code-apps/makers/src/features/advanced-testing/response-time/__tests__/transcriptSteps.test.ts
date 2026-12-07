import { describe, expect, it } from "vitest";
import { UnreadableTranscriptError, connectedAgentSteps, parseRunSteps } from "../utils/transcriptSteps";
import { unattributedMs } from "../utils/stepSources";

// Synthetic transcripts in the conversationtranscripts.content shape (role 1 = user, 0 = agent). Millisecond timestamps keep
// the expected values exact; real transcripts use `timestamp` in seconds (last test).
const T0 = 1_763_400_000_000;
const user = (ms: number) => ({ type: "message", from: { role: 1 }, timestampMs: T0 + ms, text: "question" });
const reply = (ms: number) => ({ type: "message", from: { role: 0 }, timestampMs: T0 + ms, text: "answer" });
const ev = (ms: number, name: string, value: Record<string, unknown> = {}) => ({ type: "event", name, timestampMs: T0 + ms, value });
const transcript = (...activities: object[]) => JSON.stringify({ activities });
const triggered = (ms: number, stepId: string, taskDialogId: string, type: string, planIdentifier = "p1") =>
  ev(ms, "DynamicPlanStepTriggered", { stepId, taskDialogId, type, planIdentifier });
const finished = (ms: number, stepId: string, executionTime: string, state = "completed") =>
  ev(ms, "DynamicPlanStepFinished", { stepId, executionTime, state });

const summary = (content: string) => {
  const r = parseRunSteps(content);
  return { ...r, steps: r.steps.map((s) => [s.name, s.typeLabel, s.startMs, s.durationMs, s.depth]) };
};
const unattributed = (content: string) => {
  const r = parseRunSteps(content);
  return unattributedMs(r.steps, r.totalMs as number);
};

describe("parseRunSteps", () => {
  it("ends a step without a finish event at its search results or the next plan, and leaves the time between steps unattributed", () => {
    const plan = (ms: number) => ev(ms, "DynamicPlanReceived", { planIdentifier: "p1", isFinalPlan: false });
    const content = transcript(
      user(0),
      plan(3000), triggered(3005, "k1", "P:UniversalSearchTool", "KnowledgeSource"), ev(15700, "UniversalSearchToolTraceData", { knowledgeSources: ["s"] }),
      plan(20800), triggered(20805, "k2", "P:UniversalSearchTool", "KnowledgeSource"),
      plan(33000), triggered(33505, "a1", "cr_agent.action.SendEmail", "Action"), finished(34900, "a1", "00:00:01.395", "failed"),
      reply(34950),
    );
    expect(summary(content).steps.map(([name, , start, duration]) => [name, start, duration])).toEqual([
      ["Search Sources", 3005, 12695], ["Search Sources", 20805, 12195], ["SendEmail", 33505, 1395],
    ]);
    expect(unattributed(content)).toBe(34950 - 12695 - 12195 - 1395);
  });

  it("reads Microsoft Copilot Harness tool calls (ToolCallTrace) like Agent Debugger, a skill without an end event up to its last status", () => {
    const tool = (ms: number, status: string, value: Record<string, unknown>) => ({ type: "event", valueType: `ToolCallTrace${status}`, timestampMs: T0 + ms, value });
    const content = transcript(
      user(0),
      ev(500, "ThinkingTrace", { thinkingText: "Checking the knowledge" }),
      tool(6676, ":Started", { toolCallId: "k1", toolName: "knowledge_search_files", toolDisplayName: "Searching knowledge" }),
      tool(10374, ":Completed", { toolCallId: "k1", toolName: "knowledge_search_files", toolDisplayName: "Searched knowledge" }),
      tool(13190, ":Started", { toolCallId: "s1", toolName: "skill", toolDisplayName: "analyzing-pdf", componentSchemaName: "analyzing-pdf" }),
      tool(15000, "", { status: "Running Bash..." }),
      tool(20183, "", { status: "Running Bash..." }),
      reply(37563),
    );
    expect(summary(content)).toMatchObject({
      status: "ready", totalMs: 37563,
      steps: [["Reasoning", "Reasoning", 500, 0, 0], ["Searching knowledge", "Knowledge", 6676, 3698, 0], ["analyzing-pdf", "Skill", 13190, 6993, 0]],
    });
    expect(unattributed(content)).toBe(37563 - 3698 - 6993);
  });

  it("shows each Microsoft Copilot Harness thought as a Reasoning step, timed as Agent Debugger from its first chunk to its last", () => {
    expect(summary(transcript(user(0), ev(300, "ThinkingTrace", { thinkingText: "x" }), reply(4000)))).toMatchObject({
      status: "ready", steps: [["Reasoning", "Reasoning", 300, 0, 0]],
    });
    // Chunks build a thought; a trace equal to them closes it, so the next chunk starts a second thought. The closing trace
    // is written with the reply, so it doesn't extend the thought: the time to write the answer stays unattributed.
    const think = (ms: number, thinkingText: string) => ev(ms, "ThinkingTrace", { thinkingText });
    const twoThoughts = transcript(user(0), think(100, "Reading "), think(400, "the request."), think(500, "Reading the request."),
      think(900, "Checking "), think(950, "files."), think(1500, "Checking files."), reply(1510));
    expect(summary(twoThoughts).steps).toEqual([["Reasoning", "Reasoning", 100, 300, 0], ["Reasoning", "Reasoning", 900, 50, 0]]);
    // Each keeps its text, as Agent Debugger shows it.
    // Chunks ending with a blank line the closing trace doesn't have still close the thought: two boxes, not one running on.
    const blankLine = transcript(user(0), think(100, "Reading "), think(200, "the request."), think(210, "\n\n"), think(500, "Reading the request."),
      think(900, "Checking files."), think(910, "\n\n"), think(1500, "Checking files."), reply(5000));
    expect(summary(blankLine).steps).toEqual([["Reasoning", "Reasoning", 100, 110, 0], ["Reasoning", "Reasoning", 900, 10, 0]]);
    // Each keeps its text once.
    expect(parseRunSteps(blankLine).steps.map((s) => s.thought)).toEqual(["Reading the request.", "Checking files."]);
    expect(unattributed(twoThoughts)).toBe(1510 - 300 - 50);
  });

  it("times a thought that starts while a skill runs from its first chunk, as Agent Debugger orders it", () => {
    const tool = (ms: number, status: string, value: Record<string, unknown>) => ({ type: "event", valueType: `ToolCallTrace${status}`, timestampMs: T0 + ms, value });
    const content = transcript(user(0),
      tool(1000, ":Started", { toolCallId: "s1", toolName: "skill", toolDisplayName: "analyzing-pdf" }),
      ev(3000, "ThinkingTrace", { thinkingText: "Opening the file." }), tool(4000, "", { status: "Running Bash..." }),
      ev(8000, "ThinkingTrace", { thinkingText: "Writing the guide." }), reply(10000));
    expect(summary(content).steps).toEqual([["analyzing-pdf", "Skill", 1000, 3000, 0], ["Reasoning", "Reasoning", 3000, 5000, 0]]);
  });

  it("times an MCP server connection, the rest of the turn being unattributed", () => {
    const content = transcript(
      user(0),
      ev(1010, "DynamicServerInitialize"), ev(1500, "DynamicServerInitializeConfirmation"), ev(2490, "DynamicServerToolsList"),
      reply(9976),
    );
    expect(summary(content)).toMatchObject({
      status: "ready", totalMs: 9976,
      steps: [["MCP Server", "MCP server", 1010, 1480, 0]],
    });
    expect(parseRunSteps(content).steps[0].detail).toBeUndefined();
    expect(unattributed(content)).toBe(9976 - 1480);
  });

  it("names a connected agent from its trace and keeps the time of a step that closes after the reply, as Agent Debugger", () => {
    const content = transcript(
      user(0),
      ev(100, "DynamicPlanReceived", { planIdentifier: "p1", isFinalPlan: true }),
      triggered(6460, "s1", "cr5a2_hiring.InvokeConnectedAgentTaskAction.InterviewAgent", "Action"),
      ev(6470, "ConnectedAgentInitializeTraceData", { planStepId: "s1", botSchemaName: "cr5a2_interviewAgent" }),
      reply(75822),
      finished(76120, "s1", "00:01:09.6600000"),
    );
    // The turn ends when the step does, 298 ms after the reply.
    expect(summary(content)).toMatchObject({
      totalMs: 76120, lastReplyMs: 75822,
      steps: [["InterviewAgent", "Connected agent", 6460, 69660, 0]],
    });
    expect(unattributed(content)).toBe(6460);
  });

  it("lists a child plan's steps indented under their parent with knowledge sources, without counting them twice", () => {
    const content = transcript(
      user(0),
      triggered(1000, "s1", "cr5a2_main.agent.Research", "Agent"),
      ev(1100, "DynamicPlanReceived", { planIdentifier: "p2", parentPlanStepIdentifier: "s1" }),
      triggered(1500, "s2", "P:UniversalSearchTool", "KnowledgeSource", "p2"),
      ev(2000, "UniversalSearchToolTraceData", { knowledgeSources: ["site", "file"] }),
      finished(4000, "s2", "00:00:02.5000000"),
      finished(5000, "s1", "00:00:04.0000000"),
      reply(6000),
    );
    expect(summary(content).steps).toEqual([["Research", "Child agent", 1000, 4000, 0], ["Search Sources", "Knowledge", 1500, 2500, 1]]);
    expect(parseRunSteps(content).steps[1].detail).toBe("2 knowledge sources");
    expect(unattributed(content)).toBe(2000);
  });

  it("measures only the last user message of a multi-turn conversation", () => {
    const content = transcript(
      user(0), triggered(500, "old", "P:UniversalSearchTool", "KnowledgeSource"), finished(900, "old", "00:00:00.4000000"), reply(2000),
      user(10_000), triggered(10_500, "s1", "P:UniversalSearchTool", "KnowledgeSource"), finished(11_500, "s1", "00:00:01.0000000"), reply(13_000),
    );
    expect(summary(content)).toMatchObject({
      totalMs: 3000, turnNumber: 2,
      steps: [["Search Sources", "Knowledge", 500, 1000, 0]],
    });
  });

  it("marks a step that failed or hadn't finished when the agent replied", () => {
    const steps = parseRunSteps(transcript(
      user(0),
      triggered(200, "s1", "cr5a2_shop.action.Orders-GetOrder", "Action"), finished(800, "s1", "00:00:00.6000000", "failed"),
      triggered(1000, "s2", "MCP:search_docs", "Unknown"),
      reply(3000),
    )).steps;
    expect(steps.find((s) => s.id === "s1")).toMatchObject({ name: "Orders — GetOrder", typeLabel: "Connector Action", failed: true, finished: true });
    expect(steps.find((s) => s.id === "s2")).toMatchObject({ name: "search_docs", typeLabel: "MCP tool", finished: false, durationMs: 2000 });
  });

  it("leaves out a child agent's own plumbing and adds the variables, intents and errors of the whole turn, as Agent Debugger", () => {
    // Hiring Agent Standard Harness, Run003: the child agent hands over, then the agent falls back and sets Answer.
    const r = parseRunSteps(transcript(
      user(0),
      ev(11_000, "DynamicPlanReceived", { planIdentifier: "p1" }),
      triggered(11_000, "s1", "ppa_hiringagent.agent.Agent", "Agent"),
      ev(15_000, "DynamicPlanReceived", { planIdentifier: "p2", parentPlanStepIdentifier: "s1" }),
      triggered(15_000, "s2", "P:CaptureContextTool", "Unknown", "p2"),
      finished(15_200, "s1", "00:00:04.1804548"),
      { type: "trace", valueType: "IntentRecognition", timestampMs: T0 + 22_000, value: { intentTitle: "Greeting" } },
      { type: "trace", valueType: "ErrorTraceData", timestampMs: T0 + 22_500, value: { errorCode: "ContentFiltered" } },
      reply(23_000),
      // Stamped 3 ms after the reply it produced.
      { type: "trace", valueType: "VariableAssignment", timestampMs: T0 + 23_003, value: { name: "Answer", type: "local", newValue: "" } },
      { type: "trace", valueType: "VariableAssignment", timestampMs: T0 + 40_000, value: { name: "Later" } },
    ));
    expect(r.steps.map((s) => [s.name, s.typeLabel, s.depth])).toEqual([["Agent", "Child agent", 0]]);
    expect(r.events?.map((e) => [e.name, e.typeLabel, e.atMs, e.failed])).toEqual([
      ["Greeting", "Intent Recognition", 22_000, false], ["ContentFiltered", "Error", 22_500, true], ["Answer", "Scope: local", 23_003, false],
      ["Later", "Variable assignment", 40_000, false],
    ]);
  });

  it("shows a classic run's variables instead of no step details", () => {
    const r = parseRunSteps(transcript(user(0), { type: "trace", valueType: "VariableAssignment", timestampMs: T0 + 900, value: { name: "Topic.Answer" } }, reply(1000)));
    expect(r).toMatchObject({ status: "ready", events: [{ name: "Topic.Answer", typeLabel: "Variable assignment" }] });
  });

  it("reports why there are no steps", () => {
    expect(parseRunSteps(null)).toEqual({ status: "notSaved", totalMs: null, steps: [] });
    expect(parseRunSteps(transcript(user(0), reply(4331)))).toEqual({ status: "noSteps", totalMs: 4331, firstReplyMs: 4331, lastReplyMs: 4331, steps: [] });
    expect(parseRunSteps(transcript(user(0), reply(6 * 60_000)))).toMatchObject({ status: "noReply", totalMs: null });
    // Unreadable content is an error (Retry), not "no step details".
    expect(() => parseRunSteps("{not json")).toThrow(UnreadableTranscriptError);
    expect(() => parseRunSteps("")).toThrow(UnreadableTranscriptError);
    expect(() => parseRunSteps(JSON.stringify({ activities: "x" }))).toThrow(UnreadableTranscriptError);
  });

  it("ends the turn at the agent's last reply and records its first (a progress message first)", () => {
    // A reply after the 5-minute window (e.g. the Inactive topic) is neither.
    expect(parseRunSteps(transcript(user(0), reply(2000), reply(9000), reply(6 * 60_000)))).toMatchObject({ totalMs: 9000, firstReplyMs: 2000, lastReplyMs: 9000 });
  });

  it("ends the turn where Agent Debugger does: when the turn completes or a step ends, just after the last reply", () => {
    // ZAVA Hiring Agent Run000 "What kinds of tasks can you help me with…": reply at 12,239 ms, turn.complete at 12,591 ms.
    expect(parseRunSteps(transcript(user(0), reply(12_239), ev(12_591, "turn.complete"))))
      .toEqual({ status: "noSteps", totalMs: 12_591, firstReplyMs: 12_239, lastReplyMs: 12_239, steps: [] });
    // A plan step finishing after the reply keeps its time and ends the turn; a completion recorded more than 5 s after
    // the reply belongs to what follows.
    const plan = transcript(user(0), ev(100, "DynamicPlanReceived", { planIdentifier: "p1" }), triggered(200, "a1", "cr_agent.action.Log", "Action"),
      reply(3000), finished(3400, "a1", "00:00:03.200"), ev(9000, "turn.complete"));
    expect(parseRunSteps(plan)).toMatchObject({ totalMs: 3400, lastReplyMs: 3000 });
    expect(unattributed(plan)).toBe(3400 - 3200);
  });

  it("matches trace events by valueType and reads string, ISO and millisecond timestamps", () => {
    const iso = (ms: number) => new Date(T0 + ms).toISOString();
    const r = parseRunSteps(JSON.stringify({ activities: [
      { type: "message", from: { role: 1 }, timestampMs: String(T0) },
      { type: "event", valueType: "DynamicPlanStepTriggered", timestamp: iso(400), value: { stepId: "s1", taskDialogId: "cr5a2_x.InvokeConnectedAgentTaskAction.InterviewAgent", type: "Action", planIdentifier: "p1" } },
      { type: "trace", valueType: "ConnectedAgentInitializeTraceData", timestamp: T0 + 450, value: { planStepId: "s1", botSchemaName: "cr5a2_interviewAgent" } },
      { type: "event", valueType: "DynamicPlanStepFinished", timestampMs: String(T0 + 1650), value: { stepId: "s1", executionTime: "00:00:01.2500000", state: "completed" } },
      { type: "message", from: { role: 0 }, timestamp: iso(2000) },
    ] }));
    expect(r.steps.map((s) => [s.name, s.typeLabel, s.startMs, s.durationMs])).toEqual([["InterviewAgent", "Connected agent", 400, 1250]]);
  });

  it("sorts activities by time and counts a re-emitted step once", () => {
    const r = parseRunSteps(transcript(
      reply(3000),
      triggered(1000, "s1", "P:UniversalSearchTool", "KnowledgeSource"),
      user(0),
      triggered(1000, "s1", "P:UniversalSearchTool", "KnowledgeSource"),
      finished(2000, "s1", "00:00:01.0000000"),
      ev(2500, "UniversalSearchToolTraceData", { knowledgeSources: "not a list" }),
    ));
    expect(r.steps.map((s) => [s.name, s.startMs, s.durationMs])).toEqual([["Search Sources", 1000, 1000]]);
    expect(r.steps[0].detail).toBeUndefined();
    // Cards keep their position in the transcript, as Agent Debugger orders them.
    expect(r.steps[0].seq).toBe(1);
  });

  it("records where each step ran: tool servers, knowledge sources searched, and the step's component", () => {
    const steps = parseRunSteps(transcript(
      user(0),
      ev(100, "DynamicServerInitialize", { dialogSchemaName: "ppa_iv.action.WorkIQUserMCP-WorkIQUserPreview" }),
      ev(300, "DynamicServerInitializeConfirmation", { dialogSchemaName: "ppa_iv.action.WorkIQUserMCP-WorkIQUserPreview" }),
      triggered(500, "s1", "P:UniversalSearchTool", "KnowledgeSource"),
      ev(900, "UniversalSearchToolTraceData", { knowledgeSources: ["ppa_iv.topic.Resume_JobRole_xg_NqdiI54nj20epihD", "ppa_iv.topic.Faq_ab_Zz12345678"] }),
      finished(1000, "s1", "00:00:00.5000000"),
      triggered(1200, "s2", "ppa_iv.topic.StoreHours", "CustomTopic"), finished(1500, "s2", "00:00:00.3000000"),
      triggered(1600, "s3", "MCP:ppa_iv.action.WorkIQUserMCP-WorkIQUserPreview:GetMyDetails", "Unknown"), finished(1700, "s3", "00:00:00.1000000"),
      ev(2000, "KnowledgeTraceData", { citedKnowledgeSources: ["ppa_iv.topic.Resume_JobRole_xg_NqdiI54nj20epihD"] }),
      reply(2500),
    )).steps;
    const by = (name: string) => steps.find((s) => s.name === name);
    expect(by("Work IQ User Preview")).toMatchObject({ typeLabel: "MCP server", component: "ppa_iv.action.WorkIQUserMCP-WorkIQUserPreview" });
    expect(by("Search Sources")).toMatchObject({ sources: ["ppa_iv.topic.Resume_JobRole_xg_NqdiI54nj20epihD", "ppa_iv.topic.Faq_ab_Zz12345678"], component: undefined });
    expect(by("StoreHours")?.component).toBe("ppa_iv.topic.StoreHours");
    expect(by("GetMyDetails")?.component).toBe("ppa_iv.action.WorkIQUserMCP-WorkIQUserPreview");
  });

  it("adds Agent Debugger's condition branches and the topics only node traces record, in transcript order, also after the reply", () => {
    // Contoso Support Assistant - Auth: a failed connector call, then On Error; Inactive runs 15 minutes later.
    const trace = (ms: number, valueType: string, value: Record<string, unknown>) => ({ type: "trace", valueType, timestampMs: T0 + ms, value });
    const node = (ms: number, topicDisplayName: string, extra: Record<string, unknown> = {}) => trace(ms, "NodeTraceData", { nodeId: "n", topicDisplayName, ...extra });
    const r = parseRunSteps(transcript(
      user(0),
      triggered(1000, "s1", "cr_x.action.Office365Outlook-SendEmail", "Action"), finished(1500, "s1", "00:00:00.5000000", "failed"),
      trace(1500, "ErrorTraceData", { errorCode: "ConnectorConnectionRevoked" }),
      trace(1500, "VariableAssignment", { name: "CurrentTime", type: "local" }),
      node(1500, "On Error"),
      node(1500, "On Error", { conditionGroupId: "condition_1", conditionBranchId: "condition_1ElseActions", conditionBranchDisplayName: "Else" }),
      reply(1510),
      node(15 * 60_000, "Inactive"),
      { type: "trace", valueType: "DialogTracing", timestampMs: T0 + 15 * 60_000, value: { actions: [
        { resultTrace: { $type: "ConditionGroupTrace", conditionGroupId: "g", conditionBranchId: "g1", conditionExpression: "=IsBlank(Topic.Answer)" } },
        { resultTrace: { $type: "SendActivityTrace" } },
      ] } },
    ));
    expect(r.events?.map((e) => [e.name, e.typeLabel])).toEqual([
      ["ConnectorConnectionRevoked", "Error"], ["CurrentTime", "Scope: local"], ["On Error", "Topic"], ["Else: Else", "Condition branch"],
      ["Inactive", "Topic"], ["Answer is blank", "Condition branch"],
    ]);
    expect(r.events?.find((e) => e.name === "Inactive")?.atMs).toBe(15 * 60_000);
    // Cards follow the transcript: the connector action comes before the error it raised.
    expect(r.steps[0].seq).toBeLessThan(r.events?.[0].seq as number);
  });

  it("doesn't repeat a topic a plan step shows as a node-trace card, and shows generative answers outside a plan step once", () => {
    const node = (ms: number, topicDisplayName: string) => ({ type: "trace", valueType: "NodeTraceData", timestampMs: T0 + ms, value: { topicDisplayName } });
    const answers = (ms: number) => ({ type: "trace", valueType: "GenerativeAnswersSupportData", timestampMs: T0 + ms, value: {} });
    const r = parseRunSteps(transcript(
      user(0),
      triggered(100, "s1", "cr_x.topic.ThankYou", "CustomTopic"), node(150, "Vielen Dank"), node(160, "ThankYou"), answers(170),
      finished(200, "s1", "00:00:00.1000000"),
      answers(300), answers(400),
      reply(500),
    ));
    expect(r.steps.map((s) => s.name)).toEqual(["ThankYou"]);
    // "Vielen Dank" is the topic's display name: only the flow knows it (from botcomponents) and leaves the card out.
    expect(r.events?.map((e) => [e.name, e.typeLabel])).toEqual([["Vielen Dank", "Topic"], ["GenerativeAnswers", "Diagnostic"]]);
    expect(r.events?.[1].atMs).toBe(300);
  });

  it("shows a connected agent's MCP server connections when it ran no plan step, as Agent Debugger falls back to", () => {
    const child = transcript(
      { type: "message", name: "startConnectedAgent", from: { role: 1 }, timestampMs: T0 + 1000 },
      ev(1700, "DynamicServerInitialize", { dialogSchemaName: "ppa_iv.action.WorkIQUserMCP-WorkIQUserPreview" }),
      ev(2400, "DynamicServerToolsList", { dialogSchemaName: "ppa_iv.action.WorkIQUserMCP-WorkIQUserPreview" }),
    );
    expect(connectedAgentSteps([child], { startedAtMs: T0, totalMs: 9000 }, { id: "s1", seq: 4 }).map((s) => [s.name, s.typeLabel, s.depth, s.startMs, s.durationMs, s.seq]))
      .toEqual([["Work IQ User Preview", "MCP server", 1, 1700, 700, 4.001]]);
    // A connected agent call records where its transcript is.
    const parent = parseRunSteps(transcript(user(0), triggered(100, "s1", "x.InvokeConnectedAgentTaskAction.Child", "Action"),
      ev(200, "ConnectedAgentInitializeTraceData", { planStepId: "s1", sessionId: "sess", conversationId: "conv_sess" }), reply(9000)), "conv");
    expect(parent).toMatchObject({ startedAtMs: T0, steps: [{ childConversationId: "conv_sess" }] });
  });

  it("reads timestamps in seconds", () => {    const sec = (ms: number) => (T0 + ms) / 1000;
    const r = parseRunSteps(JSON.stringify({ activities: [
      { type: "message", from: { role: 1 }, timestamp: sec(0) },
      { type: "event", name: "DynamicServerInitialize", timestamp: sec(1000) },
      { type: "message", from: { role: 0 }, timestamp: sec(4250) },
    ] }));
    expect(r.status).toBe("ready");
    expect(r.totalMs).toBeCloseTo(4250, 0);
  });
});
