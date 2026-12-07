/** Pure mapping from an environment's bots rows to response-time agents. */
import { agentKey, notRunnableReason } from "../../models/types";
import type { AgentEnvironment, AgentHarness, ResponseTimeAgent } from "../../models/types";
import type { AgentConfiguration } from "./agentConfigurations";

/** The bots columns the feature reads. */
export interface BotRow {
  botid?: string;
  name?: string;
  schemaname?: string;
  /** Set once the agent has been published. */
  publishedon?: string | null;
  /** Agent template: "default-…" standard, "cliagent-…" Microsoft Copilot Harness, "conversationalai-…" customer conversation. */
  template?: string | null;
}

/** Normalises "https://org.crm.dynamics.com/" to "https://org.crm.dynamics.com". */
const normalizeOrgUrl = (url: string) => url.trim().replace(/\/+$/, "");

/** Microsoft Copilot Harness agents are made from the "cliagent" template; every other bot runs as a standard agent. */
const harnessOf = (template: string): AgentHarness => (template.startsWith("cliagent") ? "githubCopilot" : "standard");

/** Bots row of an environment + App Insights configurations → agent. Exported for unit tests. */
export function toResponseTimeAgent(row: BotRow, environment: AgentEnvironment, appInsightsConfigs: AppInsightsConfigIndex): ResponseTimeAgent | null {
  const botId = (row.botid ?? "").trim().toLowerCase();
  if (!botId) return null;
  const template = (row.template ?? "").toLowerCase();
  const published = Boolean(row.publishedon);
  const harness = harnessOf(template);
  const environmentUrl = normalizeOrgUrl(environment.url);
  // Microsoft Copilot Harness agents don't send agent-level Application Insights telemetry: always transcripts.
  const config = harness === "githubCopilot" ? undefined : appInsightsConfigs.find(botId, environmentUrl);
  const incomplete = harness === "githubCopilot" || config ? undefined : appInsightsConfigs.findIncomplete(botId, environmentUrl);
  return {
    id: agentKey(botId, environment.id),
    botId,
    name: row.name?.trim() || row.schemaname || "Unnamed agent",
    schemaName: row.schemaname ?? "",
    environmentId: environment.id,
    environmentName: environment.name,
    environmentUrl,
    published,
    harness,
    // Customer conversation agents run like standard agents.
    customerConversation: template.startsWith("conversationalai"),
    dataSource: config ? "appInsights" : "transcripts",
    appInsightsConfigId: config?.cat_copilotconfigurationid,
    appInsightsConfigName: config?.cat_name,
    ...(incomplete ? { incompleteConfigId: incomplete.cat_copilotconfigurationid, incompleteConfigName: incomplete.cat_name } : {}),
    notRunnableReason: notRunnableReason(published, harness),
  };
}

export interface AppInsightsConfigIndex {
  /** The configuration for a bot in an environment; one without a Dataverse URL matches the bot in any environment. */
  find(botId: string, environmentUrl: string): AgentConfiguration | undefined;
  /** The bot's configuration without an App Insights application id, matched the same way. */
  findIncomplete(botId: string, environmentUrl: string): AgentConfiguration | undefined;
}

/** Configurations by bot id and the agent's environment URL (the configuration's Dataverse URL); the first added wins. */
function configLookup() {
  const exact = new Map<string, AgentConfiguration>();
  const anyEnvironment = new Map<string, AgentConfiguration>();
  return {
    add(botId: string, c: AgentConfiguration) {
      const url = normalizeOrgUrl(c.cat_dataverseurl ?? "").toLowerCase();
      const map = url ? exact : anyEnvironment;
      const key = url ? `${botId}|${url}` : botId;
      if (!map.has(key)) map.set(key, c);
    },
    find: (botId: string, environmentUrl: string) => {
      const id = botId.trim().toLowerCase();
      return exact.get(`${id}|${normalizeOrgUrl(environmentUrl).toLowerCase()}`) ?? anyEnvironment.get(id);
    },
  };
}

/**
 * This Kit's Response Analyzer / Agent Insights configurations, indexed by bot id and the agent's environment URL (the
 * configuration's Dataverse URL): those with an App Insights application id, and apart those without one (to complete).
 * The newest wins (input is newest first).
 */
export function appInsightsConfigsByAgent(configs: AgentConfiguration[]): AppInsightsConfigIndex {
  const complete = configLookup();
  const incomplete = configLookup();
  for (const c of configs) {
    const botId = (c.cat_copilotid ?? "").trim().toLowerCase();
    if (!botId) continue;
    (c.cat_azureappinsightsapplicationid?.trim() ? complete : incomplete).add(botId, c);
  }
  return { find: complete.find, findIncomplete: incomplete.find };
}
