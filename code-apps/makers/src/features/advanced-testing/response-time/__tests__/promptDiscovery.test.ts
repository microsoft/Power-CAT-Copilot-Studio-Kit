import { describe, expect, it } from "vitest";
import { isMultiTurnCase, parseEvaluationCase, uniqueEvaluationPrompts } from "../utils/evaluationPrompts";
import { uniqueKitTestPrompts } from "../utils/kitTestPrompts";
import { addPrompts, parsePastedPrompts, preselect } from "../utils/promptList";
import { extractUserTurns, rankRecentPrompts } from "../utils/recentPrompts";

const transcript = (turns: [number, string][]) =>
  JSON.stringify({
    activities: [
      { type: "conversationUpdate", from: { role: 1 } },
      ...turns.map(([role, text]) => ({ type: "message", from: { role }, text })),
      { type: "event", from: { role: 1 }, name: "startConversation" },
    ],
  });

describe("extractUserTurns", () => {
  it("keeps user messages in order and ignores bot messages and events", () => {
    expect(extractUserTurns(transcript([[1, "hi"], [0, "Hello!"], [1, " where is my order "], [0, "Let me check"]]))).toEqual(["hi", "where is my order"]);
  });

  it("returns nothing for invalid content", () => {
    expect(extractUserTurns("not json")).toEqual([]);
    expect(extractUserTurns(undefined)).toEqual([]);
  });
});

describe("rankRecentPrompts", () => {
  it("uses each conversation's first message, sent on its own, ranked by how many conversations started with it", () => {
    const ranked = rankRecentPrompts([
      ["Where is my order?", "1234"],
      ["where is my  ORDER?"],
      ["Reset password", "where is my order?"],
      [],
    ]);
    expect(ranked.map((p) => [p.text, p.seenCount])).toEqual([["Where is my order?", 2], ["Reset password", 1]]);
  });

  it("caps the list", () => {
    expect(rankRecentPrompts(Array.from({ length: 40 }, (_, i) => [`question ${i}`, "thanks"]))).toHaveLength(15);
  });
});

describe("evaluation test cases", () => {
  const single = 'kind: EvaluationData\nrows:\n  - source: Manual\n    input: "What license do end users need?"\n';
  const multi = [
    "kind: MultiTurnEvaluationCase",
    "activities:",
    "  - activity:",
    "      value:",
    "        from:",
    "          role: user",
    "      text:",
    "        - Can you help with a deployment?",
    "  - activity:",
    "      value:",
    "        from:",
    "          role: agent",
    "      text:",
    "        - Yes.",
    "  - activity:",
    "      value:",
    "        from:",
    "          role: user",
    "      text:",
    "        - Deploy a Rails app to AWS",
  ].join("\n");

  it("parses single-message rows and skips multi-turn cases", () => {
    expect(parseEvaluationCase(single)).toEqual([{ text: "What license do end users need?" }]);
    expect(parseEvaluationCase(multi)).toEqual([]);
    expect(isMultiTurnCase(multi)).toBe(true);
    expect(isMultiTurnCase(single)).toBe(false);
    expect(parseEvaluationCase("kind: EvaluationSet\ngraders: []")).toEqual([]);
    expect(parseEvaluationCase(": not yaml : [")).toEqual([]);
  });

  it("keeps unique prompts across cases", () => {
    const prompts = uniqueEvaluationPrompts([single, single, multi]);
    expect(prompts.map((p) => p.text)).toEqual(["What license do end users need?"]);
    expect(prompts.every((p) => p.source === "evaluation")).toBe(true);
  });
});

describe("prompt list editing", () => {
  it("splits pasted Excel rows and skips duplicates", () => {
    expect(parsePastedPrompts("What are your hours?\tcol2\r\n\r\nReset password\n")).toEqual(["What are your hours?", "Reset password"]);
    const first = addPrompts([], ["What are your hours?", "Reset password"], "manual");
    const second = addPrompts(first.prompts, ["what are your  HOURS?", "New one"], "manual");
    expect(second.duplicates).toBe(1);
    expect(second.prompts.map((p) => p.text)).toEqual(["What are your hours?", "Reset password", "New one"]);
  });

  it("pre-selects at most 15 prompts", () => {
    const { prompts } = addPrompts([], Array.from({ length: 20 }, (_, i) => `p${i}`), "evaluation");
    expect(preselect(prompts).size).toBe(15);
  });
});

describe("Copilot Studio Kit test sets", () => {
  const test = (id: string, utterance: string | null, extra: Record<string, unknown> = {}) =>
    ({ cat_copilottestid: id, cat_name: id, cat_testutterance: utterance, ...extra });

  it("uses each single-turn test's utterance once, in test order", () => {
    const prompts = uniqueKitTestPrompts([
      test("b", "Where is my order?", { cat_order: 2 }),
      test("a", "Hello", { cat_order: 1 }),
      test("c", "  where is my ORDER? ", { cat_order: 3 }),
      test("d", "", { cat_order: 4 }),
    ]);
    expect(prompts.map((p) => p.text)).toEqual(["Hello", "Where is my order?"]);
    expect(prompts.every((p) => p.source === "kitTestSet")).toBe(true);
  });

  it("skips multi-turn tests and their child tests", () => {
    const prompts = uniqueKitTestPrompts([
      test("PARENT", null, { cat_testtypecode: 5, cat_order: 1 }),
      test("c2", "Order 1234", { _cat_parent_value: "parent", cat_order: 2 }),
      test("c1", "I want to track an order", { _cat_parent_value: "parent", cat_order: 1 }),
      test("c3", "Is it delayed?", { _cat_parent_value: "parent", cat_order: 3 }),
      test("single", "Store hours", { cat_order: 2 }),
    ]);
    expect(prompts).toEqual([{ id: "kit-0", text: "Store hours", source: "kitTestSet" }]);
  });
});
