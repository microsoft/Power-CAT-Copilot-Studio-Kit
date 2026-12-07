import type { AgentConfigurationDetails, NewAgentConfigurationInput, ResponseTimeAgent } from "../models/types";
import { RESPONSE_ANALYZER_TYPE, SECRET_LOCATION_DATAVERSE, SECRET_LOCATION_KEY_VAULT } from "../services/dataverse/schema";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORG_URL = /^https:\/\/[^/\s]+$/i;

/** The panel's starting values: the agent's name (as the configuration name too), id and environment. */
export function agentConfigurationDefaults(agent: Pick<ResponseTimeAgent, "botId" | "name" | "schemaName" | "environmentId" | "environmentUrl">): NewAgentConfigurationInput {
  return {
    name: agent.name.slice(0, 100),
    agentName: agent.name,
    agentId: agent.botId,
    dataverseUrl: (agent.environmentUrl ?? "").trim().replace(/\/+$/, ""),
    environmentId: agent.environmentId || undefined,
    agentSchemaName: agent.schemaName || undefined,
    applicationId: "",
    tenantId: "",
    clientId: "",
    secretLocation: "dataverse",
    secret: "",
    environmentVariable: "",
  };
}

export type AgentConfigurationField = "name" | "agentName" | "agentId" | "dataverseUrl" | "applicationId" | "tenantId" | "clientId" | "secret" | "environmentVariable";

/**
 * Test connection uses the typed secret. Otherwise it uses the saved configuration's secret on the server, so a passed
 * test also means the saved configuration works.
 */
export function usesTypedSecret(input: NewAgentConfigurationInput): input is NewAgentConfigurationInput & { secret: string } {
  return input.secretLocation === "dataverse" && Boolean(input.secret);
}

/**
 * Update agent configuration's starting values: the saved configuration, with the agent's name, id and environment where
 * it has none (a configuration being completed can have lost them).
 */
export function withAgentDefaults(details: AgentConfigurationDetails, agent: Parameters<typeof agentConfigurationDefaults>[0]): AgentConfigurationDetails {
  const defaults = agentConfigurationDefaults(agent);
  const or = (value: string | undefined, fallback: string | undefined) => (value?.trim() ? value : fallback);
  return {
    ...details,
    name: or(details.name, defaults.name) ?? "",
    agentName: or(details.agentName, defaults.agentName) ?? "",
    agentId: or(details.agentId, defaults.agentId) ?? "",
    dataverseUrl: or(details.dataverseUrl, defaults.dataverseUrl) ?? "",
    environmentId: or(details.environmentId, defaults.environmentId),
    agentSchemaName: or(details.agentSchemaName, defaults.agentSchemaName),
  };
}

/**
 * Why each field can't be saved (the Agent Configuration form's required columns for Response Analyzer, and their format).
 * `existing`: an update, where an empty secret keeps the saved one.
 */
export function validateAgentConfiguration(input: NewAgentConfigurationInput, existing?: Pick<AgentConfigurationDetails, "hasSecret">): Partial<Record<AgentConfigurationField, string>> {
  const errors: Partial<Record<AgentConfigurationField, string>> = {};
  const required = (field: AgentConfigurationField, label: string) => {
    if (!String(input[field] ?? "").trim()) errors[field] = `Enter the ${label}.`;
  };
  const guid = (field: AgentConfigurationField, label: string) => {
    required(field, label);
    if (!errors[field] && !GUID.test(String(input[field]).trim())) errors[field] = `The ${label} is a GUID, for example 00000000-0000-0000-0000-000000000000.`;
  };
  required("name", "name");
  required("agentName", "agent name");
  guid("agentId", "agent ID");
  required("dataverseUrl", "Dataverse URL");
  if (!errors.dataverseUrl && !ORG_URL.test(input.dataverseUrl.trim().replace(/\/+$/, ""))) errors.dataverseUrl = "Enter the environment URL, for example https://contoso.crm.dynamics.com.";
  guid("applicationId", "Application Insights application ID");
  guid("tenantId", "tenant ID");
  guid("clientId", "client ID");
  if (input.secretLocation === "keyVault") required("environmentVariable", "environment variable");
  else if (!existing?.hasSecret) required("secret", "secret");
  return errors;
}

/** cat_copilotconfiguration row for a new Response Analyzer configuration; only the secret of the chosen location is written. */
export function toAgentConfigurationRow(input: NewAgentConfigurationInput): Record<string, unknown> {
  const keyVault = input.secretLocation === "keyVault";
  const row: Record<string, unknown> = {
    cat_name: input.name.trim().slice(0, 100),
    // Choices column: the option values, comma separated.
    cat_configurationtypescodes: String(RESPONSE_ANALYZER_TYPE),
    cat_agentname: input.agentName.trim(),
    cat_copilotid: input.agentId.trim().toLowerCase(),
    cat_dataverseurl: input.dataverseUrl.trim().replace(/\/+$/, ""),
    cat_azureappinsightsapplicationid: input.applicationId.trim(),
    cat_azureappinsightstenantid: input.tenantId.trim(),
    cat_azureappinsightsclientid: input.clientId.trim(),
    cat_azureappinsightssecretlocationcode: keyVault ? SECRET_LOCATION_KEY_VAULT : SECRET_LOCATION_DATAVERSE,
  };
  if (keyVault) row.cat_azureappinsightsenvironmentvariable = (input.environmentVariable ?? "").trim();
  else row.cat_azureappinsightssecret = input.secret ?? "";
  if (input.environmentId) row.cat_environmentid = input.environmentId;
  if (input.agentSchemaName) row.cat_agentidentifier = input.agentSchemaName;
  return row;
}

/**
 * Changes for an existing configuration: its types stay as they are (it can also be an Agent Insights configuration), an
 * empty secret keeps the saved one, and the other secret location's value is cleared, as the form does.
 */
export function toAgentConfigurationUpdate(input: NewAgentConfigurationInput): Record<string, unknown> {
  const { cat_configurationtypescodes: _types, ...row } = toAgentConfigurationRow(input);
  void _types;
  if (input.secretLocation === "keyVault") row.cat_azureappinsightssecret = null;
  else {
    row.cat_azureappinsightsenvironmentvariable = null;
    if (!input.secret) delete row.cat_azureappinsightssecret;
  }
  return row;
}
