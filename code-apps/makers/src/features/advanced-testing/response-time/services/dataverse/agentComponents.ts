/**
 * Display names of an agent's components (botcomponents.name by schemaname) in the agent's environment, for "where it
 * ran" in Run details and Compare runs — the same lookup Agent Debugger uses (services/botcomponents-service.ts).
 * Read-only; schema names that aren't safe OData literals are skipped.
 */
import { listRecords, normalizeOrgUrl } from "./dataverseGateway";

const SCHEMA_NAME = /^[A-Za-z0-9_.:-]{1,256}$/;
const PER_QUERY = 15;

export async function loadComponentNames(environmentUrl: string, schemaNames: string[]): Promise<Record<string, string>> {
  const org = normalizeOrgUrl(environmentUrl ?? "");
  if (!/^https:\/\/[^/]+$/i.test(org)) return {};
  const names = [...new Set(schemaNames)].filter((s) => SCHEMA_NAME.test(s));
  const result: Record<string, string> = {};
  for (let i = 0; i < names.length; i += PER_QUERY) {
    const group = names.slice(i, i + PER_QUERY);
    const rows = await listRecords<{ schemaname?: string; name?: string }>(org, "botcomponents", {
      select: ["schemaname", "name"],
      filter: group.map((s) => `schemaname eq '${s}'`).join(" or "),
      maxRecords: 100,
    });
    for (const row of rows) if (row.schemaname && row.name) result[row.schemaname] = row.name;
  }
  return result;
}
