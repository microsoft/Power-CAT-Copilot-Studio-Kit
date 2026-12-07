import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NewAgentConfigurationInput } from "../models/types";
import { checkQueryFailure, readAccessToken } from "../utils/appInsightsCheck";

const listRecords = vi.fn();
const createRecord = vi.fn();
const updateRecord = vi.fn();
const deleteRecord = vi.fn();
const performUnboundAction = vi.fn();
vi.mock("../services/dataverse/dataverseGateway", () => ({
  CURRENT_ORG: "current",
  DataverseError: class extends Error {
    details?: string;
    constructor(message: string, options: { details?: string } = {}) { super(message); this.details = options.details; }
  },
  normalizeOrgUrl: (url: string) => url.trim().replace(/\/+$/, ""),
  listRecords: (...args: unknown[]) => listRecords(...args),
  createRecord: (...args: unknown[]) => createRecord(...args),
  updateRecord: (...args: unknown[]) => updateRecord(...args),
  deleteRecord: (...args: unknown[]) => deleteRecord(...args),
  performUnboundAction: (...args: unknown[]) => performUnboundAction(...args),
}));

const { createAgentConfiguration, testAgentConfiguration, testAgentConfigurationInput, updateAgentConfiguration } = await import("../services/dataverse/agentConfigurations");
const { loadAppInsightsRunSteps } = await import("../services/dataverse/runAppInsights");
const { shortServiceText } = await import("../utils/serviceErrors");

const ONE_EVENT = JSON.stringify({ tables: [{ name: "PrimaryResult", columns: [{ name: "timestamp" }], rows: [["2026-11-27T07:30:29Z"]] }] });
const NO_EVENTS = JSON.stringify({ tables: [{ name: "PrimaryResult", columns: [{ name: "timestamp" }], rows: [] }] });
const BAD_CLIENT = "Error: Unauthorized - Unauthorized\nResponse:\n{\"error\":\"invalid_client\",\"error_description\":\"AADSTS7000215: Invalid client secret provided.\"}";
const NOT_FOUND = "Error: NotFound - Not Found\nResponse:\n{\"error\":{\"message\":\"The application could not be found\",\"code\":\"ApplicationNotFoundError\"}}";

const ID = "53af5a74-0000-4000-8000-000000000001";
const GUID = "11111111-2222-4333-8444-555555555555";
const input: NewAgentConfigurationInput = {
  name: "Hiring", agentName: "Hiring", agentId: GUID, dataverseUrl: "https://dev.crm.dynamics.com",
  applicationId: GUID, tenantId: GUID, clientId: GUID, secretLocation: "dataverse", secret: "typed", environmentVariable: "",
};
const savedRow = {
  cat_name: "Hiring", cat_agentname: "Hiring", cat_copilotid: GUID, cat_dataverseurl: "https://dev.crm.dynamics.com",
  cat_azureappinsightsapplicationid: GUID, cat_azureappinsightstenantid: GUID, cat_azureappinsightsclientid: GUID, cat_azureappinsightssecretlocationcode: 1,
};
const actions = () => performUnboundAction.mock.calls.map((c) => c[1]);
/** What the configuration queries return: the configuration by id, the agent's configurations by bot ID, and those with a name. */
const rows: { details: unknown[]; agent: unknown[]; name: unknown[] } = { details: [], agent: [], name: [] };
const answerQueries = () => listRecords.mockImplementation(async (_org: string, _set: string, options: { filter?: string } = {}) =>
  options.filter?.startsWith("cat_copilotconfigurationid eq") ? rows.details
    : options.filter?.includes("cat_copilotid eq") ? rows.agent
      : options.filter?.startsWith("cat_name eq") ? rows.name : []);

describe("Application Insights check responses", () => {
  it("reads the token as text or JSON, and reports a token error as wrong credentials", () => {
    expect(readAccessToken("eyJ.abc", "save again")).toEqual({ token: "eyJ.abc" });
    expect(readAccessToken('{"access_token":"xyz"}', "save again")).toEqual({ token: "xyz" });
    const bad = readAccessToken(BAD_CLIENT, "save again");
    expect("failure" in bad && bad.failure.message).toMatch(/^No access token was issued with the Application Insights tenant ID, client ID and secret\..*then save again\.$/);
  });

  it("is valid only when the query returns an event", () => {
    expect(checkQueryFailure(ONE_EVENT, "save again")).toBeNull();
    expect(checkQueryFailure(NO_EVENTS, "save again")?.message).toMatch(/^Application Insights returned no events for this Application ID/);
    expect(checkQueryFailure(NOT_FOUND, "start the run again")?.message).toMatch(/^No Application Insights resource has this Application ID\..*then start the run again\./);
  });

  it("Run details: an 'Error:' answer from the custom API is explained, with Microsoft's text as technical details", async () => {
    listRecords.mockResolvedValue([]);
    performUnboundAction.mockResolvedValueOnce({ cat_AppInsightsResponse: BAD_CLIENT });
    await expect(loadAppInsightsRunSteps(
      { environmentUrl: "https://dev.crm.dynamics.com", agentId: `${GUID}@env`, conversationId: "conv-12345678", agentMs: 1000 },
      { configId: ID, startedOn: "2026-11-27T07:30:00Z" },
    )).rejects.toMatchObject({ message: expect.stringMatching(/^No access token was issued .*then open this run again\./), details: BAD_CLIENT });
  });
});

describe("Test connection in the agent configuration panel (nothing is saved)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(rows, { details: [savedRow], agent: [], name: [] });
    answerQueries();
  });

  it("New or a typed secret: generates a token with the typed details and reads the top event", async () => {
    performUnboundAction.mockResolvedValueOnce({ cat_AppInsightsResponse: "token" }).mockResolvedValueOnce({ cat_AppInsightsResponse: ONE_EVENT });
    await testAgentConfigurationInput(input);
    expect(actions()).toEqual(["cat_GenerateAppInsightsAccessToken", "cat_ExecuteAppInsightsQuery"]);
    expect(performUnboundAction.mock.calls[1][2]).toMatchObject({ cat_AppInsightsAccessToken: "token", cat_AppInsightsApplicationId: GUID, cat_AppInsightsQuery: "customEvents | take 1" });
    expect(createRecord).not.toHaveBeenCalled();
    expect(updateRecord).not.toHaveBeenCalled();
  });

  it("fails with a plain message when the details return no event or no token", async () => {
    performUnboundAction.mockResolvedValueOnce({ cat_AppInsightsResponse: "token" }).mockResolvedValueOnce({ cat_AppInsightsResponse: NO_EVENTS });
    await expect(testAgentConfigurationInput(input)).rejects.toMatchObject({ name: "AppInsightsCheckError" });
    performUnboundAction.mockResolvedValueOnce({ cat_AppInsightsResponse: BAD_CLIENT });
    await expect(testAgentConfigurationInput(input)).rejects.toMatchObject({ title: "Sign-in failed", serviceReason: "Invalid client secret provided.", message: expect.stringMatching(/then test the connection again\.$/) });
  });

  it("Update with the saved secret and the same details: tests the saved configuration on the server", async () => {
    performUnboundAction.mockResolvedValueOnce({ cat_AppInsightsResponse: ONE_EVENT });
    await testAgentConfigurationInput({ ...input, name: "Renamed", secret: "" }, ID);
    expect(performUnboundAction).toHaveBeenCalledWith("current", "cat_ExecuteAppInsightsQueryWithConfig", { cat_CopilotConfigurationId: ID, cat_AppInsightsQuery: "customEvents | take 1" });
  });

  it("Update with the saved secret and changed details: asks for the secret instead of testing", async () => {
    await expect(testAgentConfigurationInput({ ...input, applicationId: "99999999-2222-4333-8444-555555555555", secret: "" }, ID))
      .rejects.toThrow(/Enter the App Insights secret, then test the connection\./);
    expect(performUnboundAction).not.toHaveBeenCalled();
  });

  it("Save writes the configuration without testing again (Save is enabled only after Test connection)", async () => {
    createRecord.mockResolvedValue(undefined);
    updateRecord.mockResolvedValue(undefined);
    const id = await createAgentConfiguration(input);
    await updateAgentConfiguration(ID, { ...input, secret: "" });
    // The new configuration's id is set by the app, so its passed Test connection can be kept for it.
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(createRecord).toHaveBeenCalledWith("current", "cat_copilotconfigurations", expect.objectContaining({ cat_copilotconfigurationid: id, cat_name: "Hiring" }));
    expect(createRecord).toHaveBeenCalledTimes(1);
    expect(updateRecord).toHaveBeenCalledTimes(1);
    expect(performUnboundAction).not.toHaveBeenCalled();
  });

  it("New: points to the agent's existing configuration (by bot ID, in its environment) instead of testing or saving", async () => {
    const own = { cat_copilotconfigurationid: ID, cat_name: "Contoso Flights", cat_copilotid: GUID.toUpperCase(), cat_dataverseurl: "https://DEV.crm.dynamics.com/", cat_configurationtypescodes: "5" };
    rows.agent = [own];
    await expect(testAgentConfigurationInput(input)).rejects.toMatchObject({
      conflict: "agent", heading: "Agent configuration already exists",
      message: "This agent already has the agent configuration \"Contoso Flights\". Close this panel and select Update agent configuration to add its Application Insights details.",
    });
    await expect(createAgentConfiguration(input)).rejects.toMatchObject({ conflict: "agent" });
    expect(performUnboundAction).not.toHaveBeenCalled();
    expect(createRecord).not.toHaveBeenCalled();
    // The same bot's configuration for another environment, or of another type, isn't this agent's.
    rows.agent = [{ ...own, cat_dataverseurl: "https://sb.crm.dynamics.com" }, { ...own, cat_dataverseurl: "", cat_configurationtypescodes: "1" }];
    performUnboundAction.mockResolvedValueOnce({ cat_AppInsightsResponse: "token" }).mockResolvedValueOnce({ cat_AppInsightsResponse: ONE_EVENT });
    await testAgentConfigurationInput(input);
  });

  it("reports a name another configuration has (the Kit allows each name once), also when Save hits the Kit's key", async () => {
    rows.name = [{ cat_copilotconfigurationid: "other" }];
    await expect(testAgentConfigurationInput(input)).rejects.toMatchObject({
      conflict: "name", message: "An agent configuration named \"Hiring\" already exists. Enter another name, then test the connection again.",
    });
    expect(performUnboundAction).not.toHaveBeenCalled();
    rows.name = [];
    createRecord.mockRejectedValueOnce(Object.assign(new Error("The agent configuration couldn't be saved. A record with the same details already exists."), {
      details: "{\"error\":{\"code\":\"0x80060892\",\"message\":\"Entity Key Name violated. A record with the same value for Name already exists. A duplicate record cannot be created.\"}}",
    }));
    await expect(createAgentConfiguration(input)).rejects.toMatchObject({
      conflict: "name", message: "An agent configuration named \"Hiring\" already exists. Enter another name, then save again.",
    });
    // Update: the configuration's own name isn't taken.
    updateRecord.mockResolvedValue(undefined);
    await updateAgentConfiguration(ID, { ...input, secret: "" });
    expect(listRecords.mock.calls.some(([, , o]) => o?.filter === `cat_name eq 'Hiring' and cat_copilotconfigurationid ne ${ID}`)).toBe(true);
  });
});

describe("Test connection on the setup page (the agent's saved configuration)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(rows, { details: [savedRow], agent: [], name: [] });
    answerQueries();
  });

  it("says which Application Insights details the configuration is missing, without querying Application Insights", async () => {
    rows.details = [{ ...savedRow, cat_name: "Contoso Flights", cat_azureappinsightsapplicationid: null, cat_azureappinsightstenantid: null, cat_azureappinsightsclientid: null, cat_azureappinsightssecretlocationcode: null }];
    await expect(testAgentConfiguration(ID)).rejects.toMatchObject({
      name: "AppInsightsCheckError", title: "Application Insights details missing",
      message: "The agent configuration \"Contoso Flights\" has no App Insights Application ID, Tenant ID and Client ID. Select Update agent configuration, enter them, then test the connection again.",
    });
    expect(performUnboundAction).not.toHaveBeenCalled();
  });

  it("reads the top event with the saved configuration when it has them", async () => {
    performUnboundAction.mockResolvedValueOnce({ cat_AppInsightsResponse: ONE_EVENT });
    await testAgentConfiguration(ID);
    expect(performUnboundAction).toHaveBeenCalledWith("current", "cat_ExecuteAppInsightsQueryWithConfig", { cat_CopilotConfigurationId: ID, cat_AppInsightsQuery: "customEvents | take 1" });
  });
});

describe("Technical details of a custom API (plug-in) error", () => {
  // As the connector returns it: a JSON error body with the plug-in's exception, quoted response and stack trace.
  const pluginError = JSON.stringify({ error: { code: "0x80040265", message: "An error occurred in cat_ExecuteAppInsightsQueryWithConfig: System.AggregateException: "
    + "One or more errors occurred. ---> Microsoft.Xrm.Sdk.InvalidPluginExecutionException: Token generation failed: Error: BadRequest - Bad Request\r\nResponse:\r\n"
    + "{\"error\":\"invalid_request\",\"error_description\":\"AADSTS90002: Tenant '00000000-0000-0000-0000-000000000bad' not found. Check to make sure you have the correct tenant ID. Trace ID: 00000000\",\"error_codes\":[90002]}\r\n"
    + "   at POWERCAT.Plugins.ApplicationInsightsApi.InvokeApplicationInsightsApi.<ExecuteAppInsightsQueryWithConfigAsync>d__3.MoveNext()\r\n"
    + "   --- End of inner exception stack trace ---\r\n   at System.Threading.Tasks.Task`1.GetResultCore(Boolean waitCompletionNotification)" } });
  const firstPart = "Token generation failed: Error: BadRequest - Bad Request. AADSTS90002: Tenant '00000000-0000-0000-0000-000000000bad' not found.";

  it("keeps only what failed and why: no exception type names, stack trace or inner exceptions", () => {
    expect(shortServiceText(pluginError)).toBe(firstPart);
    // The same text decoded for reading (as Application Insights failures keep it): not JSON any more.
    expect(shortServiceText(pluginError.replace(/\\r\\n/g, "\n").replace(/\\"/g, "\""))).toBe(firstPart);
    expect(shortServiceText(BAD_CLIENT)).toBe("Error: Unauthorized - Unauthorized. AADSTS7000215: Invalid client secret provided.");
    expect(shortServiceText("{\"error\":{\"code\":\"0x80040217\",\"message\":\"cat_copilotconfiguration With Id = 1 Does Not Exist\"}}"))
      .toBe("cat_copilotconfiguration With Id = 1 Does Not Exist");
  });

  it("leaves other text as it is", () => {
    const plain = "Principal user (Id=1) is missing prvReadbot privilege (Id=2) on OTC=10209 for entity 'bot'.";
    expect(shortServiceText(` ${plain} `)).toBe(plain);
  });
});