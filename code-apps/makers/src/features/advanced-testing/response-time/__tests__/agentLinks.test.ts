import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAgentDebuggerUrl, parseAdminAppUri } from "../utils/agentDebuggerLink";

vi.mock("../services/dataverse/dataverseGateway", () => ({
  CURRENT_ORG: "current",
  normalizeOrgUrl: (url: string) => url.trim().replace(/\/+$/, ""),
  listRecords: vi.fn(),
  DataverseError: class DataverseError extends Error {},
}));
vi.mock("../../../../generated/services/PowerAppsforMakersService", () => ({ PowerAppsforMakersService: { Get_Environments: vi.fn() } }));

const { listRecords } = await import("../services/dataverse/dataverseGateway");
const { loadAgentLiveDetails } = await import("../services/dataverse/agentLinks");
const { isAppInsightsConfiguration, loadAgentConfigurationDetails, loadAgentConfigurations } = await import("../services/dataverse/agentConfigurations");
const { loadEnvironmentAgents } = await import("../services/dataverse/agentBots");
const { toAgentEnvironments } = await import("../services/dataverse/agentEnvironments");
const listMock = vi.mocked(listRecords);

const BOT = "8d2b3c4e-0000-4000-8000-000000000001";
const BOT2 = "8d2b3c4e-0000-4000-8000-000000000002";

describe("buildAgentDebuggerUrl", () => {
  const app = {
    playUrl: "https://apps.powerapps.com/play/e/00000000-0000-0000-0000-00000000e001/app/00000000-0000-0000-0000-00000000a001",
    tenantId: "tenant-1",
  };

  it("opens the current environment's Admin app on the agent, environment and conversation", () => {
    const url = new URL(buildAgentDebuggerUrl({ conversationId: "conv-1", environmentUrl: "https://contoso.crm.dynamics.com/", botId: BOT },
      { ...app, mdaOrgUrl: "https://contoso-kit.crm.dynamics.com", mdaAppId: "mda-1" }) as string);
    expect(`${url.origin}${url.pathname}`).toBe(app.playUrl);
    expect(url.searchParams.get("tenantId")).toBe("tenant-1");
    expect(url.searchParams.get("mda_org_url")).toBe("https://contoso-kit.crm.dynamics.com");
    expect(url.searchParams.get("mda_app_id")).toBe("mda-1");
    expect(url.searchParams.get("hideNavBar")).toBe("true");
    const deeplink = url.searchParams.get("deeplink") as string;
    expect(deeplink.startsWith("/agent-debugger?")).toBe(true);
    const route = new URLSearchParams(deeplink.split("?")[1]);
    expect(route.get("conversationId")).toBe("conv-1");
    expect(route.get("environmentUrl")).toBe("https://contoso.crm.dynamics.com");
    expect(route.get("agentId")).toBe(BOT);
  });

  it("leaves out the model-driven context when this app wasn't opened from it", () => {
    const url = new URL(buildAgentDebuggerUrl({ conversationId: "c", environmentUrl: "https://contoso.crm.dynamics.com", botId: BOT }, app) as string);
    expect(url.searchParams.has("mda_org_url")).toBe(false);
    expect(url.searchParams.has("mda_app_id")).toBe(false);
  });

  it("returns null without the Admin app, a conversation, environment or agent", () => {
    const target = { conversationId: "c", environmentUrl: "https://contoso.crm.dynamics.com", botId: BOT };
    expect(buildAgentDebuggerUrl(target, null)).toBeNull();
    expect(buildAgentDebuggerUrl({ ...target, conversationId: "" }, app)).toBeNull();
    expect(buildAgentDebuggerUrl({ ...target, environmentUrl: undefined }, app)).toBeNull();
    expect(buildAgentDebuggerUrl({ ...target, botId: " " }, app)).toBeNull();
  });
});

describe("parseAdminAppUri", () => {
  it("reads the play URL and tenant from canvasapps.appopenuri", () => {
    expect(parseAdminAppUri(`${"https://apps.powerapps.com/play/e/00000000-0000-0000-0000-00000000e001/app/00000000-0000-0000-0000-00000000a001"}?tenantId=t1&hint=x`))
      .toEqual({ playUrl: "https://apps.powerapps.com/play/e/00000000-0000-0000-0000-00000000e001/app/00000000-0000-0000-0000-00000000a001", tenantId: "t1" });
    expect(parseAdminAppUri("https://contoso.crm.dynamics.com/main.aspx")).toBeNull();
    expect(parseAdminAppUri("not a url")).toBeNull();
    expect(parseAdminAppUri(null)).toBeNull();
  });
});

describe("loadAgentLiveDetails", () => {
  afterEach(() => listMock.mockReset());

  it("reads bots icon and current name once per environment, keyed by agent key", async () => {
    listMock.mockImplementation(async (org: string) => (org === "https://a.crm.dynamics.com"
      ? [{ botid: BOT.toUpperCase(), iconbase64: "iVBORw0KGgo", name: "Deployment Admin Assistant" }, { botid: BOT2, iconbase64: "", name: " " }]
      : [{ botid: BOT, iconbase64: "data:image/png;base64,QUJD", name: "HR Bot" }]) as never);
    const { icons, names } = await loadAgentLiveDetails([
      { agentId: `${BOT}@env-a`, environmentUrl: "https://a.crm.dynamics.com/" },
      { agentId: `${BOT2}@env-a`, environmentUrl: "https://a.crm.dynamics.com" },
      { agentId: `${BOT}@env-b`, environmentUrl: "https://b.crm.dynamics.com" },
      { agentId: "not-a-guid@env-c", environmentUrl: "https://c.crm.dynamics.com" },
    ]);
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(listMock.mock.calls[0][2]).toMatchObject({ select: ["botid", "iconbase64", "name"], filter: `botid eq ${BOT} or botid eq ${BOT2}` });
    expect(icons).toEqual({ [`${BOT}@env-a`]: "data:image/png;base64,iVBORw0KGgo", [`${BOT}@env-b`]: "data:image/png;base64,QUJD" });
    // A renamed agent's current name; a blank name keeps the stored name (no entry).
    expect(names).toEqual({ [`${BOT}@env-a`]: "Deployment Admin Assistant", [`${BOT}@env-b`]: "HR Bot" });
  });

  it("leaves agents of an unreadable environment on the default icon and stored name", async () => {
    listMock.mockRejectedValue(new Error("403"));
    await expect(loadAgentLiveDetails([{ agentId: `${BOT}@env-a`, environmentUrl: "https://a.crm.dynamics.com" }])).resolves.toEqual({ icons: {}, names: {} });
  });
});

describe("agents from the environments' bots tables (not the agent inventory)", () => {
  afterEach(() => listMock.mockReset());

  it("lists environments with Dataverse that finished provisioning, with their id, name and URL", () => {
    const env = (name: string, displayName: string, instanceUrl?: string, provisioningState = "Succeeded") =>
      ({ name, properties: { displayName, provisioningState, linkedEnvironmentMetadata: instanceUrl ? { instanceUrl } : undefined } });
    expect(toAgentEnvironments({ value: [
      env("00000000-0000-0000-0000-00000000e002", "Contoso Dev", "https://contoso-dev.crm.dynamics.com/"),
      env("Default-00000000-0000-0000-0000-0000000000d1", "Personal Productivity (default)", "https://contoso-default.crm.dynamics.com/"),
      env("no-dataverse", "No Dataverse"),
      env("still-creating", "Creating", "https://new.crm.dynamics.com/", "Provisioning"),
    ] })).toEqual([
      { id: "00000000-0000-0000-0000-00000000e002", name: "Contoso Dev", url: "https://contoso-dev.crm.dynamics.com" },
      { id: "Default-00000000-0000-0000-0000-0000000000d1", name: "Personal Productivity (default)", url: "https://contoso-default.crm.dynamics.com" },
    ]);
    expect(toAgentEnvironments(undefined)).toEqual([]);
  });

  it("reads an environment's active agents live from its bots table, so a rename shows at once", async () => {
    listMock.mockImplementation(async (_org: string, entitySet: string, options?: { filter?: string }) => (entitySet === "bots" && options?.filter === "statecode eq 0"
      ? [{ botid: BOT, name: "Documentation Assistant V1", schemaname: "cr_docs", publishedon: "2026-11-24T05:00:00Z", template: "conversationalai-1.0.0" },
        { botid: BOT2, name: "Draft", schemaname: "cr_draft", publishedon: null, template: "default-2.1.0" }]
      : []) as never);
    const { agents } = await loadEnvironmentAgents({ id: "00000000-0000-0000-0000-00000000e002", name: "Contoso Dev", url: "https://contoso-dev.crm.dynamics.com" });
    const botsCall = listMock.mock.calls.find((c) => c[1] === "bots" && c[2]?.filter === "statecode eq 0");
    expect(botsCall?.[0]).toBe("https://contoso-dev.crm.dynamics.com");
    expect(botsCall?.[2]).toMatchObject({ filter: "statecode eq 0", select: ["botid", "name", "schemaname", "publishedon", "template"] });
    expect(listMock.mock.calls.some((c) => c[1] === "cat_agentdetailses")).toBe(false);
    // Runnable first; the current name and published state come from bots.
    expect(agents.map((a) => [a.name, a.published, a.customerConversation, a.notRunnableReason])).toEqual([
      ["Documentation Assistant V1", true, true, undefined],
      ["Draft", false, false, "Not published"],
    ]);
  });

  it("hides Copilot in Power Apps agents (app Copilot component collection): they don't reply in the conversation", async () => {
    listMock.mockImplementation(async (_org: string, entitySet: string, options?: { filter?: string }) => {
      if (entitySet !== "bots") return [] as never;
      if (options?.filter?.includes("bot_componentcollection_appcopilot")) return [{ botid: BOT2.toUpperCase() }] as never;
      return [{ botid: BOT, name: "HR Agent", schemaname: "cr_hr", publishedon: "2026-11-24T05:00:00Z", template: "default-2.1.0" },
        { botid: BOT2, name: "Copilot in Power Apps - Contoso", schemaname: "crf88_bot878100", publishedon: "2025-11-11T05:15:14Z", template: "empty-1.0.0" }] as never;
    });
    const { agents } = await loadEnvironmentAgents({ id: "env", name: "Contoso Dev", url: "https://contoso-dev.crm.dynamics.com" });
    expect(agents.map((a) => a.name)).toEqual(["HR Agent"]);

    // If the app Copilot agents can't be read, every agent is listed as usual.
    listMock.mockImplementation(async (_org: string, entitySet: string, options?: { filter?: string }) => {
      if (options?.filter?.includes("bot_componentcollection_appcopilot")) throw new Error("400");
      return (entitySet === "bots" ? [{ botid: BOT2, name: "Copilot in Power Apps - Contoso", schemaname: "x", publishedon: "2025-11-11T05:15:14Z", template: "empty-1.0.0" }] : []) as never;
    });
    expect((await loadEnvironmentAgents({ id: "env", name: "Contoso Dev", url: "https://contoso-dev.crm.dynamics.com" })).agents.map((a) => a.name)).toEqual(["Copilot in Power Apps - Contoso"]);
  });

  it("names the environment when its agents can't be read, in plain language with the service's text as details", async () => {
    listMock.mockImplementation(async (_org: string, entitySet: string) => {
      if (entitySet === "bots") throw new Error("Principal user is missing prvReadbot privilege");
      return [] as never;
    });
    await expect(loadEnvironmentAgents({ id: "e", name: "Contoso Dev", url: "https://contoso-dev.crm.dynamics.com" })).rejects.toMatchObject({
      message: "The agents in Contoso Dev couldn't be loaded. You may not have permission for this in this environment. Ask your administrator to give you access, then try again.",
      details: "Principal user is missing prvReadbot privilege",
      retryable: false,
    });
  });
});

describe("Agent Insights configurations", () => {
  afterEach(() => listMock.mockReset());

  it("recognises the Agent Insights type in any multi-select format", () => {
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: "4" })).toBe(true);
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: "1,4" })).toBe(true);
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: [1, 4] })).toBe(true);
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: 4 })).toBe(true);
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: "1" })).toBe(false);
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: "1,2,3" })).toBe(false);
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: null })).toBe(false);
    // Response Analyzer (5): the type made for this feature, alone or with others.
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: "5" })).toBe(true);
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: "1,5" })).toBe(true);
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: "[5]" })).toBe(true);
    // Other types, such as 6, aren't Application Insights configurations.
    expect(isAppInsightsConfiguration({ cat_configurationtypescodes: "6" })).toBe(false);
  });

  it("reads only this Kit's active configurations and keeps only the Application Insights types, with or without an application id", async () => {
    const row = (id: string, types: string, appId: string | null = "app") => ({ cat_copilotconfigurationid: id, cat_name: id, cat_copilotid: BOT, cat_azureappinsightsapplicationid: appId, cat_configurationtypescodes: types });
    listMock.mockResolvedValue([row("kit-test-automation", "1"), row("kit-agent-insights", "1,4"), row("kit-response-analyzer", "5"), row("details-cleared", "5", null)] as never);
    const configs = await loadAgentConfigurations();
    expect(listMock.mock.calls.map((c) => c[0])).toEqual(["current"]);
    expect(listMock.mock.calls[0][2]).toMatchObject({ filter: "statecode eq 0", select: expect.arrayContaining(["cat_configurationtypescodes"]) });
    // One without an application id is kept: the agent is offered to complete it instead of adding a second one.
    expect(configs.map((c) => c.cat_copilotconfigurationid)).toEqual(["kit-agent-insights", "kit-response-analyzer", "details-cleared"]);
  });

  it("keeps a saved secret only for a configuration with its Application Insights details", async () => {
    const id = "00000000-0000-4000-8000-0000000000c1";
    const details = async (row: Record<string, unknown>) => {
      listMock.mockResolvedValueOnce([{ cat_copilotconfigurationid: id, cat_name: "Contoso Flights", cat_copilotid: BOT, ...row }] as never);
      return loadAgentConfigurationDetails(id);
    };
    expect((await details({ cat_azureappinsightsapplicationid: "00000000-0000-4000-8000-0000000000a1", cat_azureappinsightssecretlocationcode: 1 })).hasSecret).toBe(true);
    expect(await details({ cat_azureappinsightsapplicationid: null, cat_azureappinsightssecretlocationcode: null }))
      .toMatchObject({ hasSecret: false, secretLocation: "dataverse", applicationId: "" });
  });
});