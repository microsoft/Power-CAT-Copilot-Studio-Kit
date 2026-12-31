/**
 * Types for the KPI Details View (All Conversation KPIs) page.
 */

/** Grid row: one `cat_copilotkpi` record, display-ready. */
export interface KpiDetailsRow {
  id: string;
  conversationId: string;
  /** Lower-case agent configuration ID; resolved to `agent` by the page. */
  agentId: string;
  agent: string;
  conversationDate: string;
  outcomeCode: number | null;
  outcome: string;
  sessions: number | null;
  csat: number | null;
  turns: number | null;
}

/** Grid columns that Dataverse can sort (single column — elastic table). */
export type KpiDetailsSortKey =
  | "conversationId"
  | "conversationDate"
  | "outcome"
  | "sessions"
  | "csat"
  | "turns";

export type SortDirection = "ascending" | "descending";

export interface KpiDetailsQuery {
  search: string;
  sortKey: KpiDetailsSortKey;
  sortDirection: SortDirection;
  pageSize: number;
}

export interface KpiDetailsPageResult {
  rows: KpiDetailsRow[];
  /** Cursor for the following page; undefined on the last page. */
  nextPageToken?: string;
}

export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

/** MDA view order: Sessions ascending, 50 rows per page. */
export const DEFAULT_KPI_DETAILS_QUERY: KpiDetailsQuery = {
  search: "",
  sortKey: "sessions",
  sortDirection: "ascending",
  pageSize: 50,
};
