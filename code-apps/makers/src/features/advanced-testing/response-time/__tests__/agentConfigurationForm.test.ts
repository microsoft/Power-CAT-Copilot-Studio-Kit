import { describe, expect, it } from "vitest";
import { agentConfigurationDefaults, toAgentConfigurationRow, toAgentConfigurationUpdate, validateAgentConfiguration } from "../utils/agentConfigurationForm";

const BOT = "00000000-0000-4000-8000-0000000000b1";
const TENANT = "11111111-2222-3333-4444-555555555555";
const agent = { botId: BOT, name: "Adaptive Card Gallery", schemaName: "cr_gallery", environmentId: "env-1", environmentUrl: "https://contoso.crm.dynamics.com/" };

describe("new agent configuration", () => {
  it("starts with the agent's own name (no ' - Response Analyzer'), id and environment", () => {
    expect(agentConfigurationDefaults(agent)).toMatchObject({
      name: "Adaptive Card Gallery", agentName: "Adaptive Card Gallery", agentId: BOT, dataverseUrl: "https://contoso.crm.dynamics.com",
      environmentId: "env-1", agentSchemaName: "cr_gallery", secretLocation: "dataverse",
    });
  });

  it("asks for the Application Insights details as GUIDs and the secret of the chosen location", () => {
    const start = agentConfigurationDefaults(agent);
    expect(Object.keys(validateAgentConfiguration(start)).sort()).toEqual(["applicationId", "clientId", "secret", "tenantId"]);
    const filled = { ...start, applicationId: TENANT, tenantId: "333", clientId: TENANT, secret: "s" };
    expect(validateAgentConfiguration(filled)).toEqual({ tenantId: expect.stringContaining("GUID") });
    expect(validateAgentConfiguration({ ...filled, tenantId: TENANT, secretLocation: "keyVault" })).toEqual({ environmentVariable: "Enter the environment variable." });
  });

  it("writes a Response Analyzer configuration with only the chosen secret location's value", () => {
    const input = { ...agentConfigurationDefaults(agent), applicationId: TENANT, tenantId: TENANT, clientId: TENANT, secret: "p@ss", environmentVariable: "cat_Unused" };
    expect(toAgentConfigurationRow(input)).toEqual({
      cat_name: "Adaptive Card Gallery", cat_configurationtypescodes: "5", cat_agentname: "Adaptive Card Gallery", cat_copilotid: BOT,
      cat_dataverseurl: "https://contoso.crm.dynamics.com", cat_azureappinsightsapplicationid: TENANT, cat_azureappinsightstenantid: TENANT,
      cat_azureappinsightsclientid: TENANT, cat_azureappinsightssecretlocationcode: 1, cat_azureappinsightssecret: "p@ss",
      cat_environmentid: "env-1", cat_agentidentifier: "cr_gallery",
    });
    const keyVault = toAgentConfigurationRow({ ...input, secretLocation: "keyVault" });
    expect(keyVault).toMatchObject({ cat_azureappinsightssecretlocationcode: 2, cat_azureappinsightsenvironmentvariable: "cat_Unused" });
    expect(keyVault).not.toHaveProperty("cat_azureappinsightssecret");
  });
});

describe("update agent configuration", () => {
  const input = { ...agentConfigurationDefaults(agent), applicationId: TENANT, tenantId: TENANT, clientId: TENANT, secret: "" };

  it("keeps the saved secret when it's left empty, and keeps the configuration's types", () => {
    expect(validateAgentConfiguration(input, { hasSecret: true })).toEqual({});
    expect(validateAgentConfiguration(input, { hasSecret: false })).toEqual({ secret: "Enter the secret." });
    const row = toAgentConfigurationUpdate(input);
    expect(row).not.toHaveProperty("cat_azureappinsightssecret");
    expect(row).not.toHaveProperty("cat_configurationtypescodes");
    expect(row).toMatchObject({ cat_name: "Adaptive Card Gallery", cat_azureappinsightstenantid: TENANT, cat_azureappinsightsenvironmentvariable: null });
    expect(toAgentConfigurationUpdate({ ...input, secret: "new" })).toMatchObject({ cat_azureappinsightssecret: "new" });
  });

  it("clears the Dataverse secret when it moves to Key Vault", () => {
    expect(toAgentConfigurationUpdate({ ...input, secretLocation: "keyVault", environmentVariable: "cat_AppInsightsSecret" }))
      .toMatchObject({ cat_azureappinsightssecretlocationcode: 2, cat_azureappinsightsenvironmentvariable: "cat_AppInsightsSecret", cat_azureappinsightssecret: null });
  });
});
