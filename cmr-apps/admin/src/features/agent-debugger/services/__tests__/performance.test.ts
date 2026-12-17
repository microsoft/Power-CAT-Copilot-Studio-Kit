import { beforeEach, describe, expect, it, vi } from "vitest";

const { executeAsync, listWithOrg, getItemWithOrg, getAgentDetails, getEnvironments } = vi.hoisted(() => ({
  executeAsync: vi.fn(),
  listWithOrg: vi.fn(),
  getItemWithOrg: vi.fn(),
  getAgentDetails: vi.fn(),
  getEnvironments: vi.fn().mockResolvedValue({ success: true, data: { value: [] } }),
}));

vi.mock("../../utils/power-apps-init", () => ({
  ensurePowerAppsInitialized: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@microsoft/cmr-apps/app", () => ({
  getContext: vi.fn().mockResolvedValue({ app: { environmentId: "env-1" } }),
}));

vi.mock("@microsoft/cmr-apps/auth", () => ({
  getUser: vi.fn().mockResolvedValue({ objectId: "user-1" }),
}));

vi.mock("@microsoft/cmr-apps/data", () => ({
  getClient: () => ({ executeAsync }),
}));

vi.mock("../../../../data/services/PowerAppsforMakersService", () => ({
  PowerAppsforMakersService: {
    Get_Environments: getEnvironments,
  },
}));

vi.mock("../dataverse-client", () => ({
  getDataverseClient: () => ({ executeAsync }),
  getOrganizations: vi.fn().mockResolvedValue({ success: true, data: { value: [] } }),
  escapeODataStringLiteral: (v: string) => v.replace(/'/g, "''"),
}));

vi.mock("../../../../data/services/MicrosoftDataverseService", () => ({
  MicrosoftDataverseService: {
    ListRecordsWithOrganization: listWithOrg,
    GetItemWithOrganization: getItemWithOrg,
    UpdateRecordWithOrganization: vi.fn(),
  },
}));

vi.mock("../../../../data/services/Cat_agentdetailsesService", () => ({
  Cat_agentdetailsesService: {
    get: getAgentDetails,
  },
}));

import { buildDigestTimeShards, DIGEST_PAGE, loadDigests } from "../../agent-analysis/services/AnalysisStore";
import { AgentAnalysisService } from "../../agent-analysis/services/AgentAnalysisService";
import { mergeLiveAgentOptions } from "../../hooks/use-live-agents";
import { getCachedLiveAgents } from "../live-agent-service";
import { lookupBotComponentNamesById } from "../botcomponents-service";
import { fetchAgentConfig } from "../agent-config-service";
import type { SavedAnalysis } from "../../agent-analysis/models/AgentAnalysis";

beforeEach(() => {
  executeAsync.mockReset();
  listWithOrg.mockReset();
  getItemWithOrg.mockReset();
  getAgentDetails.mockReset();
  getEnvironments.mockReset();
  getEnvironments.mockResolvedValue({ success: true, data: { value: [] } });
});

describe("buildDigestTimeShards & loadDigests", () => {
  it("returns null for small analyses and splits large ranges into contiguous disjoint shards", () => {
    expect(buildDigestTimeShards("2026-01-01T00:00:00Z", "2026-01-31T00:00:00Z", DIGEST_PAGE)).toBeNull();
    expect(buildDigestTimeShards("2026-01-01T00:00:00Z", "2026-01-01T00:00:30Z", 50_000)).toBeNull();

    const shards = buildDigestTimeShards("2026-01-01T00:00:00Z", "2026-01-31T00:00:00Z", 97_000);
    expect(shards).toHaveLength(6);
    expect(shards![0].from).toBe("2026-01-01T00:00:00Z");
    expect(shards![5].to).toBe("2026-01-31T00:00:00Z");
    for (let i = 0; i < shards!.length; i++) {
      expect(shards![i].inclusiveEnd).toBe(i === shards!.length - 1);
      if (i > 0) expect(shards![i].from).toBe(shards![i - 1].to);
    }
  });

  it("queries shards in parallel and deduplicates rows across shards", async () => {
    const analysis: SavedAnalysis = {
      id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      botId: "bot-1",
      run: "run-1",
      from: "2026-01-01T00:00:00Z",
      to: "2026-01-11T00:00:00Z",
      conversations: 12_000,
      notAnalyzed: 0,
      conversationsInRange: 12_000,
      savedOn: "2026-01-12T00:00:00Z",
      status: "Succeeded",
      pending: null,
      modifiedOn: "2026-01-12T00:00:00Z",
      by: "Analyst",
      mine: true,
    };

    let callIndex = 0;
    listWithOrg.mockImplementation(async () => {
      const idx = ++callIndex;
      return {
        success: true,
        data: {
          value: [
            {
              cat_agentdebuggerdigestid: `row-${idx}`,
              modifiedon: "2026-01-12T00:00:00Z",
              cat_name: `conv-${idx}_bot`,
              cat_conversationstart: `2026-01-0${idx}T12:00:00Z`,
              cat_digest: JSON.stringify({ id: `c-${idx}`, userMsgs: 1, botMsgs: 1 }),
            },
          ],
        },
      };
    });

    const rows = await loadDigests({ url: "https://org.crm.dynamics.com" }, analysis, "run-1", "Agent A");
    // 12,000 / 5,000 = 3 shards queried concurrently.
    expect(listWithOrg).toHaveBeenCalledTimes(3);
    expect(rows.map((r) => r.id).sort()).toEqual(["row-1", "row-2", "row-3"]);
  });
});

describe("lookupBotComponentNamesById", () => {
  it("batches GUID lookups into ListRecordsWithOrganization instead of per-ID GetItem calls", async () => {
    const ids = [
      "11111111-1111-1111-1111-111111111111",
      "22222222-2222-2222-2222-222222222222",
      "33333333-3333-3333-3333-333333333333",
    ];
    executeAsync.mockResolvedValue({
      success: true,
      data: {
        value: [
          { botcomponentid: ids[0], name: "Policy Doc", data: "modelDisplayName: Travel Policy" },
          { botcomponentid: ids[1], name: "HR Guide" },
        ],
      },
    });

    const res = await lookupBotComponentNamesById({
      organizationUrl: "https://org.crm.dynamics.com/",
      botComponentIds: ids,
    });

    expect(res.success).toBe(true);
    expect(executeAsync).toHaveBeenCalledTimes(1);
    expect(executeAsync.mock.calls[0][0].connectorOperation.operationName).toBe("ListRecordsWithOrganization");
    expect(res.data?.[ids[0]]?.name).toBe("Policy Doc");
    expect(res.data?.[ids[0]]?.modelDisplayName).toBe("Travel Policy");
    expect(res.data?.[ids[1]]?.name).toBe("HR Guide");
  });
});

describe("fetchAgentConfig botcomponents N+1 avoidance", () => {
  it("skips individual GetItemWithOrganization calls when components already have data", async () => {
    getAgentDetails.mockResolvedValue({
      success: true,
      data: {
        cat_name: "Service Desk",
        cat_agentid: "bot-1",
        cat_environmenturl: "https://org.crm.dynamics.com",
      },
    });
    // First GetItemWithOrganization is for the bot settings record itself.
    getItemWithOrg.mockResolvedValue({ success: true, data: { language: 1033 } });
    // ListRecordsWithOrganization returns modern components with `data` set and `content` null, plus a file attachment.
    listWithOrg.mockResolvedValue({
      success: true,
      data: {
        value: [
          { botcomponentid: "c1", name: "Topic 1", componenttype: 9, content: null, data: "kind: AdaptiveDialog\nmodelDisplayName: Reset Password", statecode: 0 },
          { botcomponentid: "c2", name: "Policy.pdf", componenttype: 14, content: null, data: null, statecode: 0 },
          { botcomponentid: "c3", name: "Instructions", componenttype: 15, content: null, data: "instructions: Be helpful", statecode: 0 },
        ],
      },
    });

    const cfg = await fetchAgentConfig("details-1");

    expect(cfg.botName).toBe("Service Desk");
    expect(cfg.topics).toHaveLength(1);
    expect(cfg.knowledge).toHaveLength(1);
    expect(cfg.instructions).toBe("Be helpful");
    // Only 1 GetItemWithOrganization call (for the `bots` settings row), 0 redundant calls for `botcomponents`.
    expect(getItemWithOrg).toHaveBeenCalledTimes(1);
    expect(getItemWithOrg.mock.calls[0][3]).toBe("bots");
  });
});

describe("mergeLiveAgentOptions", () => {
  it("deduplicates directRequestedAgents and currentAgents by resolved env URL + botId while keeping selection ID stable", () => {
    const botId = "ABCDEF01-0000-0000-0000-000000000001";
    const orgUrl = "https://orgfa02d9d2.crm.dynamics.com";
    const merged = mergeLiveAgentOptions([
      [{
        id: `${orgUrl}|${botId.toLowerCase()}`,
        botId,
        name: "Service Desk",
        environmentUrl: orgUrl,
        environmentName: orgUrl,
        environmentId: undefined,
      }],
      [{
        id: `current|${botId.toLowerCase()}`,
        botId: botId.toLowerCase(),
        name: "Service Desk",
        environmentUrl: orgUrl,
        environmentName: "MCS-DEV",
        environmentId: "c0695be5-ccbd-e363-b344-d7a3d4bd1501",
      }],
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe(`${orgUrl}|${botId.toLowerCase()}`);
    expect(merged[0].environmentId).toBe("c0695be5-ccbd-e363-b344-d7a3d4bd1501");
    expect(merged[0].environmentName).toBe("MCS-DEV");
  });
});

describe("AgentAnalysisService catalog completeness and buffered tool naming", () => {
  it("does not seed the Conversation Debugger cache when FetchXML reports morerecords=true, and buffers onPage until toolNames resolve", async () => {
    getEnvironments.mockResolvedValue({
      success: true,
      data: {
        value: [
          {
            name: "env-1",
            properties: {
              displayName: "Home Env",
              linkedEnvironmentMetadata: { instanceUrl: "https://home.crm.dynamics.com/" },
            },
          },
          {
            name: "env-paged",
            properties: {
              displayName: "Large Env",
              linkedEnvironmentMetadata: { instanceUrl: "https://large.crm.dynamics.com/" },
            },
          },
        ],
      },
    });

    let resolveComponents!: (v: unknown) => void;
    listWithOrg.mockImplementation((org: string, entity: string) => {
      if (entity === "bots" && org === "https://large.crm.dynamics.com") {
        return Promise.resolve({
          success: true,
          data: {
            "@Microsoft.Dynamics.CRM.morerecords": true,
            value: [{ botid: "bot-paged-1", name: "Large Bot", schemaname: "cr_large", template: "" }],
          },
        });
      }
      if (entity === "bots" && org === "https://home.crm.dynamics.com") {
        return Promise.resolve({
          success: true,
          data: {
            "@Microsoft.Dynamics.CRM.morerecords": false,
            value: [{ botid: "bot-home-1", name: "Home Bot", schemaname: "cr_home", template: "" }],
          },
        });
      }
      if (entity === "conversationtranscripts") {
        return Promise.resolve({ success: true, data: { value: [] } });
      }
      if (entity === "botcomponents") {
        return new Promise((resolve) => { resolveComponents = resolve; });
      }
      if (entity === "cat_agentdebuggerdigests") {
        return Promise.resolve({
          success: true,
          data: {
            value: [{
              cat_agentdebuggerdigestid: "d-1",
              modifiedon: "2026-01-12T00:00:00Z",
              cat_name: "c-1_bot",
              cat_conversationstart: "2026-01-10T00:00:00Z",
              cat_digest: JSON.stringify({
                id: "c-1",
                userMsgs: 1,
                botMsgs: 1,
                path: [{ name: "cr_home.action.lookupTicket", status: "completed", ms: 100, kind: "action" }],
                turns: [{ text: "Check ticket", ms: 100, topic: "cr_home.action.lookupTicket" }],
                failures: [{ tool: "cr_home.action.lookupTicket", error: "HTTP 500" }],
              }),
            }],
          },
        });
      }
      return Promise.resolve({ success: true, data: { value: [] } });
    });

    const svc = new AgentAnalysisService();
    await svc.listAgents("env-paged");
    expect(getCachedLiveAgents("https://large.crm.dynamics.com")).toBeUndefined();

    await svc.listAgents("env-1");
    expect(getCachedLiveAgents("https://home.crm.dynamics.com")?.map((a) => a.botId)).toEqual(["bot-home-1"]);

    const emitted: string[] = [];
    const analysis: SavedAnalysis = {
      id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      botId: "bot-home-1",
      run: "run-1",
      from: "2026-01-01T00:00:00Z",
      to: "2026-01-11T00:00:00Z",
      conversations: 1,
      notAnalyzed: 0,
      conversationsInRange: 1,
      savedOn: "2026-01-12T00:00:00Z",
      status: "Succeeded",
      pending: null,
      modifiedOn: "2026-01-12T00:00:00Z",
      by: "Analyst",
      mine: true,
    };

    const loadPromise = svc.loadAnalyzed("env-1", "Home Bot", analysis, "run-1", undefined, (rows) => {
      emitted.push(rows[0].digest.path[0].name);
    });

    // Wait for digest page to arrive while botcomponents is still pending.
    await vi.waitFor(() => expect(resolveComponents).toBeTypeOf("function"));
    await Promise.resolve();
    expect(emitted).toEqual([]);

    resolveComponents({
      success: true,
      data: {
        value: [{
          name: "Lookup Ticket",
          schemaname: "cr_home.action.lookupTicket",
          componenttype: 9,
          data: "kind: TaskDialog\nmodelDisplayName: Lookup Ticket",
        }],
      },
    });

    const rows = await loadPromise;
    expect(emitted).toEqual(["Lookup Ticket"]);
    expect(rows[0].digest.path[0].name).toBe("Lookup Ticket");
    expect(rows[0].digest.failures[0].tool).toBe("Lookup Ticket");
  });
});
