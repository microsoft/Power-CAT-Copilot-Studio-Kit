import { describe, expect, it, vi } from "vitest";
import type { TranscriptData } from "../../contracts/transcript";

// The parser's import chain reaches the Power Apps SDK, which can't load in the node test environment.
vi.mock("@microsoft/power-apps/data", () => ({
  getClient: () => ({}),
  deserializeMultiSelectPicklistFields: (value: unknown) => value,
  serializeMultiSelectPicklistFields: (value: unknown) => value,
}));
vi.mock("@microsoft/power-apps/app", () => ({ getContext: async () => ({}) }));

const { parseTranscript } = await import("./parse-transcript");

let clock = 1_800_000_000_000;
const at = () => { clock += 1000; return { timestamp: clock / 1000, timestampMs: clock }; };
const caller = { id: "caller", role: 1 };
const agent = { id: "agent", role: 0 };

/** A customer-conversation voice turn: the orchestrator logs a textless signal, and the plan replies to it. */
function voiceTranscript(searchResult: Record<string, unknown>): TranscriptData {
  return { activities: [
    { id: "q", type: "message", ...at(), from: caller, text: "When is .NET 12 released?" },
    { id: "signal", type: "message", ...at(), from: caller, attachments: [],
      value: { tools: [{ toolId: "UniversalSearchTool" }], deltaTranscripts: [], userQuery: "When is .NET 12 released?", userIntent: "I'll check." },
      channelData: { ChannelSpecifier: "omnichannel", nuanceUpdateGrpcState: { SessionId: "s" } } },
    { id: "trig", type: "event", ...at(), from: agent, replyToId: "signal", valueType: "DynamicPlanStepTriggered",
      value: { taskDialogId: "P:UniversalSearchTool", stepId: "step-1", type: "KnowledgeSource", planIdentifier: "plan-1" } },
    { id: "fin", type: "event", ...at(), from: agent, replyToId: "signal", valueType: "DynamicPlanStepFinished",
      value: { taskDialogId: "P:UniversalSearchTool", stepId: "step-1", executionTime: "00:00:05.83", observation: { search_result: searchResult } } },
    { id: "a", type: "message", ...at(), from: agent, text: ".NET 12 is a future release." },
  ] } as unknown as TranscriptData;
}

const citation = { Id: "https://github.com/dotnet/runtime/milestones", Name: "Milestones · dotnet/runtime" };

describe("parseTranscript customer-conversation voice turns", () => {
  it("keeps the plan steps on the spoken turn instead of a turn for the signal", () => {
    const users = parseTranscript(voiceTranscript({ Speech: { CitationSources: [citation] } })).turns.filter((t) => t.role === "user");
    expect(users.map((t) => t.content)).toEqual(["When is .NET 12 released?"]);
    expect(users[0].debugInfo?.stepExecutions?.map((s) => s.taskDialogId)).toEqual(["P:UniversalSearchTool"]);
  });

  it("reads citations from a spoken knowledge answer", () => {
    const [user] = parseTranscript(voiceTranscript({ Speech: { CitationSources: [citation] } })).turns.filter((t) => t.role === "user");
    expect(user.debugInfo?.citations).toEqual([citation]);
  });
});
