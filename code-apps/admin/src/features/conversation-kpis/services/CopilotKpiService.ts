/**
 * CopilotKpiService - Read-only projection of `cat_copilotkpi` per-conversation
 * rows. Each row holds the conversation identifiers plus several JSON ntext
 * columns (cat_FeedbackDetails, cat_GenerativeAnswers, cat_KnowledgeSources,
 * cat_TraversedComponents, cat_UnrecognizedUtterances, cat_UserPrompts,
 * cat_AmbiguousUtterances, cat_TrackedVariables, ...). The detail tabs are
 * built by JSON-parsing these columns row by row.
 *
 * This service performs a single OData read filtered by date range +
 * agent-configuration id and returns the raw rows. The
 * `RealConversationKpiPluginService` then expands the JSON columns into the
 * per-tab row shapes.
 */

import { Cat_copilotkpisService } from "../../../generated/services/Cat_copilotkpisService";
import type { Cat_copilotkpis } from "../../../generated/models/Cat_copilotkpisModel";
import { paginatedFetchAll } from "./paginatedFetchAll";
import { createConcurrencyLimiter } from "./concurrencyLimiter";
import { withTimeout } from "./withTimeout";
import { devInfo } from "../utils/devLog";

/**
 * Dataverse `Prefer: odata.maxpagesize=N` cap. 5000 is the Web API hard
 * ceiling; raising from the SDK default (~500) cuts paginated round
 * trips by up to 10x on every large-scope scan with no change to the
 * row set returned.
 */
const DATAVERSE_MAX_PAGE_SIZE = 5000;

/** Maximum simultaneous cat_copilotkpi page requests across the page. */
const MAX_CONCURRENT_PAGE_REQUESTS = 3;

/**
 * Timeout for a single page request. Timing pages (not whole scans) lets
 * large ranges take as many pages as they need while still surfacing a
 * stuck SDK socket quickly. The timer starts only once a request slot is
 * acquired, so queued requests never time out while waiting.
 */
const PAGE_TIMEOUT_MS = 120_000;

/** Number of settled metadata scans kept for reuse across consumers. */
const METADATA_CACHE_LIMIT = 64;

const runLimited = createConcurrencyLimiter(MAX_CONCURRENT_PAGE_REQUESTS);

type GetAllOptions = Parameters<typeof Cat_copilotkpisService.getAll>[0];

/** Incremented by `clearCache()`; scans started earlier stop at their next page. */
let generation = 0;

/**
 * Returns a page fetcher for one paginated scan. Pages run through the shared
 * limiter with a per-page timeout; once a manual refresh supersedes the scan,
 * its remaining pages are skipped so they no longer occupy request slots.
 */
function pageFetcher() {
  const scanGeneration = generation;
  return (options: GetAllOptions) =>
    runLimited(() =>
      scanGeneration !== generation
        ? Promise.reject(new Error("Request superseded by a refresh."))
        : withTimeout(Cat_copilotkpisService.getAll(options), PAGE_TIMEOUT_MS),
    );
}

/**
 * Columns for the shared detail-tab batch: identifiers, metrics, and the
 * JSON ntext columns read from that batch. The sparse columns
 * (feedback / tracked variables / ambiguous / unrecognized utterances)
 * are intentionally excluded — they are only read from their own
 * column-filtered fetches, and downloading them for every row in scope
 * multiplied the payload on large tenants.
 */
const SELECT: string[] = [
  // identifiers
  "cat_copilotkpiid",
  "cat_conversationid",
  "cat_conversationdate",
  "cat_copilotid",
  "cat_aadobjectid",
  "cat_userid",
  "cat_channelid",
  // lookup
  "_cat_copilotconfigurationid_value",
  // numeric metrics
  "cat_csat",
  "cat_sessions",
  "cat_turns",
  "cat_conversationduration",
  // outcome
  "cat_globaloutcomecode",
  // JSON ntext columns
  "cat_generativeanswers",
  "cat_knowledgesources",
  "cat_traversedcomponents",
  "cat_userprompts",
  "cat_sessionsdetails",
  "cat_toolexecutions",
];

/**
 * Lightweight column projection for the Conversations tab. Omits the
 * heavy JSON ntext columns (cat_feedbackdetails / cat_generativeanswers /
 * cat_knowledgesources / cat_traversedcomponents / cat_unrecognizedutterances
 * / cat_userprompts / cat_ambiguousutterances / cat_trackedvariables /
 * cat_toolexecutions) because the Conversations grid only renders metadata
 * — agent, conversation id, AAD object id, channel, date, outcome,
 * sessions, turns, CSAT. Skipping the JSON memo columns slashes the row
 * size by ~95% and makes the per-conversation table load fast even on
 * tenants with 100K+ rows.
 *
 * cat_sessionsdetails is INCLUDED because the sidebar KPI aggregator
 * (`aggregateKpisFromCopilotKpis`) computes Engagement / Resolution /
 * Escalation / Abandon rate from session-level outcomes inside that
 * JSON column (PBI parity: each rate divides matching-outcome sessions
 * by total sessions, not conversations). Without this column the
 * Escalation Rate card collapses to 0% even when PBI shows real data.
 *
 * NOTE: cat_channelid is REQUIRED here for two reasons:
 *   1. The Conversations grid renders a Channel ID column.
 *   2. SummaryTab's "Autonomous agents" KPI band filters by
 *      cat_channelid === "pva-autonomous" against the rows returned to
 *      `useConversationKpis`. Without this column the autonomous Runs /
 *      Successful counts collapse to 0.
 * cat_userid is the fallback identifier for the Users distinct-count
 * measure when cat_aadobjectid is empty (unauthenticated channels).
 */
const SELECT_METADATA_ONLY: string[] = [
  "cat_copilotkpiid",
  "cat_conversationid",
  "cat_conversationdate",
  "cat_aadobjectid",
  "cat_userid",
  "cat_channelid",
  "_cat_copilotconfigurationid_value",
  "cat_csat",
  "cat_sessions",
  "cat_turns",
  "cat_globaloutcomecode",
  // PBI-parity session-level rate measures and the autonomous Average
  // Duration card both parse this column. Per-row payload is a small
  // JSON array (one record per session, usually 1-5 sessions).
  "cat_sessionsdetails",
];

/**
 * Projection for the column-filtered sparse fetches: the light metadata
 * columns (conversation context + session outcomes) plus the one sparse
 * JSON column being read. Avoids downloading every other JSON column for
 * each matching row.
 */
function sparseSelect(column: keyof Cat_copilotkpis & string): string[] {
  return [...SELECT_METADATA_ONLY, column];
}

const metadataRequests = new Map<string, Promise<CopilotKpiFetchResult>>();

export interface CopilotKpiScope {
  /** Either a cat_copilotconfigurationid GUID or the literal string "all". */
  configurationId: string | "all";
  /** ISO date inclusive. */
  startDate: string;
  /** ISO date inclusive. */
  endDate: string;
}

function buildFilter(scope: CopilotKpiScope): string | undefined {
  const clauses: string[] = [];

  // The conversationdate column may be either date or datetime; OData accepts
  // ISO strings either way. We pad the boundaries so a UTC midnight start /
  // end-of-day end is captured even when the column stores datetime values.
  const start = new Date(scope.startDate);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(scope.endDate);
  end.setUTCHours(23, 59, 59, 999);

  clauses.push(`cat_conversationdate ge ${start.toISOString()}`);
  clauses.push(`cat_conversationdate le ${end.toISOString()}`);

  // PBI parity: PBI's Conversation KPIs OData URL has `$filter=cat_sessions
  // ne 0`. Rows with zero sessions still occasionally have populated
  // cat_traversedcomponents / cat_sessionsdetails payloads and get
  // ingested by every aggregator (RRD especially), inflating Conversation
  // Start sessions by counting events whose parent KPI row PBI dropped at
  // the server. Match PBI server-side so every downstream measure starts
  // from the same row set.
  clauses.push("cat_sessions ne 0");

  if (scope.configurationId && scope.configurationId !== "all") {
    clauses.push(agentScopeClause(scope.configurationId));
  }

  const filter = clauses.length ? clauses.join(" and ") : undefined;
  return filter;
}

/**
 * Translate a slicer-tagged scope id into the matching OData clause.
 * Supported tags:
 *   `g:<copilotIds>|<cfgIds>` — group tag emitted by AgentConfigService
 *       when the slicer entry collapses multiple sibling cfg rows that
 *       share a display label (PBI parity for the `Agent` slicer
 *       column). We OR strictly across `_cat_copilotconfigurationid_value`
 *       — the copilotIds payload is IGNORED here. PBI's slicer filters
 *       events by the cfg-lookup's FormattedValue annotation, so the
 *       correct OData translation is "any cfg-lookup id in the group".
 *       Adding `cat_copilotid eq '<guid>'` clauses (as an earlier
 *       revision did) over-fetches: two cfgs that share the same
 *       Copilot id but resolve to different FormattedValue strings
 *       would both be pulled in, blowing the row count up to ~2× the
 *       expected total. copilotIds are still carried on the tag
 *       for diagnostic/future use but no longer participate in the OR.
 *   `a:<copilotId>` — single agent (legacy single-row tag).
 *   `c:<cfgId>`     — single orphan config (legacy single-row tag).
 *   `<cfgId>`       — bare cfgid for any pre-tag callers (back-compat).
 */
function agentScopeClause(taggedId: string): string {
  if (taggedId.startsWith("g:")) {
    const [, cPart = ""] = taggedId.slice(2).split("|");
    const cfgIds = cPart
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const ors: string[] = [];
    for (const id of cfgIds) ors.push(`_cat_copilotconfigurationid_value eq ${id}`);
    if (ors.length === 0) {
      // Defensive: empty group tag should not happen, but if it does
      // emit a guaranteed-true predicate so the surrounding query
      // continues to be valid OData rather than throwing at runtime.
      return "cat_copilotkpiid ne null";
    }
    if (ors.length === 1) return ors[0];
    return `(${ors.join(" or ")})`;
  }
  if (taggedId.startsWith("a:")) {
    return `cat_copilotid eq '${taggedId.slice(2)}'`;
  }
  if (taggedId.startsWith("c:")) {
    return `_cat_copilotconfigurationid_value eq ${taggedId.slice(2)}`;
  }
  // Legacy/back-compat: a bare cfgid string.
  return `_cat_copilotconfigurationid_value eq ${taggedId}`;
}

export interface CopilotKpiFetchResult {
  rows: Cat_copilotkpis[];
  /**
   * Always `false` now that fetches are unbounded; retained on the result
   * shape so downstream consumers and the (currently dormant) truncation
   * banner keep compiling without changes.
   */
  truncated: boolean;
}

export class CopilotKpiService {
  /** Discards shared metadata scans and stops in-flight scans (manual refresh). */
  static clearCache(): void {
    generation += 1;
    metadataRequests.clear();
  }

  /**
   * Fetches every cat_copilotkpi row in scope by following skipToken to
   * exhaustion, ordered by most-recent conversation date. Correctness
   * comes first: silent row caps were producing wrong aggregates on
   * populated tenants (e.g. showing 20K of 126K conversations). Throws
   * on Dataverse error; callers are expected to time-bound the call.
   */
  static async getAll(scope: CopilotKpiScope): Promise<CopilotKpiFetchResult> {
    const filter = buildFilter(scope);
    const rows = await paginatedFetchAll<Cat_copilotkpis>(
      pageFetcher(),
      {
        select: SELECT,
        filter,
        orderBy: ["cat_conversationdate desc"],
        maxPageSize: DATAVERSE_MAX_PAGE_SIZE,
      }
    );
    return { rows, truncated: false };
  }

  /**
   * Metadata-only fast path for the Conversations tab and the sidebar
   * KPI aggregator. Same scope filter as `getAll`, but uses
   * `SELECT_METADATA_ONLY` so Dataverse doesn't have to marshal the
   * (potentially huge) JSON ntext columns the detail tabs need. Use this
   * whenever the caller only needs identifiers / numeric metrics /
   * outcome code / session-level outcomes. Fetches every row in scope.
   *
   * Concurrent and repeated calls for the same scope share one request,
   * so the KPI sidebar and the Conversations tab download it only once.
   */
  static getMetadataOnly(scope: CopilotKpiScope): Promise<CopilotKpiFetchResult> {
    const filter = buildFilter(scope);
    const key = filter ?? "";
    const existing = metadataRequests.get(key);
    if (existing) return existing;

    const request = paginatedFetchAll<Cat_copilotkpis>(pageFetcher(), {
      select: SELECT_METADATA_ONLY,
      filter,
      orderBy: ["cat_conversationdate desc"],
      maxPageSize: DATAVERSE_MAX_PAGE_SIZE,
    }).then((rows) => ({ rows, truncated: false }));

    metadataRequests.set(key, request);
    if (metadataRequests.size > METADATA_CACHE_LIMIT) {
      const oldest = metadataRequests.keys().next().value;
      if (oldest !== undefined) metadataRequests.delete(oldest);
    }
    request.catch(() => {
      if (metadataRequests.get(key) === request) metadataRequests.delete(key);
    });
    return request;
  }

  /**
   * Fetches every row whose `column` is non-null and non-empty. This is
   * the parity fix for "sparse" JSON columns like `cat_trackedvariables` /
   * `cat_feedbackdetails` / `cat_ambiguousutterances` /
   * `cat_unrecognizedutterances` — most parent rows have these columns
   * empty, so an unfiltered most-recent slice usually contains zero
   * populated rows. PBI loads the full table at refresh and therefore
   * "always finds" the populated rows; we mimic that by adding a
   * positive `contains()` predicate on the column.
   *
   * The returned rows carry the light metadata columns plus `column` (so
   * the parser can pull conversation context like agent / KPI URL / date
   * and session outcomes). Fetches every matching row.
   */
  static async getAllWithNonEmptyColumn(
    scope: CopilotKpiScope,
    column: keyof Cat_copilotkpis & string
  ): Promise<CopilotKpiFetchResult> {
    const baseFilter = buildFilter(scope);
    // Dataverse memo (multi-line text / ntext) columns are NOTORIOUSLY
    // unreliable with the `<col> ne null` predicate — depending on the
    // backend table flavour the predicate can be silently dropped from the
    // generated SQL. The portable workaround is a positive `contains()`
    // probe. We look for the JSON key/value separator `:` so empty arrays
    // (`[]`), empty objects (`{}`), `[null]`, `[""]`, and numeric-only
    // arrays are all excluded; only rows with real key-value content pass.
    const colFilter = `contains(${column},':')`;
    const filter = baseFilter ? `${baseFilter} and ${colFilter}` : colFilter;

    const rows = await paginatedFetchAll<Cat_copilotkpis>(
      pageFetcher(),
      {
        select: sparseSelect(column),
        filter,
        orderBy: ["cat_conversationdate desc"],
        maxPageSize: DATAVERSE_MAX_PAGE_SIZE,
      }
    );
    devInfo(`[ConversationKPIs] sparseBatch(${column}) → ${rows.length} rows`);
    return { rows, truncated: false };
  }

  /**
   * Same as `getAllWithNonEmptyColumn` but IGNORES the date range — only
   * the column-content probe (and the optional agent filter) is applied.
   * Used by tabs whose data is so sparse that scoping by date often empties
   * the result entirely; the user explicitly asked to see ALL available
   * data for Tracked Variables.
   *
   * IMPORTANT — content-based filtering, NOT shape-based:
   * Agents routinely write the literal empty array `[]` to JSON ntext
   * columns when a conversation has no content for that field. A naïve
   * `contains(<col>,'[') or contains(<col>,'{')` predicate matches those
   * empty payloads too, which means the 1000-row cap fills up with empty
   * arrays and the truly-populated rows further down the table get
   * truncated away. Instead we filter for the presence of a colon (`:`),
   * which is the JSON key/value separator — so `[]`, `{}`, `[null]`,
   * `[""]`, `[1,2,3]` are all excluded server-side and only rows with
   * real key-value content survive. This makes the cap meaningful.
   *
   * Two-pass strategy:
   *   Pass 1: server-side `contains(<col>, ':')` to materialise only rows
   *           with real JSON key-value content. Fast / efficient.
   *   Pass 2: when Pass 1 returns zero rows (some Dataverse instances
   *           silently drop `contains()` on memo columns), retry
   *           unfiltered against the whole table and screen client-side
   *           using the same colon heuristic.
   *
   * Both passes are unbounded: the colon predicate is highly selective so
   * the materialised set stays small even on large tenants, and matched
   * rows must reflect the entire table for the Tracked Variables tab to
   * be correct.
   */
  static async getAllWithNonEmptyColumnAllTime(
    column: keyof Cat_copilotkpis & string,
    configurationId?: string | "all"
  ): Promise<CopilotKpiFetchResult & { strategy: "server" | "client-side-fallback"; widePoolSize?: number }> {
    // Pass 1 - server-side contains(':') to find rows with real JSON content
    const clauses1: string[] = [];
    clauses1.push(`contains(${column},':')`);
    if (configurationId && configurationId !== "all") {
      clauses1.push(agentScopeClause(configurationId));
    }
    const filter1 = clauses1.join(" and ");
    const pass1 = await paginatedFetchAll<Cat_copilotkpis>(
      pageFetcher(),
      {
        select: sparseSelect(column),
        filter: filter1,
        orderBy: ["cat_conversationdate desc"],
        maxPageSize: DATAVERSE_MAX_PAGE_SIZE,
      }
    );
    if (pass1.length > 0) {
      devInfo(
        `[ConversationKPIs] sparseBatchAllTime(${column}) [server contains(':')] → ${pass1.length} rows`,
      );
      return { rows: pass1, truncated: false, strategy: "server" };
    }

    // Pass 2 - server returned 0; some instances silently drop contains()
    // on memo columns. Pull the whole (agent-scoped) table and screen
    // client-side using the same colon heuristic.
    const clauses2: string[] = [];
    if (configurationId && configurationId !== "all") {
      clauses2.push(agentScopeClause(configurationId));
    }
    const filter2 = clauses2.length ? clauses2.join(" and ") : undefined;
    const widePool = await paginatedFetchAll<Cat_copilotkpis>(
      pageFetcher(),
      {
        select: sparseSelect(column),
        filter: filter2,
        orderBy: ["cat_conversationdate desc"],
        maxPageSize: DATAVERSE_MAX_PAGE_SIZE,
      }
    );
    const matched = widePool.filter((r) => {
      const v = (r as unknown as Record<string, unknown>)[column];
      if (v == null) return false;
      const s = String(v);
      // Same heuristic as the server filter: at least one colon means at
      // least one JSON key-value pair. Excludes [], {}, [null], [""], etc.
      return s.includes(":");
    });
    devInfo(
      `[ConversationKPIs] sparseBatchAllTime(${column}) [client-side fallback] widePool=${widePool.length} matched=${matched.length}`,
    );
    return {
      rows: matched,
      truncated: false,
      strategy: "client-side-fallback",
      widePoolSize: widePool.length,
    };
  }
}
