import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseTimeAgent } from "../models/types";

const listRecords = vi.fn();
const performUnboundAction = vi.fn();
vi.mock("../services/dataverse/dataverseGateway", () => ({
  CURRENT_ORG: "current",
  DataverseError: class extends Error {},
  normalizeOrgUrl: (url: string) => url.trim().replace(/\/+$/, ""),
  listRecords: (...args: unknown[]) => listRecords(...args),
  performUnboundAction: (...args: unknown[]) => performUnboundAction(...args),
}));

const { discoverRecentPrompts, kitTestSetPrompts, listEvaluationTestSets, listKitTestSets } = await import("../services/dataverse/promptDiscovery");

const agent = {
  id: "a@env", botId: "00000000-0000-4000-8000-0000000000b2", name: "Hiring Agent", environmentUrl: "https://contoso.crm.dynamics.com",
  dataSource: "appInsights", appInsightsConfigId: "6b1f2c3d-0000-4000-8000-000000000001",
} as ResponseTimeAgent;
const transcript = (...turns: string[]) => ({ content: JSON.stringify({ activities: turns.map((text) => ({ type: "message", from: { role: 1 }, text })) }) });

describe("discoverRecentPrompts (Conversation transcripts prompt input)", () => {
  beforeEach(() => {
    listRecords.mockReset();
    performUnboundAction.mockReset();
  });

  it("reads the transcripts only, even for an agent measured with Application Insights", async () => {
    listRecords.mockResolvedValue([transcript("hi", "where is my order")]);
    expect((await discoverRecentPrompts(agent, 15)).prompts.map((p) => p.text)).toEqual(["hi"]);
    expect(listRecords.mock.calls[0][1]).toBe("conversationtranscripts");
    // Application Insights is for agent time and run details, not a prompt source: not asked even with no transcripts.
    listRecords.mockResolvedValue([]);
    expect(await discoverRecentPrompts(agent, 15)).toEqual({ prompts: [] });
    expect(performUnboundAction).not.toHaveBeenCalled();
  });
});

describe("Kit test sets in the Kit environment", () => {
  const setId = "11111111-2222-4333-8444-555555555555";
  const missingParent = new Error("List records: Could not find a property named '_cat_parent_value' on type 'Microsoft.Dynamics.CRM.cat_copilottest'.");
  const usesParent = (options: { select?: string[]; filter?: string }) =>
    Boolean(options.select?.includes("_cat_parent_value") || options.filter?.includes("_cat_parent_value"));

  beforeEach(() => { listRecords.mockReset(); });

  it("works with an older Kit that has no multi-turn (cat_parent) column, instead of saying it isn't installed", async () => {
    listRecords.mockImplementation(async (_org: string, entitySet: string, options: { select?: string[]; filter?: string }) => {
      if (entitySet === "cat_copilottestsets") return [{ cat_copilottestsetid: setId, cat_name: "Hiring" }];
      if (usesParent(options)) throw missingParent;
      return [
        { cat_copilottestid: "t1", _cat_copilottestsetid_value: setId, cat_testutterance: "How do I apply?", cat_order: 1 },
        { cat_copilottestid: "t2", _cat_copilottestsetid_value: setId, cat_testutterance: "Who reviews my application?", cat_order: 2 },
      ];
    });
    expect(await listKitTestSets()).toEqual([{ id: setId, name: "Hiring", caseCount: 2 }]);
    const prompts = await kitTestSetPrompts(setId);
    expect(prompts.map((p) => p.text)).toEqual(["How do I apply?", "Who reviews my application?"]);
  });

  it("reads the Kit environment, not the agent's, and leaves out test sets without test cases", async () => {
    listRecords.mockImplementation(async (_org: string, entitySet: string) => (entitySet === "cat_copilottestsets"
      ? [{ cat_copilottestsetid: setId, cat_name: "Hiring" }, { cat_copilottestsetid: "99999999-2222-4333-8444-555555555555", cat_name: "Empty" }]
      : [{ _cat_copilottestsetid_value: setId.toUpperCase() }]));
    expect(await listKitTestSets()).toEqual([{ id: setId, name: "Hiring", caseCount: 1 }]);
    expect(listRecords.mock.calls.every(([org]) => org === "current")).toBe(true);
  });
});

describe("Copilot Studio evaluation test sets", () => {
  beforeEach(() => { listRecords.mockReset(); });

  it("counts a set's single-message cases whatever the id's letter case, and leaves out sets without any", async () => {
    const yaml = (input: string) => `kind: EvaluationData\nrows:\n  - input: ${input}\n`;
    listRecords.mockResolvedValue([
      { botcomponentid: "aaaaaaaa-0000-4000-8000-000000000001", name: "test", data: "kind: EvaluationSet\ngraders: []" },
      { botcomponentid: "aaaaaaaa-0000-4000-8000-000000000002", name: "Empty", data: "kind: EvaluationSet\ngraders: []" },
      { botcomponentid: "c1", data: yaml("one"), _parentbotcomponentid_value: "AAAAAAAA-0000-4000-8000-000000000001" },
      { botcomponentid: "c2", data: yaml("two"), _parentbotcomponentid_value: "aaaaaaaa-0000-4000-8000-000000000001" },
      { botcomponentid: "c3", data: "kind: MultiTurnEvaluationCase\nactivities: []", _parentbotcomponentid_value: "aaaaaaaa-0000-4000-8000-000000000002" },
    ]);
    expect(await listEvaluationTestSets(agent)).toEqual([{ id: "aaaaaaaa-0000-4000-8000-000000000001", name: "test", caseCount: 2 }]);
  });
});
