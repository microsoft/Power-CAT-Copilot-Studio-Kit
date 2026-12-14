import { describe, expect, it } from "vitest";
import { parseConversation } from "../parseTranscript";

const at = (s: number) => ({ timestamp: 1_800_000_000 + s, timestampMs: (1_800_000_000 + s) * 1000 });
const user = (id: string, s: number, text: string) =>
  ({ id, type: "message", ...at(s), from: { id: "caller", role: 1 }, channelId: "lcw", text, channelData: { ChannelSpecifier: "omnichannel" } });
const bot = (id: string, s: number, text: string) =>
  ({ id, type: "message", ...at(s), from: { id: "agent", role: 0 }, channelId: "lcw", text });
// Textless role-1 messages a customer-conversation agent logs for a sub-agent handoff or a voice-session sync.
const signal = (id: string, s: number, value: Record<string, unknown>) =>
  ({ id, type: "message", ...at(s), from: { id: "caller", role: 1 }, channelId: "lcw", attachments: [], value,
    channelData: { ChannelSpecifier: "omnichannel", nuanceUpdateGrpcState: { SessionId: "session" }, tags: "ChannelId-lcw" } });

describe("parseConversation customer-conversation transcripts", () => {
  it("counts only what the caller typed, not orchestration signals", () => {
    const activities = [
      bot("greet", 0, "Hello, how can I help?"),
      user("q1", 10, "Find the docs on knowledge sources."),
      bot("ack", 11, "I'll look for the docs."),
      signal("handoff", 12, { tools: [{ toolId: "Documentation-Search", thought: "I'll find the docs." }], deltaTranscripts: [], userQuery: "Find the docs on knowledge sources.", userIntent: "I'll find the docs." }),
      bot("a1", 20, "Here are the docs."),
      signal("sync", 21, { deltaTranscripts: [] }),
      user("q2", 30, "Yes, that's correct."),
      bot("a2", 32, "Thanks."),
    ];
    const digest = parseConversation([{ name: "conv_bot", conversationstarttime: "2027-01-15T08:00:00Z", content: JSON.stringify({ activities }) }], "Docs");

    expect(digest.userMsgs).toBe(2);
    expect(digest.turns.map((t) => t.text)).toEqual(["Find the docs on knowledge sources.", "Yes, that's correct."]);
  });
});
