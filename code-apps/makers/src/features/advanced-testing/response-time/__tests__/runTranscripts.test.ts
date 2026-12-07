import { beforeEach, describe, expect, it, vi } from "vitest";

const { listRecords } = vi.hoisted(() => ({ listRecords: vi.fn() }));
vi.mock("../services/dataverse/dataverseGateway", () => ({
  DataverseError: class extends Error {
    retryable: boolean;
    constructor(message: string, options: { retryable?: boolean } = {}) {
      super(message);
      this.retryable = options.retryable ?? true;
    }
  },
  normalizeOrgUrl: (url: string) => url.trim().replace(/\/+$/, ""),
  listRecords: (...args: unknown[]) => listRecords(...args),
}));

import { loadRunSteps } from "../services/dataverse/runTranscripts";

const BOT = "11111111-2222-3333-4444-555555555555";
const target = { environmentUrl: "https://contoso.crm.dynamics.com/", agentId: `${BOT}@env1`, conversationId: "a1b2c3d4-conv" };

beforeEach(() => {
  listRecords.mockReset();
});

describe("loadRunSteps", () => {
  it("reads the agent's own latest transcript of the conversation", async () => {
    listRecords.mockResolvedValue([]);
    await expect(loadRunSteps(target)).resolves.toEqual({ status: "notSaved", totalMs: null, steps: [] });
    expect(listRecords).toHaveBeenCalledWith("https://contoso.crm.dynamics.com", "conversationtranscripts", expect.objectContaining({
      filter: `startswith(name, 'a1b2c3d4-conv') and _bot_conversationtranscriptid_value eq ${BOT}`,
      orderBy: "conversationstarttime desc,createdon desc",
      top: 20,
    }));
  });

  it("merges a transcript Copilot Studio saved as several records: the turn ends at the final answer, after a progress message", async () => {
    // ZAVA Store Operations Agent (Microsoft Copilot Harness), Run000: the prompt and an early progress message are in
    // the first record, the final answer in the second (read newest first).
    const T0 = 1_796_122_968_139;
    const start = "2026-12-01T11:02:48Z";
    const first = JSON.stringify({ activities: [
      { type: "message", from: { role: 1 }, timestampMs: T0 },
      { type: "message", from: { role: 0 }, timestampMs: T0 + 5_768 },
    ] });
    const second = JSON.stringify({ activities: [{ type: "message", from: { role: 0 }, timestampMs: T0 + 79_574 }] });
    listRecords.mockResolvedValue([
      { content: second, conversationstarttime: start, metadata: JSON.stringify({ BatchId: 1 }) },
      { content: first, conversationstarttime: start, metadata: JSON.stringify({ BatchId: 0 }) },
    ]);
    await expect(loadRunSteps(target)).resolves.toMatchObject({ totalMs: 79_574, firstReplyMs: 5_768 });
    expect(listRecords).toHaveBeenCalledWith(expect.anything(), "conversationtranscripts", expect.objectContaining({
      select: ["content", "conversationstarttime", "metadata"],
    }));
  });

  it("rejects inputs that can't be put into the filter, without offering a retry", async () => {
    for (const bad of [{ conversationId: "x' or 1 eq 1" }, { agentId: "not-a-guid@env" }, { environmentUrl: "" }]) {
      await expect(loadRunSteps({ ...target, ...bad })).rejects.toMatchObject({ retryable: false });
    }
    expect(listRecords).not.toHaveBeenCalled();
  });

  it("reports a saved transcript with empty content as unreadable", async () => {
    listRecords.mockResolvedValue([{ content: null }]);
    await expect(loadRunSteps(target)).rejects.toThrow("couldn't be read");
  });

  it("reads a connected agent's own transcript records and lists its steps in the agent's box, as Agent Debugger", async () => {
    // Hiring Agent → Interview Agent (Copilot Studio Kit - Sidd, Run001): the parent records only the handoff.
    const T0 = 1_795_000_000_000;
    const at = (ms: number) => ({ timestampMs: T0 + ms });
    const parent = JSON.stringify({ activities: [
      { type: "message", from: { role: 1 }, ...at(0) },
      { type: "event", name: "DynamicPlanStepTriggered", ...at(5850), value: { stepId: "s1", taskDialogId: "ppa_hiringagent.InvokeConnectedAgentTaskAction.InterviewAgent", planIdentifier: "p1" } },
      { type: "event", name: "ConnectedAgentInitializeTraceData", ...at(6100), value: { planStepId: "s1", sessionId: "sess", conversationId: "a1b2c3d4-conv_sess", botSchemaName: "ppa_interviewAgent" } },
      { type: "message", from: { role: 0 }, ...at(72_200) },
      { type: "event", name: "DynamicPlanStepFinished", ...at(72_460), value: { stepId: "s1", executionTime: "00:01:06.6159978", state: "completed" } },
    ] });
    const search = (ms: number, id: string, end: number) => [
      { type: "event", name: "DynamicPlanStepTriggered", ...at(ms), value: { stepId: id, taskDialogId: "P:UniversalSearchTool", type: "KnowledgeSource", planIdentifier: "c1" } },
      { type: "event", name: "DynamicPlanStepFinished", ...at(end), value: { stepId: id, executionTime: "00:00:07.8598214", state: "completed" } },
    ];
    // Split into two records (1 MB batches), merged in order.
    const child1 = JSON.stringify({ activities: [{ type: "message", name: "startConnectedAgent", from: { role: 1 }, ...at(6100) }, ...search(11_440, "k1", 19_300)] });
    const child2 = JSON.stringify({ activities: [...search(22_980, "k2", 31_180), { type: "message", from: { role: 1 }, ...at(71_400) }] });
    listRecords.mockResolvedValueOnce([{ content: parent }]).mockResolvedValueOnce([{ content: child1 }, { content: child2 }]);
    const r = await loadRunSteps(target);
    expect(listRecords).toHaveBeenLastCalledWith("https://contoso.crm.dynamics.com", "conversationtranscripts", expect.objectContaining({
      filter: "contains(name, 'a1b2c3d4-conv_sess')", orderBy: "conversationstarttime asc,createdon asc",
    }));
    expect(r.steps.map((s) => [s.name, s.typeLabel, s.depth, s.startMs, s.durationMs])).toEqual([
      ["InterviewAgent", "Connected agent", 0, 5850, 66_616],
      ["Search Sources", "Knowledge", 1, 11_440, 7860],
      ["Search Sources", "Knowledge", 1, 22_980, 8200],
    ]);
  });

  it("shows the connected agent without its steps when its transcript can't be read", async () => {
    const parent = JSON.stringify({ activities: [
      { type: "message", from: { role: 1 }, timestampMs: 1_795_000_001_000 },
      { type: "event", name: "DynamicPlanStepTriggered", timestampMs: 1_795_000_002_000, value: { stepId: "s1", taskDialogId: "x.InvokeConnectedAgentTaskAction.Child", planIdentifier: "p1" } },
      { type: "event", name: "ConnectedAgentInitializeTraceData", timestampMs: 1_795_000_002_100, value: { planStepId: "s1", sessionId: "sess" } },
      { type: "message", from: { role: 0 }, timestampMs: 1_795_000_005_000 },
    ] });
    listRecords.mockResolvedValueOnce([{ content: parent }]).mockRejectedValueOnce(new Error("no access"));
    const r = await loadRunSteps(target);
    // No conversation id in the trace: the run's id and the session, as Agent Debugger builds it.
    expect(listRecords).toHaveBeenLastCalledWith(expect.anything(), "conversationtranscripts", expect.objectContaining({ filter: "contains(name, 'a1b2c3d4-conv_sess')" }));
    expect(r.steps.map((s) => [s.typeLabel, s.depth])).toEqual([["Connected agent", 0]]);
  });
});
