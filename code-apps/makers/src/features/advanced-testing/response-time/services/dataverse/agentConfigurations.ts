/**
 * Kit agent configurations (cat_copilotconfiguration) of type Response Analyzer or Agent Insights. They always live in the
 * Kit environment this app runs in (the signed-in environment); a configuration's Dataverse URL says which environment its
 * agent is in. One with an Application Insights application id lets the agent use Application Insights; one without is
 * offered for completion (Update agent configuration), so a second configuration isn't added for the agent.
 */
import type { AgentConfigurationDetails, NewAgentConfigurationInput } from "../../models/types";
import { toAgentConfigurationRow, toAgentConfigurationUpdate, usesTypedSecret } from "../../utils/agentConfigurationForm";
import { appInsightsConfigsByAgent } from "./agentMapping";
import { AppInsightsCheckError, checkAppInsightsConfiguration, checkAppInsightsCredentials } from "./appInsightsCheck";
import { CURRENT_ORG, DataverseError, createRecord, listRecords, updateRecord } from "./dataverseGateway";
import { rawErrorText } from "./dataverseErrors";
import { SECRET_LOCATION_KEY_VAULT } from "./schema";
import { APP_INSIGHTS_CONFIGURATION_TYPES } from "./schema";

/** The configuration columns the feature reads. */
export interface AgentConfiguration {
  cat_copilotconfigurationid: string;
  cat_name: string;
  cat_copilotid?: string;
  /** Environment of the configured agent. */
  cat_dataverseurl?: string;
  /** Configuration types (multi-select, e.g. "1,4"). */
  cat_configurationtypescodes?: string | number | number[] | null;
  cat_azureappinsightsapplicationid?: string;
  cat_azureappinsightstenantid?: string;
  cat_azureappinsightsclientid?: string;
  cat_azureappinsightssecretlocationcode?: number;
}

/** True when the configuration's types include Response Analyzer or Agent Insights (the Application Insights types). */
export function isAppInsightsConfiguration(config: Pick<AgentConfiguration, "cat_configurationtypescodes">): boolean {
  const value = config.cat_configurationtypescodes;
  const codes = Array.isArray(value) ? value : String(value ?? "").replace(/[[\]]/g, "").split(",");
  return codes.some((code) => APP_INSIGHTS_CONFIGURATION_TYPES.includes(Number(String(code).trim())));
}

/**
 * List columns. The App Insights secret is never read into the browser: Application Insights is queried with
 * cat_ExecuteAppInsightsQueryWithConfig, which reads the configuration's credentials on the server.
 */
const LIST_SELECT: (keyof AgentConfiguration)[] = [
  "cat_copilotconfigurationid", "cat_name", "cat_copilotid", "cat_dataverseurl", "cat_configurationtypescodes",
  "cat_azureappinsightsapplicationid", "cat_azureappinsightssecretlocationcode",
];
/** Update agent configuration: every column the panel shows, but not the secret. */
const DETAILS_SELECT: (keyof ConfigurationRow)[] = [
  ...LIST_SELECT, "cat_azureappinsightstenantid", "cat_azureappinsightsclientid", "cat_agentname", "cat_environmentid", "cat_agentidentifier",
  "cat_azureappinsightsenvironmentvariable",
];
const FILTER = "statecode eq 0";
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What to do once wrong Application Insights details are corrected (end of the test's message). */
const TEST_NEXT = "test the connection again";

/**
 * Active Response Analyzer / Agent Insights configurations of this Kit, without credentials, with or without an App
 * Insights application id (newest first).
 */
export async function loadAgentConfigurations(): Promise<AgentConfiguration[]> {
  const rows = await listRecords<AgentConfiguration>(CURRENT_ORG, "cat_copilotconfigurations", {
    select: LIST_SELECT, filter: FILTER, orderBy: "createdon desc", maxRecords: 2000,
  });
  // Only the Response Analyzer and Agent Insights types mean "this agent sends telemetry to Application Insights";
  // other types (e.g. Test Automation) can carry an App Insights id for their own use.
  return rows.filter(isAppInsightsConfiguration);
}

interface ConfigurationRow extends AgentConfiguration {
  cat_agentname?: string;
  cat_environmentid?: string;
  cat_agentidentifier?: string;
  cat_azureappinsightsenvironmentvariable?: string;
}

/** The configuration's id isn't a valid record id (an edited or damaged link): nothing to read. */
const configurationNotFound = () => new DataverseError("The agent configuration couldn't be found. Refresh the page, then try again.", { retryable: false });

/**
 * One configuration for Update agent configuration, without its secret. A configuration with its App Insights details and
 * the secret in Dataverse has one (the form requires it), so an empty secret field keeps it; one without App Insights
 * details (being completed) has none, so the secret must be entered.
 */
export async function loadAgentConfigurationDetails(id: string): Promise<AgentConfigurationDetails> {
  if (!GUID.test(id)) throw configurationNotFound();
  const rows = await listRecords<ConfigurationRow>(CURRENT_ORG, "cat_copilotconfigurations", {
    select: DETAILS_SELECT,
    filter: `cat_copilotconfigurationid eq ${id}`, top: 1, maxRecords: 1,
  });
  const r = rows[0];
  if (!r) throw new DataverseError("The agent configuration doesn't exist any more. It may have been deleted; refresh the page.", { retryable: false });
  return {
    id,
    hasSecret: Boolean(r.cat_azureappinsightsapplicationid?.trim()) && r.cat_azureappinsightssecretlocationcode !== SECRET_LOCATION_KEY_VAULT,
    name: r.cat_name ?? "",
    agentName: r.cat_agentname ?? "",
    agentId: r.cat_copilotid ?? "",
    dataverseUrl: r.cat_dataverseurl ?? "",
    environmentId: r.cat_environmentid || undefined,
    agentSchemaName: r.cat_agentidentifier || undefined,
    applicationId: r.cat_azureappinsightsapplicationid ?? "",
    tenantId: r.cat_azureappinsightstenantid ?? "",
    clientId: r.cat_azureappinsightsclientid ?? "",
    secretLocation: r.cat_azureappinsightssecretlocationcode === SECRET_LOCATION_KEY_VAULT ? "keyVault" : "dataverse",
    secret: "",
    environmentVariable: r.cat_azureappinsightsenvironmentvariable ?? "",
  };
}

/**
 * Saves the changes of Update agent configuration. The panel's Test connection (testAgentConfigurationInput) must pass
 * for the same Application Insights details first; Save is enabled only then.
 */
export async function updateAgentConfiguration(id: string, input: NewAgentConfigurationInput): Promise<void> {
  if (!GUID.test(id)) throw configurationNotFound();
  await assertNoConflict(input, SAVE_NEXT, id);
  await saveWithUniqueName(input, () => updateRecord(CURRENT_ORG, "cat_copilotconfigurations", id, toAgentConfigurationUpdate(input)));
}

/**
 * Creates a Response Analyzer agent configuration in the environment this app runs in and returns its id, set here (as
 * for run rows) so the panel's passed Test connection counts for the new configuration. The panel's Test connection must
 * pass for the same Application Insights details first; Save is enabled only then.
 */
export async function createAgentConfiguration(input: NewAgentConfigurationInput): Promise<string> {
  await assertNoConflict(input, SAVE_NEXT);
  const id = crypto.randomUUID();
  await saveWithUniqueName(input, () => createRecord(CURRENT_ORG, "cat_copilotconfigurations", { ...toAgentConfigurationRow(input), cat_copilotconfigurationid: id }));
  return id;
}

/** What to do once a conflict on Save is resolved (end of its message). */
const SAVE_NEXT = "save again";

/** Why an agent configuration can't be saved next to the existing ones: shown instead of testing the connection or saving. */
export class AgentConfigurationConflictError extends DataverseError {
  /** "agent": the agent already has a configuration (it's updated, not added); "name": the name is taken. */
  readonly conflict: "agent" | "name";
  /** The message's title, e.g. "Agent configuration already exists". */
  readonly heading: string;
  constructor(conflict: "agent" | "name", heading: string, message: string) {
    super(message, { retryable: false });
    this.name = "AgentConfigurationConflictError";
    this.conflict = conflict;
    this.heading = heading;
  }
}

const nameInUse = (name: string, next: string) =>
  new AgentConfigurationConflictError("name", "Name already in use", `An agent configuration named "${name}" already exists. Enter another name, then ${next}.`);

/**
 * The agent's active Response Analyzer / Agent Insights configuration (by its bot ID, in its environment; one without a
 * Dataverse URL is the agent's in any environment), if it has one: with Application Insights details or without.
 */
async function findAgentConfiguration(agentId: string, dataverseUrl: string): Promise<AgentConfiguration | undefined> {
  const botId = agentId.trim().toLowerCase();
  if (!GUID.test(botId)) return undefined;
  const rows = await listRecords<AgentConfiguration>(CURRENT_ORG, "cat_copilotconfigurations", {
    select: LIST_SELECT, filter: `${FILTER} and cat_copilotid eq '${botId}'`, orderBy: "createdon desc", maxRecords: 100,
  });
  const index = appInsightsConfigsByAgent(rows.filter(isAppInsightsConfiguration));
  return index.find(botId, dataverseUrl) ?? index.findIncomplete(botId, dataverseUrl);
}

/** True when another configuration (active or not) has this name: the Kit's key on Name allows each name once. */
async function nameTaken(name: string, exceptId?: string): Promise<boolean> {
  const others = exceptId && GUID.test(exceptId) ? ` and cat_copilotconfigurationid ne ${exceptId}` : "";
  const rows = await listRecords<Pick<AgentConfiguration, "cat_copilotconfigurationid">>(CURRENT_ORG, "cat_copilotconfigurations", {
    select: ["cat_copilotconfigurationid"], filter: `cat_name eq '${name.replace(/'/g, "''")}'${others}`, top: 1, maxRecords: 1,
  });
  return rows.length > 0;
}

/**
 * Throws AgentConfigurationConflictError when the configuration can't be saved next to the existing ones: a new one for
 * an agent that already has one (that one is updated instead), or a name another configuration has. `next` ends the
 * message (what to do once it's resolved); `existingId`: an update of that configuration.
 */
async function assertNoConflict(input: NewAgentConfigurationInput, next: string, existingId?: string): Promise<void> {
  if (!existingId) {
    const own = await findAgentConfiguration(input.agentId, input.dataverseUrl);
    if (own) {
      const what = own.cat_azureappinsightsapplicationid?.trim() ? "to change it" : "to add its Application Insights details";
      throw new AgentConfigurationConflictError("agent", "Agent configuration already exists",
        `This agent already has the agent configuration "${own.cat_name}". Close this panel and select Update agent configuration ${what}.`);
    }
  }
  const name = input.name.trim();
  if (name && await nameTaken(name, existingId)) throw nameInUse(name, next);
}

/** Saves; the Kit's key on Name rejecting it (another configuration took the name meanwhile) is explained. */
async function saveWithUniqueName(input: NewAgentConfigurationInput, save: () => Promise<void>): Promise<void> {
  try {
    await save();
  } catch (error) {
    if (/0x80060892|Entity Key .* violated|duplicate record/i.test(rawErrorText(error))) throw nameInUse(input.name.trim(), SAVE_NEXT);
    throw error;
  }
}

/**
 * Test connection in the agent configuration panel: reads the top custom event with the panel's Application Insights
 * details, without saving anything (AppInsightsCheckError when none comes back). First, a new configuration for an
 * agent that already has one, or a name that's taken, is reported instead (AgentConfigurationConflictError).
 *  - A typed secret: tested with the typed details.
 *  - The saved secret (left empty) with the saved Application Insights details: tested on the server with the saved
 *    configuration (the secret never reaches the browser).
 *  - The saved secret with changed details: it can't be combined with them before saving, so the secret must be entered.
 */
export async function testAgentConfigurationInput(input: NewAgentConfigurationInput, existingId?: string): Promise<void> {
  await assertNoConflict(input, TEST_NEXT, existingId);
  if (usesTypedSecret(input)) {
    await checkAppInsightsCredentials(input, TEST_NEXT);
    return;
  }
  if (!existingId) throw new AppInsightsCheckError({ message: "Enter the App Insights secret, then test the connection." });
  const before = await loadAgentConfigurationDetails(existingId);
  if (sameAppInsightsDetails(input, before)) {
    await checkAppInsightsConfiguration(existingId, TEST_NEXT);
    return;
  }
  throw new AppInsightsCheckError({
    message: input.secretLocation === "keyVault"
      ? "The Application Insights details changed, and a Key Vault secret can't be tested with them before saving. Select Dataverse as the secret location and enter the secret, then test the connection."
      : "The Application Insights details changed, so the saved secret can't be tested with them. Enter the App Insights secret, then test the connection.",
  });
}

/**
 * Test connection on the setup page, with the agent's saved configuration (read again: it may have been changed in the
 * model-driven app). Without its Application Insights details, that is what's reported; otherwise the top custom event
 * is read with them on the server.
 */
export async function testAgentConfiguration(id: string): Promise<void> {
  const details = await loadAgentConfigurationDetails(id);
  const missing = missingAppInsightsDetails(details);
  if (missing.length > 0) {
    const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
    throw new AppInsightsCheckError({
      title: "Application Insights details missing",
      message: `The agent configuration "${details.name}" has no App Insights ${list}. Select Update agent configuration, enter ${missing.length === 1 ? "it" : "them"}, then ${TEST_NEXT}.`,
    });
  }
  await checkAppInsightsConfiguration(id, TEST_NEXT);
}

/** The Application Insights fields a saved configuration lacks (named as on its form, after "App Insights"). */
function missingAppInsightsDetails(details: AgentConfigurationDetails): string[] {
  const missing: string[] = [];
  if (!details.applicationId.trim()) missing.push("Application ID");
  if (!details.tenantId.trim()) missing.push("Tenant ID");
  if (!details.clientId.trim()) missing.push("Client ID");
  if (details.secretLocation === "keyVault" && !(details.environmentVariable ?? "").trim()) missing.push("Environment Variable");
  return missing;
}

/** The Application Insights columns are unchanged, so the saved credentials are what Application Insights is read with. */
function sameAppInsightsDetails(input: NewAgentConfigurationInput, before: AgentConfigurationDetails): boolean {
  const same = (a: string | undefined, b: string | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  return input.secretLocation === before.secretLocation
    && same(input.applicationId, before.applicationId)
    && same(input.tenantId, before.tenantId)
    && same(input.clientId, before.clientId)
    && (input.secretLocation !== "keyVault" || same(input.environmentVariable, before.environmentVariable));
}
