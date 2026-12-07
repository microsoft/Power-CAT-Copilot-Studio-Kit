/**
 * Read-only lookup of agent icons and current names from each agent's own environment (the Agents grid's icons; the
 * current name of an agent a run was started for, as the run stores the name it had then).
 */
import type { AgentIconTarget, AgentLiveDetails } from "../../models/types";
import { botIdOf } from "../../models/types";
import { listRecords, normalizeOrgUrl } from "./dataverseGateway";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Bot ids per request; keeps the $filter well under URL length limits.
const ICON_BATCH = 20;

const toDataUrl = (icon: string) => (icon.startsWith("data:") ? icon : `data:image/png;base64,${icon}`);

/**
 * Agent icons (bots.iconbase64, the field Model Assessment uses) and current names (bots.name, as the Agent Review Tool
 * shows them) keyed by agent key. One query per environment and batch. An environment that can't be read leaves its
 * agents on the default icon and their stored name.
 */
export async function loadAgentLiveDetails(agents: AgentIconTarget[]): Promise<AgentLiveDetails> {
  const byOrg = new Map<string, Map<string, string>>();
  for (const { agentId, environmentUrl } of agents) {
    const org = normalizeOrgUrl(environmentUrl ?? "");
    const botId = botIdOf(agentId).toLowerCase();
    if (!/^https:\/\/[^/]+$/i.test(org) || !GUID.test(botId)) continue;
    if (!byOrg.has(org)) byOrg.set(org, new Map());
    byOrg.get(org)!.set(botId, agentId);
  }

  const icons: Record<string, string> = {};
  const names: Record<string, string> = {};
  const requests: Promise<void>[] = [];
  for (const [org, bots] of byOrg) {
    const botIds = [...bots.keys()];
    for (let i = 0; i < botIds.length; i += ICON_BATCH) {
      const batch = botIds.slice(i, i + ICON_BATCH);
      requests.push(
        listRecords<{ botid?: string; iconbase64?: string; name?: string }>(org, "bots", {
          select: ["botid", "iconbase64", "name"],
          filter: batch.map((id) => `botid eq ${id}`).join(" or "),
        }).then((rows) => {
          for (const row of rows) {
            const icon = typeof row.iconbase64 === "string" ? row.iconbase64.trim() : "";
            const agentId = row.botid ? bots.get(row.botid.toLowerCase()) : undefined;
            if (agentId && icon) icons[agentId] = toDataUrl(icon);
            const name = typeof row.name === "string" ? row.name.trim() : "";
            if (agentId && name) names[agentId] = name;
          }
        }).catch(() => undefined),
      );
    }
  }
  await Promise.all(requests);
  return { icons, names };
}
