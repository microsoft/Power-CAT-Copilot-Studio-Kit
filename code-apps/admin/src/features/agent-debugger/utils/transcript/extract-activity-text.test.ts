import { describe, expect, it } from "vitest";
import { extractActivityText, isNonConversationalUserResponse } from "./extract-activity-text";

// Customer-conversation agents log these textless role-1 messages between the real ones.
const omnichannel = { ChannelSpecifier: "omnichannel", nuanceUpdateGrpcState: { SessionId: "session" }, tags: "ChannelId-lcw" };
const handoff = {
  tools: [{ type: "base", toolId: "Documentation-Search", thought: "I'll find the docs.", inputs: { Task: "Find docs" }, outputs: {}, callId: "call_1" }],
  deltaTranscripts: [],
  userQuery: "Find the docs on knowledge sources.",
  userIntent: "I'll find the docs.",
};
const voiceSync = { deltaTranscripts: [] };

describe("customer-conversation orchestration messages", () => {
  it.each([["handoff plan", handoff], ["voice-session sync", voiceSync]])("treats a %s as a transport event, not a user turn", (_, value) => {
    const text = extractActivityText({ value, channelData: omnichannel, attachments: [] });
    expect(text).toBe("");
    expect(isNonConversationalUserResponse(value, text, omnichannel)).toBe(true);
  });

  it("keeps a typed message that carries the same payload", () => {
    const text = extractActivityText({ text: "Yes, that's correct.", value: voiceSync, channelData: omnichannel });
    expect(text).toBe("Yes, that's correct.");
    expect(isNonConversationalUserResponse(voiceSync, text, omnichannel)).toBe(false);
  });
});

const fromInlineHtml = (content: string) =>
  extractActivityText({ attachments: [{ contentType: "text/html", content }] });

describe("extractActivityText inline HTML attachment", () => {
  it("decodes &amp; last, so double-encoded entities stay literal text", () => {
    expect(fromInlineHtml("<p>a &lt; b &amp;&amp; c &gt; d</p>")).toBe("a < b && c > d");
    expect(fromInlineHtml("<p>Type &amp;lt;br&amp;gt; for a new line.</p>")).toBe("Type &lt;br&gt; for a new line.");
    expect(fromInlineHtml("<p>&amp;quot;x&amp;quot; and &amp;#39;y&amp;#39;</p>")).toBe("&quot;x&quot; and &#39;y&#39;");
  });
});
