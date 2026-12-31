/**
 * KpiDetailsService - Server-side paged reads of `cat_copilotkpi` for the
 * KPI Details View, mirroring the MDA "All Conversation KPIs" view.
 *
 * `cat_copilotkpi` is an elastic table: only single-column ordering is
 * supported, so every query orders by exactly one whitelisted field.
 */

import { Cat_copilotkpisService } from "../../../generated/services/Cat_copilotkpisService";
import { Cat_copilotconfigurationsService } from "../../../generated/services/Cat_copilotconfigurationsService";
import type { Cat_copilotkpis } from "../../../generated/models/Cat_copilotkpisModel";
import { paginatedFetchAll } from "../../../shared/services/paginatedFetchAll";
import type {
  KpiDetailsPageResult,
  KpiDetailsQuery,
  KpiDetailsRow,
  KpiDetailsSortKey,
} from "../models/kpiDetailsTypes";

const SELECT = [
  "cat_copilotkpiid",
  "cat_conversationid",
  "_cat_copilotconfigurationid_value",
  "cat_conversationdate",
  "cat_globaloutcomecode",
  "cat_sessions",
  "cat_csat",
  "cat_turns",
];

const SORT_FIELDS: Record<KpiDetailsSortKey, string> = {
  conversationId: "cat_conversationid",
  conversationDate: "cat_conversationdate",
  outcome: "cat_globaloutcomecode",
  sessions: "cat_sessions",
  csat: "cat_csat",
  turns: "cat_turns",
};

const OUTCOME_LABELS: Record<number, string> = {
  1: "Unengaged",
  2: "Resolved",
  3: "Partially Resolved",
  4: "Escalated",
  5: "Abandoned",
};

/**
 * Returns the IDs (lower-case) of agent configurations whose display name
 * contains the search text, case-insensitively. A leading `*` is ignored.
 */
export function findMatchingAgentIds(
  search: string,
  agentNames: ReadonlyMap<string, string> | undefined,
): string[] {
  const term = search.trim().replace(/^\*+/, "").toLocaleLowerCase();
  if (!term || !agentNames) return [];
  const ids: string[] = [];
  for (const [id, name] of agentNames) {
    if (name.toLocaleLowerCase().includes(term)) ids.push(id);
  }
  return ids.sort();
}

/**
 * Search filter matching either the conversation or the agent:
 * - Conversation: MDA quick-find semantics on the record name
 *   (`<conversationId>-<time>`) — begins-with by default, contains when the
 *   term starts with `*`.
 * - Agent: records whose agent configuration is in `agentIds` (resolved
 *   client-side from agent display names).
 */
export function buildSearchFilter(
  search: string,
  agentIds: readonly string[] = [],
): string | undefined {
  const trimmed = search.trim();
  if (!trimmed) return undefined;
  const isContains = trimmed.startsWith("*");
  const term = (isContains ? trimmed.replace(/^\*+/, "") : trimmed).replace(/'/g, "''");
  if (!term) return undefined;
  const nameClause = isContains
    ? `contains(cat_name,'${term}')`
    : `startswith(cat_name,'${term}')`;
  if (agentIds.length === 0) return nameClause;
  const values = agentIds.map((id) => `'${id}'`).join(",");
  return `(${nameClause} or Microsoft.Dynamics.CRM.In(PropertyName='cat_copilotconfigurationid',PropertyValues=[${values}]))`;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toRow(record: Cat_copilotkpis): KpiDetailsRow {
  const outcomeCode = toNumber(record.cat_globaloutcomecode);
  return {
    id: record.cat_copilotkpiid,
    conversationId: record.cat_conversationid ?? "",
    agentId: record._cat_copilotconfigurationid_value?.toLowerCase() ?? "",
    agent: record.cat_copilotconfigurationidname ?? "",
    conversationDate: record.cat_conversationdate ?? "",
    outcomeCode,
    outcome:
      record.cat_globaloutcomecodename ??
      (outcomeCode !== null ? OUTCOME_LABELS[outcomeCode] ?? "" : ""),
    sessions: toNumber(record.cat_sessions),
    csat: toNumber(record.cat_csat),
    turns: toNumber(record.cat_turns),
  };
}

export class KpiDetailsService {
  /**
   * Maps agent configuration ID (lower-case) to its display name — the
   * lookup label the MDA view shows in the Agent column. The SDK does not
   * return lookup display names, so they are resolved from
   * `cat_copilotconfiguration` (all states, as the MDA lookup does).
   */
  static async getAgentNames(): Promise<Map<string, string>> {
    const configs = await paginatedFetchAll(
      (options) => Cat_copilotconfigurationsService.getAll(options),
      { select: ["cat_copilotconfigurationid", "cat_name"] },
    );
    return new Map(
      configs.map((config) => [
        config.cat_copilotconfigurationid.toLowerCase(),
        config.cat_name ?? "",
      ]),
    );
  }

  /**
   * Fetches one page of Conversation KPI records.
   * @param query Search, single sort column and page size.
   * @param pageToken Cursor returned by the previous page; omit for page 1.
   * @param agentIds Agent configuration IDs whose names match the search.
   */
  static async getPage(
    query: KpiDetailsQuery,
    pageToken?: string,
    agentIds: readonly string[] = [],
  ): Promise<KpiDetailsPageResult> {
    const direction = query.sortDirection === "ascending" ? "asc" : "desc";
    const result = await Cat_copilotkpisService.getAll({
      select: SELECT,
      filter: buildSearchFilter(query.search, agentIds),
      orderBy: [`${SORT_FIELDS[query.sortKey]} ${direction}`],
      maxPageSize: query.pageSize,
      ...(pageToken ? { skipToken: pageToken } : {}),
    });
    if (!result.success) {
      throw new Error(
        (result.error as Error | undefined)?.message ??
          "Conversation KPI records could not be loaded.",
      );
    }
    return {
      rows: (result.data ?? []).map(toRow),
      nextPageToken: result.skipToken || undefined,
    };
  }
}
