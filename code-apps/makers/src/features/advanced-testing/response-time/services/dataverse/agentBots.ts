/**
 * The agents of one environment, read live from its bots table, so a renamed or newly published agent shows at once
 * (the Kit agent inventory syncs once a day). Matched with this Kit's agent configurations: agents with one that has an
 * Application Insights application id measure agent time with Application Insights, all others with conversation
 * transcripts (an agent whose configuration has no application id is offered to complete it).
 */
import type { AgentEnvironment, ResponseTimeAgent } from "../../models/types";
import { loadAgentConfigurations } from "./agentConfigurations";
import { appInsightsConfigsByAgent, toResponseTimeAgent } from "./agentMapping";
import type { BotRow } from "./agentMapping";
import { listRecords } from "./dataverseGateway";
import { inContext } from "./dataverseErrors";

const SELECT: (keyof BotRow)[] = ["botid", "name", "schemaname", "publishedon", "template"];
const MAX_AGENTS = 5000;
/**
 * Copilot in Power Apps agents (made by Power Apps for a canvas app's Copilot control) use Power Apps' managed app Copilot
 * component collection (bot_componentcollection_appcopilot_v1; a later version keeps the prefix). They don't reply in the
 * conversation: they hand each question back to their app (event MS.PA.DVCopilot), so they can't be timed and aren't
 * listed.
 */
export const APP_COPILOT_FILTER = "statecode eq 0 and bot_botcomponentcollection/any(c:startswith(c/schemaname,'bot_componentcollection_appcopilot'))";

export interface EnvironmentAgents {
  agents: ResponseTimeAgent[];
}

/** Active agents of the environment except Copilot in Power Apps agents, runnable first, then by name. */
export async function loadEnvironmentAgents(environment: AgentEnvironment): Promise<EnvironmentAgents> {
  const [rows, configs, appCopilotRows] = await Promise.all([
    listRecords<BotRow>(environment.url, "bots", { select: SELECT, filter: "statecode eq 0", orderBy: "name asc", maxRecords: MAX_AGENTS })
      .catch((error: unknown) => {
        throw inContext(error, `The agents in ${environment.name} couldn't be loaded.`);
      }),
    loadAgentConfigurations(),
    // Only hides agents that can't be timed: if it can't be read, every agent is listed.
    listRecords<Pick<BotRow, "botid">>(environment.url, "bots", { select: ["botid"], filter: APP_COPILOT_FILTER, maxRecords: MAX_AGENTS })
      .catch(() => [] as Pick<BotRow, "botid">[]),
  ]);
  const appCopilot = new Set(appCopilotRows.map((r) => (r.botid ?? "").trim().toLowerCase()));
  const index = appInsightsConfigsByAgent(configs);
  const agents = new Map<string, ResponseTimeAgent>();
  for (const row of rows) {
    if (appCopilot.has((row.botid ?? "").trim().toLowerCase())) continue;
    const agent = toResponseTimeAgent(row, environment, index);
    if (agent && !agents.has(agent.id)) agents.set(agent.id, agent);
  }
  return {
    agents: [...agents.values()].sort((a, b) =>
      Number(Boolean(a.notRunnableReason)) - Number(Boolean(b.notRunnableReason)) || a.name.localeCompare(b.name)),
  };
}
