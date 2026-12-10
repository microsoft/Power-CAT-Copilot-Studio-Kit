import { describe, expect, it } from "vitest";
import type { ConversationDigest } from "../../models/AgentAnalysis";
import { promptStats } from "../focus";

const conv = (id: string, start: string, noAnswer: boolean) =>
  ({ id, start, turns: [{ text: "Where is the travel policy?", ms: 1000, topic: null, noAnswer }], feedback: [] }) as unknown as ConversationDigest;

describe("promptStats", () => {
  it("lists only the conversations where knowledge found nothing as no-answer conversations", () => {
    const [p] = promptStats([
      conv("a", "2026-11-01T10:00:00Z", false),
      conv("b", "2026-11-02T10:00:00Z", true),
      conv("c", "2026-11-03T10:00:00Z", false),
    ]);
    expect(p.convs).toHaveLength(3);
    expect(p.noAnswer).toBe(1);
    expect(p.noAnswerConvs).toEqual(["b"]);
    expect(p.noAnswerLast).toBe("2026-11-02T10:00:00Z");
  });
});
