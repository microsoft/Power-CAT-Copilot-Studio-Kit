/**
 * RealConversationKpiPluginService - Implements the IConversationKpiPluginService
 * contract by reading per-conversation rows from `cat_copilotkpi` and expanding
 * the JSON ntext columns into typed row arrays for each detail tab.
 *
 * The service caches the underlying `cat_copilotkpi` rows by (configId, range)
 * key so the eight tabs each get O(1) work after the first fetch.
 *
 * Failure mode: if Dataverse is unreachable / unauthorized / the table is not
 * registered, `CopilotKpiService.getAll` throws. The caller
 * (`ConversationKpiPluginService.ts` composite) catches and falls back to the
 * mock service.
 */

import type {
  IConversationKpiPluginService,
  PluginResult,
  PluginScope,
} from "./ConversationKpiPluginService";
import type {
  ConversationRow,
  IntentCandidateRow,
  TraversedComponentRow,
  UnrecognizedUtteranceRow,
  GenerativeAnswerRow,
  FeedbackRow,
  UserPromptRow,
  KnowledgeSourceRow,
  NotCitedKnowledgeFileRow,
  ActiveKnowledgeByAgentRow,
  TrackedVariableRow,
  ToolExecutionRow,
  ComponentsPerformanceRow,
  UsersByDateRow,
} from "../contracts/types";
import type { Cat_copilotkpis } from "../../../generated/models/Cat_copilotkpisModel";
import { CopilotKpiService } from "./CopilotKpiService";
import { AgentConfigService } from "./AgentConfigService";
import { buildKpiUrl } from "./kpiUrlBuilder";
import type { AgentConfiguration } from "../contracts/types";
import { IS_DEV_BUILD, devInfo, devWarn } from "../utils/devLog";
import {
  parseFeedback,
  parseGenerativeAnswers,
  parseKnowledgeSources,
  parseTraversedComponents,
  parseSessionDetails,
  parseSessionOutcomes,
  parseUnrecognizedUtterances,
  parseUserPrompts,
  parseAmbiguousUtterances,
  parseTrackedVariables,
  parseToolExecutions,
  toConversationRow,
  outcomeFromCode,
  type RowContext,
} from "./copilotKpiParsers";

interface FetchedBatch {
  rows: Cat_copilotkpis[];
  agentLookup: (configId: string | undefined) => string;
  truncated: boolean;
  /**
   * Free-form one-line description of how the rows were obtained (e.g.
   * `server contains() returned 31 rows` vs `client-side fallback`). Only
   * populated by `getSparseBatchAllTime` so the matching list method can
   * surface it to the UI. Always safe to ignore.
   */
  fetchDiagnostic?: string;
  /**
   * Parses (and memoizes) `cat_knowledgesources` for a single row. Three of
   * the Knowledge Files tab queries (`listKnowledgeSources`,
   * `listNotCitedKnowledgeFiles`, `listActiveKnowledgeByAgent`) all need the
   * same parsed array per row; without this cache they triple-parse every
   * row's JSON blob and freeze the main thread for several seconds when the
   * 1000-row cap is in effect.
   */
  getKnowledgeSources: (row: Cat_copilotkpis) => KnowledgeSourceRow[];
}

function makeScopeKey(scope: PluginScope): string {
  return `${scope.configurationId}|${scope.startDate}|${scope.endDate}`;
}

/**
 * Upper bound for each row-batch cache. One 365-day range is about 14
 * bounded chunks, so this keeps several recent filter selections warm
 * while preventing unbounded growth on tenants with lakhs of rows.
 */
const BATCH_CACHE_LIMIT = 64;

/** Grouping key that matches PBI text equality (case-insensitive, trailing spaces ignored). */
function topicKey(name: string): string {
  return name.trimEnd().toLowerCase();
}

function setBounded<V>(cache: Map<string, V>, key: string, value: V): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > BATCH_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/**
 * Names of the "sparse" JSON columns on cat_copilotkpi. The Conversation KPI
 * plugin only populates each of these when a corresponding event happens
 * during the conversation (a feedback reaction was given, a variable was
 * tracked, an utterance was ambiguous, etc.). In a 124K-row table the
 * populated subset is typically a small minority, so the unfiltered
 * "most-recent 1000" slice will usually contain zero populated rows.
 *
 * For the detail tabs that read from these columns we issue a *secondary*
 * filtered fetch ("most recent 1000 rows where {column} ne null and ne ''")
 * so the list method always sees real data when any exists in scope. This
 * mirrors what PBI does — its semantic model loads every row, so the
 * relationship-based lookup always finds the populated rows.
 */
type SparseColumn =
  | "cat_feedbackdetails"
  | "cat_trackedvariables"
  | "cat_ambiguousutterances"
  | "cat_unrecognizedutterances";

export class RealConversationKpiPluginService implements IConversationKpiPluginService {
  /** Cache last fetched batch per scope key so all 8 tabs share one OData read. */
  private cache = new Map<string, Promise<FetchedBatch>>();
  /**
   * Cache for the lite-SELECT batch used by `listConversations`. Keyed by
   * scope. We keep it separate from the main `cache` because the rows
   * inside it are missing the JSON ntext columns — they're only usable for
   * conversation-metadata rendering, not for any of the JSON-driven tabs.
   */
  private metadataCache = new Map<string, Promise<FetchedBatch>>();
  /**
   * Secondary cache for the per-column filtered fetches that back the
   * sparse-column detail tabs. Keyed by `<scope>|<column>` so each unique
   * (scope, column) pair gets its own one-time read.
   */
  private sparseCache = new Map<string, Promise<FetchedBatch>>();
  /**
   * Shared agent-configuration lookup. The display-name map does not
   * depend on the date range, so one read of cat_copilotconfiguration
   * serves every chunk and every tab.
   */
  private agentLookupPromise: Promise<(id: string | undefined) => string> | null = null;

  /** Discards cached batches and lookups (manual refresh). */
  clearCache(): void {
    this.cache.clear();
    this.metadataCache.clear();
    this.sparseCache.clear();
    this.agentLookupPromise = null;
    this.componentLookupPromise = null;
  }

  /**
   * Cached `componentId → displayName` lookup. The map is built from the
   * `cat_copilotcomponents` JSON column on every active Conversation-KPI
   * Agent Configuration, mirroring how PBI's semantic model builds its
   * `Components` table. It is environment-scoped (not per-scope) so we
   * use a single shared promise reused by every list method that needs
   * to resolve traversed-component GUIDs to friendly topic / component
   * names (currently `listTraversedComponents` and
   * `listComponentsPerformance`).
   *
   * The cached object exposes BOTH a lookup function and the universe of
   * distinct display names (mirroring PBI's `Components` table). The
   * `listComponentsPerformance` aggregator uses the universe to render a
   * row for EVERY topic in the model — including ones that weren't
   * traversed inside the current scope. PBI's `Sessions` / `Resolution
   * Rate` / `Escalation Rate` / `CSAT` measures all end in `+ 0`, which
   * makes them return 0 (not BLANK) for untouched topics, so the visual
   * shows every Components.Name. We replicate that here.
   */
  private componentLookupPromise: Promise<{
    lookup: (componentId: string) => string;
    nameUniverse: Set<string>;
    map: ReadonlyMap<string, string>;
    agentToSurvivingCfgId: ReadonlyMap<string, string>;
  }> | null = null;

  private async getComponentLookup(): Promise<{
    lookup: (componentId: string) => string;
    nameUniverse: Set<string>;
    map: ReadonlyMap<string, string>;
    agentToSurvivingCfgId: ReadonlyMap<string, string>;
  }> {
    if (!this.componentLookupPromise) {
      this.componentLookupPromise = AgentConfigService.getComponentNameMap()
        .then(({ map, agentToSurvivingCfgId }) => ({
          lookup: (componentId: string): string =>
            componentId ? map.get(componentId.toLowerCase()) ?? "" : "",
          nameUniverse: new Set<string>(map.values()),
          map,
          agentToSurvivingCfgId,
        }))
        .catch((err) => {
           
          console.warn(
            "[ConversationKPIs] getComponentLookup failed:",
            err,
          );
          return {
            lookup: () => "",
            nameUniverse: new Set<string>(),
            map: new Map<string, string>(),
            agentToSurvivingCfgId: new Map<string, string>(),
          };
        });
    }
    return this.componentLookupPromise;
  }

  private getAgentLookup(): Promise<(id: string | undefined) => string> {
    if (this.agentLookupPromise) return this.agentLookupPromise;
    const request = AgentConfigService.getActiveConfigs().catch(
      () => [] as AgentConfiguration[],
    );
    const promise = request.then((configs) => {
      const byId = new Map<string, string>();
      for (const c of configs) {
        const name = c.cat_agentname || c.cat_name || "Unknown agent";
        byId.set(c.cat_copilotconfigurationid.toLowerCase(), name);
      }
      return (id: string | undefined) =>
        id ? byId.get(id.toLowerCase()) ?? "" : "";
    });
    this.agentLookupPromise = promise;
    // An empty result is usually a transient read failure; let the next
    // batch retry instead of pinning an empty lookup for the session.
    void request.then((configs) => {
      if (configs.length === 0 && this.agentLookupPromise === promise) {
        this.agentLookupPromise = null;
      }
    });
    return promise;
  }

  /**
   * Assembles a multi-segment range from per-segment cached batches so a
   * cumulative aggregation never re-downloads rows that the bounded chunk
   * requests already loaded.
   */
  private async getCompositeBatch(
    scope: PluginScope,
    segments: NonNullable<PluginScope["segments"]>,
  ): Promise<FetchedBatch> {
    const parts = await Promise.all(
      segments.map((segment) =>
        this.getBatch({
          configurationId: scope.configurationId,
          startDate: segment.startDate,
          endDate: segment.endDate,
        }),
      ),
    );
    const owner = new Map<string, FetchedBatch>();
    const rows: Cat_copilotkpis[] = [];
    for (const part of parts) {
      for (const row of part.rows) {
        if (owner.has(row.cat_copilotkpiid)) continue;
        owner.set(row.cat_copilotkpiid, part);
        rows.push(row);
      }
    }
    return {
      rows,
      agentLookup: parts[0].agentLookup,
      truncated: parts.some((part) => part.truncated),
      getKnowledgeSources: (row) =>
        (owner.get(row.cat_copilotkpiid) ?? parts[0]).getKnowledgeSources(row),
    };
  }

  private async getBatch(scope: PluginScope): Promise<FetchedBatch> {
    if (scope.segments && scope.segments.length > 1) {
      return this.getCompositeBatch(scope, scope.segments);
    }
    const key = makeScopeKey(scope);
    const existing = this.cache.get(key);
    if (existing) return existing;

    const promise = (async () => {
      // Fire both reads in parallel: the rows themselves and the agent
      // configurations (used to resolve display names for the lookup column).
      const [fetch, agentLookup] = await Promise.all([
        CopilotKpiService.getAll({
          configurationId: scope.configurationId,
          startDate: scope.startDate,
          endDate: scope.endDate,
        }),
        this.getAgentLookup(),
      ]);
      // Per-batch knowledge-sources parse cache. Lives in this closure so it
      // is automatically dropped (and re-created fresh) when the scope key
      // changes; cache identity is the row's primary key.
      const knowledgeCache = new Map<string, KnowledgeSourceRow[]>();
      const getKnowledgeSources = (row: Cat_copilotkpis): KnowledgeSourceRow[] => {
        const id = row.cat_copilotkpiid;
        let parsed = knowledgeCache.get(id);
        if (!parsed) {
          parsed = parseKnowledgeSources(row.cat_knowledgesources);
          knowledgeCache.set(id, parsed);
        }
        return parsed;
      };
      return {
        rows: fetch.rows,
        agentLookup,
        truncated: fetch.truncated,
        getKnowledgeSources,
      };
    })();

    setBounded(this.cache, key, promise);
    // Evict on rejection so the next call retries instead of replaying the error.
    promise.catch(() => { if (this.cache.get(key) === promise) this.cache.delete(key); });
    return promise;
  }

  /**
   * Lightweight batch fetcher for the Conversations tab. Pulls only the
   * metadata columns needed by `toConversationRow` (identifiers, numeric
   * metrics, outcome code) — JSON ntext columns are omitted so the
   * response is an order of magnitude smaller and the per-conversation
   * grid loads quickly on tenants with 100K+ rows.
   *
   * Rows returned here are NOT interchangeable with `getBatch` rows; any
   * JSON-column parser will see empty/undefined values. Use only for
   * conversation-metadata rendering.
   */
  private async getMetadataBatch(scope: PluginScope): Promise<FetchedBatch> {
    const key = makeScopeKey(scope);
    const existing = this.metadataCache.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const [fetch, agentLookup] = await Promise.all([
        CopilotKpiService.getMetadataOnly({
          configurationId: scope.configurationId,
          startDate: scope.startDate,
          endDate: scope.endDate,
        }),
        this.getAgentLookup(),
      ]);
      // The metadata-only fetch never populates cat_knowledgesources, so
      // any caller that accidentally invokes getKnowledgeSources here will
      // get an empty array. This is intentional — the Conversations tab
      // never reads knowledge sources.
      const getKnowledgeSources = (): KnowledgeSourceRow[] => [];
      return {
        rows: fetch.rows,
        agentLookup,
        truncated: fetch.truncated,
        getKnowledgeSources,
      };
    })();

    setBounded(this.metadataCache, key, promise);
    promise.catch(() => { if (this.metadataCache.get(key) === promise) this.metadataCache.delete(key); });
    return promise;
  }

  /**
   * Returns the most-recent `COPILOT_KPI_MAX_ROWS` cat_copilotkpi rows in
   * scope whose specified sparse column has content. See the
   * `SparseColumn` type doc for why this exists. The returned batch reuses
   * the shared agent lookup; the knowledge-sources parse cache on the
   * returned object is dedicated to this batch (it's only ever called by
   * the matching list method, not by Knowledge Files).
   */
  private async getSparseBatch(
    scope: PluginScope,
    column: SparseColumn,
  ): Promise<FetchedBatch> {
    const key = `${makeScopeKey(scope)}|${column}`;
    const existing = this.sparseCache.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const [fetch, agentLookup] = await Promise.all([
        CopilotKpiService.getAllWithNonEmptyColumn(
          {
            configurationId: scope.configurationId,
            startDate: scope.startDate,
            endDate: scope.endDate,
          },
          column,
        ),
        this.getAgentLookup(),
      ]);
      const knowledgeCache = new Map<string, KnowledgeSourceRow[]>();
      const getKnowledgeSources = (row: Cat_copilotkpis): KnowledgeSourceRow[] => {
        const id = row.cat_copilotkpiid;
        let parsed = knowledgeCache.get(id);
        if (!parsed) {
          parsed = parseKnowledgeSources(row.cat_knowledgesources);
          knowledgeCache.set(id, parsed);
        }
        return parsed;
      };
      return {
        rows: fetch.rows,
        agentLookup,
        truncated: fetch.truncated,
        getKnowledgeSources,
      };
    })();

    setBounded(this.sparseCache, key, promise);
    promise.catch(() => { if (this.sparseCache.get(key) === promise) this.sparseCache.delete(key); });
    return promise;
  }

  /**
   * Variant of `getSparseBatch` that IGNORES the date range entirely and
   * pulls every populated row from the table (capped at
   * COPILOT_KPI_MAX_ROWS). Used by `listTrackedVariables` so the Tracked
   * Variables table can surface populated rows regardless of which date
   * range the user picked. Agent filter is still honoured so per-agent
   * scoping works.
   */
  private async getSparseBatchAllTime(
    scope: PluginScope,
    column: SparseColumn,
  ): Promise<FetchedBatch> {
    // The cache key drops the date portion of the scope so every range
    // shares the same fetched batch — that's the whole point of "all time".
    const key = `ALLTIME|${scope.configurationId}|${column}`;
    const existing = this.sparseCache.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const [fetch, agentLookup] = await Promise.all([
        CopilotKpiService.getAllWithNonEmptyColumnAllTime(
          column,
          scope.configurationId,
        ),
        this.getAgentLookup(),
      ]);
      const knowledgeCache = new Map<string, KnowledgeSourceRow[]>();
      const getKnowledgeSources = (row: Cat_copilotkpis): KnowledgeSourceRow[] => {
        const id = row.cat_copilotkpiid;
        let parsed = knowledgeCache.get(id);
        if (!parsed) {
          parsed = parseKnowledgeSources(row.cat_knowledgesources);
          knowledgeCache.set(id, parsed);
        }
        return parsed;
      };
      // Build a one-line diagnostic the calling list method can render in
      // the UI when the result is empty. The DEV-gated console.info inside
      // the service emits the structured version; this is the
      // human-readable distillate.
      const fetchDiagnostic =
        fetch.strategy === "server"
          ? `Pass 1 (server contains()): ${fetch.rows.length} rows.`
          : `Pass 1 (server contains()): 0 rows. Pass 2 (client-side fallback over the most-recent ${fetch.widePoolSize ?? "?"} conversations): ${fetch.rows.length} populated rows.`;
      return {
        rows: fetch.rows,
        agentLookup,
        truncated: fetch.truncated,
        fetchDiagnostic,
        getKnowledgeSources,
      };
    })();

    setBounded(this.sparseCache, key, promise);
    promise.catch(() => { if (this.sparseCache.get(key) === promise) this.sparseCache.delete(key); });
    return promise;
  }

  private contextFor(row: Cat_copilotkpis, agentLookup: FetchedBatch["agentLookup"]): RowContext {
    const configId = row._cat_copilotconfigurationid_value;
    const agent = agentLookup(configId) || row.cat_copilotconfigurationidname || "Unknown agent";
    return {
      conversationId: row.cat_conversationid || row.cat_copilotkpiid,
      agent,
      agentConfigurationId: configId,
      conversationDate: row.cat_conversationdate
        ? new Date(row.cat_conversationdate).toISOString()
        : new Date().toISOString(),
      // PBI parity: `https://<env>/main.aspx?pagetype=entityrecord&etn=cat_copilotkpi&id=<id>`.
      // Falls back to `undefined` when the MDA org URL is unknown so the
      // UI renders an em-dash instead of a broken hash route.
      kpiUrl: buildKpiUrl(row.cat_copilotkpiid),
      globalOutcome: outcomeFromCode(row.cat_globaloutcomecode),
    };
  }

  // -------------------------------------------------------------------------

  async listConversations(scope: PluginScope): Promise<PluginResult<ConversationRow>> {
    // Conversations grid only renders metadata — skip the heavy JSON columns
    // so the per-conversation list loads fast even on tenants with 100K+
    // rows. (Other tabs still use `getBatch` because they parse JSON.)
    const { rows, agentLookup, truncated } = await this.getMetadataBatch(scope);
    const out = rows.map((r) =>
      // PBI parity: use the canonical MDA record URL so the KPI URL
      // column matches what the PBI report renders. Returns `undefined`
      // when MDA context is missing — the grid then shows an em-dash.
      toConversationRow(r, agentLookup, buildKpiUrl(r.cat_copilotkpiid))
    );
    return { rows: out, isMock: false, truncated };
  }

  async listIntentCandidates(scope: PluginScope): Promise<PluginResult<IntentCandidateRow>> {
    // Sparse column: only conversations with at least one ambiguous
    // utterance event populate `cat_ambiguousutterances`. Most parent rows
    // are empty, so we use the column-filtered fetch to mirror PBI parity.
    const { rows, agentLookup, truncated } = await this.getSparseBatch(
      scope,
      "cat_ambiguousutterances",
    );
    const out: IntentCandidateRow[] = [];
    for (const r of rows) {
      const ctx = this.contextFor(r, agentLookup);
      out.push(...parseAmbiguousUtterances(r.cat_ambiguousutterances, ctx));
    }
    return { rows: out, isMock: false, truncated };
  }

  async listTraversedComponents(scope: PluginScope): Promise<PluginResult<TraversedComponentRow>> {
    const [{ rows, agentLookup, truncated }, { lookup: componentLookup }] = await Promise.all([
      this.getBatch(scope),
      this.getComponentLookup(),
    ]);
    const out: TraversedComponentRow[] = [];
    for (const r of rows) {
      const ctx = this.contextFor(r, agentLookup);
      // PBI's "Triggers and topics" pivot pulls the Outcome column from a
      // SEPARATE `Session Details` table joined to traversed components by
      // Session ID. Mirror that join: build a sessionId → outcome map from
      // `cat_sessionsdetails` on this same parent row, then pass it into
      // the parser so each traversed-component row resolves its outcome
      // from the parent session (instead of defaulting to "Unengaged" /
      // "None" which made every row collapse into the wrong column).
      const sessionOutcomes = parseSessionOutcomes(r.cat_sessionsdetails);
      out.push(
        ...parseTraversedComponents(
          r.cat_traversedcomponents,
          ctx,
          sessionOutcomes,
          // Resolve the GUID-shaped componentId on each event to its
          // friendly topic / component name. Mirrors PBI's join from
          // Traversed Components → Components.Name.
          componentLookup,
        ),
      );
    }
    return { rows: out, isMock: false, truncated };
  }

  async listUnrecognizedUtterances(scope: PluginScope): Promise<PluginResult<UnrecognizedUtteranceRow>> {
    // Sparse column: only conversations that fell through to unrecognized
    // intent populate `cat_unrecognizedutterances`. Column-filtered fetch
    // ensures we see them even when the unfiltered most-recent slice
    // contains zero populated rows.
    const { rows, agentLookup, truncated } = await this.getSparseBatch(
      scope,
      "cat_unrecognizedutterances",
    );
    const out: UnrecognizedUtteranceRow[] = [];
    for (const r of rows) {
      const ctx = this.contextFor(r, agentLookup);
      // PBI's table binds Outcome from `Session Details.Outcome` joined
      // by session ID -- parse the per-row session details first so the
      // outcome resolves from the parent session, not a default bucket.
      const sessionOutcomes = parseSessionOutcomes(r.cat_sessionsdetails);
      out.push(
        ...parseUnrecognizedUtterances(
          r.cat_unrecognizedutterances,
          ctx,
          sessionOutcomes,
        ),
      );
    }
    return { rows: out, isMock: false, truncated };
  }

  async listGenerativeAnswers(scope: PluginScope): Promise<PluginResult<GenerativeAnswerRow>> {
    const { rows, agentLookup, truncated } = await this.getBatch(scope);
    const out: GenerativeAnswerRow[] = [];
    for (const r of rows) {
      const ctx = this.contextFor(r, agentLookup);
      // PBI's Generative Answers table binds Outcome from
      // `Session Details.Outcome` joined by session ID. Parse per-row
      // session outcomes so each generative-answer row resolves its
      // outcome from the parent session map (and falls back to the
      // parent conversation's globalOutcome / blank) rather than the
      // synthetic "Unengaged" default that produced bogus rows the PBI
      // report never shows.
      const sessionOutcomes = parseSessionOutcomes(r.cat_sessionsdetails);
      out.push(
        ...parseGenerativeAnswers(
          r.cat_generativeanswers,
          ctx,
          sessionOutcomes,
        ),
      );
    }
    return { rows: out, isMock: false, truncated };
  }

  async listFeedback(scope: PluginScope): Promise<PluginResult<FeedbackRow>> {
    // Sparse column: only conversations where the user gave a thumb
    // up/down (or wrote a comment) populate `cat_feedbackdetails`. Use the
    // column-filtered fetch so the Feedback tab always surfaces real data
    // when any exists in scope -- this is the parity fix that makes us
    // behave like the PBI report (which loads every populated row).
    const { rows, agentLookup, truncated } = await this.getSparseBatch(
      scope,
      "cat_feedbackdetails",
    );
    const out: FeedbackRow[] = [];
    for (const r of rows) {
      const ctx = this.contextFor(r, agentLookup);
      // PBI's Feedback table binds Outcome from `Session Details.Outcome`
      // joined by session ID -- parse the per-row session details so the
      // outcome resolves correctly (parent session > parent conversation >
      // blank) rather than defaulting every blank row to "Unengaged".
      const sessionOutcomes = parseSessionOutcomes(r.cat_sessionsdetails);
      out.push(
        ...parseFeedback(r.cat_feedbackdetails, ctx, sessionOutcomes),
      );
    }
    return { rows: out, isMock: false, truncated };
  }

  async listUserPrompts(scope: PluginScope): Promise<PluginResult<UserPromptRow>> {
    const { rows, agentLookup, truncated } = await this.getBatch(scope);
    const out: UserPromptRow[] = [];
    for (const r of rows) {
      const ctx = this.contextFor(r, agentLookup);
      out.push(...parseUserPrompts(r.cat_userprompts, ctx));
    }
    return { rows: out, isMock: false, truncated };
  }

  async listToolExecutions(scope: PluginScope): Promise<PluginResult<ToolExecutionRow>> {
    // cat_toolexecutions ships with every cat_copilotkpi row in scope —
    // many rows have an empty array (`[]`) when the conversation never
    // invoked a tool, but enough rows contain real tool calls that we
    // reuse the shared batch (same pattern as Generative Answers / User
    // Prompts) instead of an extra sparse-column fetch. The parser drops
    // empty arrays for free.
    const { rows, agentLookup, truncated } = await this.getBatch(scope);
    const out: ToolExecutionRow[] = [];
    for (const r of rows) {
      const ctx = this.contextFor(r, agentLookup);
      out.push(...parseToolExecutions(r.cat_toolexecutions, ctx));
    }
    return { rows: out, isMock: false, truncated };
  }

  async listKnowledgeSources(scope: PluginScope): Promise<PluginResult<KnowledgeSourceRow>> {
    const { rows, truncated, getKnowledgeSources } = await this.getBatch(scope);
    const agg = new Map<string, KnowledgeSourceRow>();
    // Merge per source-name across all conversations. Uses the per-batch
    // parse cache so each row's JSON is parsed at most once across all
    // three Knowledge Files queries.
    for (const r of rows) {
      for (const k of getKnowledgeSources(r)) {
        const cur = agg.get(k.knowledgeSourceName) ?? {
          knowledgeSourceName: k.knowledgeSourceName,
          knowledgeSourceType: "",
          availableAppearances: 0,
          usedAppearances: 0,
          citations: 0,
          notCitedAppearances: 0,
        };
        // First non-empty type wins; "File" wins over any other later
        // value so a single mis-tagged event can't demote a file-name
        // to non-File at the cross-conversation aggregation level.
        if (k.knowledgeSourceType && (!cur.knowledgeSourceType || /^file$/i.test(k.knowledgeSourceType))) {
          cur.knowledgeSourceType = k.knowledgeSourceType;
        }
        cur.availableAppearances += k.availableAppearances;
        cur.usedAppearances += k.usedAppearances;
        cur.citations += k.citations;
        cur.notCitedAppearances += k.notCitedAppearances;
        agg.set(k.knowledgeSourceName, cur);
      }
    }
    // Sort by citations desc, then alphabetically asc for a deterministic
    // top-N. PBI's "Top 5" pie collapses to the same order when many
    // files share a tied citation count.
    const out = Array.from(agg.values()).sort(
      (a, b) =>
        b.citations - a.citations ||
        a.knowledgeSourceName.localeCompare(b.knowledgeSourceName),
    );
    return { rows: out, isMock: false, truncated };
  }

  async listNotCitedKnowledgeFiles(scope: PluginScope): Promise<PluginResult<NotCitedKnowledgeFileRow>> {
    const { rows, agentLookup, truncated, getKnowledgeSources } = await this.getBatch(scope);
    const agg = new Map<string, NotCitedKnowledgeFileRow>();
    for (const r of rows) {
      const agent =
        agentLookup(r._cat_copilotconfigurationid_value) ||
        r.cat_copilotconfigurationidname ||
        "Unknown agent";
      for (const s of getKnowledgeSources(r)) {
        if (s.notCitedAppearances <= 0) continue;
        const key = `${s.knowledgeSourceName}|${agent}`;
        const cur = agg.get(key) ?? {
          fileName: s.knowledgeSourceName,
          appearances: 0,
          agent,
        };
        cur.appearances += s.notCitedAppearances;
        agg.set(key, cur);
      }
    }
    // Sort by appearances desc, then alphabetically asc on file name so
    // PBI's tie-break (long list of files at 25 appearances each) maps
    // to a deterministic top-N here.
    const out = Array.from(agg.values()).sort(
      (a, b) =>
        b.appearances - a.appearances ||
        a.fileName.localeCompare(b.fileName),
    );
    return { rows: out, isMock: false, truncated };
  }

  async listActiveKnowledgeByAgent(scope: PluginScope): Promise<PluginResult<ActiveKnowledgeByAgentRow>> {
    const { rows, agentLookup, truncated, getKnowledgeSources } = await this.getBatch(scope);
    // For each agent we keep two distinct-file sets that mirror PBI's
    // measures (`_Measures.Active Knowledge Files` and
    // `_Measures.Cited Knowledge Files`):
    //   • active → every distinct file the agent USED at least once
    //     (any per-file event with Used = true → usedAppearances > 0)
    //   • cited  → every distinct file explicitly CITED at least once
    //     (any per-file event with Cited = true → citations > 0)
    //
    // Cited is NOT enforced to be a subset of active — the underlying
    // booleans are independent on the source, and PBI mirrors that.
    const perAgent = new Map<string, { active: Set<string>; cited: Set<string> }>();
    for (const r of rows) {
      const agent =
        agentLookup(r._cat_copilotconfigurationid_value) ||
        r.cat_copilotconfigurationidname ||
        "Unknown agent";
      const buckets = perAgent.get(agent) ?? {
        active: new Set<string>(),
        cited: new Set<string>(),
      };
      for (const s of getKnowledgeSources(r)) {
        if (s.usedAppearances > 0) buckets.active.add(s.knowledgeSourceName);
        if (s.citations > 0) buckets.cited.add(s.knowledgeSourceName);
      }
      perAgent.set(agent, buckets);
    }
    const out: ActiveKnowledgeByAgentRow[] = Array.from(perAgent.entries())
      .map(([agent, b]) => ({
        agent,
        activeFiles: b.active.size,
        citedFiles: b.cited.size,
      }))
      .sort((a, b) => b.activeFiles - a.activeFiles);
    return { rows: out, isMock: false, truncated };
  }

  async listTrackedVariables(scope: PluginScope): Promise<PluginResult<TrackedVariableRow>> {
    // Honour the selected date range AND agent filter — Tracked Variables
    // is a regular per-scope tab in PBI ("Conversation KPIs.Date Only"
    // slicer on the Summary page wires straight into the tableEx). Earlier
    // we used `getSparseBatchAllTime` because the column is extremely
    // sparse in dev tenants and date-filtering routinely emptied the
    // grid, but that behavior diverges from PBI. Users have now asked
    // explicitly for the date filter to apply.
    const batch = await this.getSparseBatch(scope, "cat_trackedvariables");
    const { rows, agentLookup, truncated } = batch;
    const out: TrackedVariableRow[] = [];
    let nonEmptyPayloadCount = 0;
    const samplePayloads: string[] = [];
    for (const r of rows) {
      const raw = r.cat_trackedvariables;
      if (raw != null && String(raw).trim() !== "") {
        nonEmptyPayloadCount++;
        // Dev builds only: keep a few payload previews for the console log.
        if (IS_DEV_BUILD && samplePayloads.length < 3) {
          const preview = String(raw).slice(0, 200);
          if (!samplePayloads.includes(preview)) samplePayloads.push(preview);
        }
      }
      const ctx = this.contextFor(r, agentLookup);
      out.push(...parseTrackedVariables(raw, ctx));
    }
    // Dedupe by (conversationId, name, value). Tracked-variable payloads
    // routinely repeat the same record across paginated rows (the same
    // variable can be emitted multiple times within a single conversation
    // session, and the all-time scan visits the same conversation under
    // multiple paginated buckets), which made the grid show duplicate
    // rows. PBI doesn't dedupe explicitly but its tableEx visual
    // collapses identical rows for free; we replicate that here so the
    // user sees one row per distinct (conversation, name, value) triple.
    const seen = new Set<string>();
    const deduped: TrackedVariableRow[] = [];
    let duplicateCount = 0;
    for (const r of out) {
      const key = `${r.conversationId}\u0001${r.name}\u0001${r.value}`;
      if (seen.has(key)) {
        duplicateCount++;
        continue;
      }
      seen.add(key);
      deduped.push(r);
    }
    // PBI parity: the Tracked Variables table has no explicit sort
    // definition, so it
    // falls back to PBI's default for tableEx — case-insensitive
    // ascending on the leftmost column, here `Conversation KPIs.
    // Conversation ID`. Tie-breakers on Name then Value keep rows for
    // the same conversation grouped and stable across refreshes.
    // Without this sort the rows came out in fetch order (most-recent
    // conversation first, because `paginatedFetchAll` requests
    // `cat_conversationdate desc`), which is the opposite of PBI.
    deduped.sort((a, b) => {
      const c1 = a.conversationId.localeCompare(b.conversationId, undefined, {
        sensitivity: "base",
      });
      if (c1 !== 0) return c1;
      const c2 = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      if (c2 !== 0) return c2;
      return a.value.localeCompare(b.value, undefined, { sensitivity: "base" });
    });
    devInfo(
      `[ConversationKPIs] listTrackedVariables (scoped): fetched=${rows.length} nonEmptyPayloads=${nonEmptyPayloadCount} parsed=${out.length} deduped=${deduped.length} (${duplicateCount} duplicates removed) truncated=${truncated}`,
    );
    if (samplePayloads.length) {
      devInfo(
        "[ConversationKPIs] listTrackedVariables sample raw payloads:",
        samplePayloads,
      );
    }
    return { rows: deduped, isMock: false, truncated };
  }

  async listComponentsPerformance(scope: PluginScope): Promise<PluginResult<ComponentsPerformanceRow>> {
    const [
      { rows, agentLookup, truncated },
      { nameUniverse, map: baseMap, agentToSurvivingCfgId },
    ] = await Promise.all([
      this.getBatch(scope),
      this.getComponentLookup(),
    ]);
    // PBI parity workaround: the Code App runs the cat_copilotconfigurations
    // OData query under the END USER's identity, which is often row-level
    // security-trimmed to a small subset of all configurations in the
    // tenant. PBI's dataset refresh runs as a service account that sees
    // every config. AgentConfigService.getComponentNameMap synthesises
    // `${cfgId}-cs` / `${cfgId}-ui` rows for the RLS-visible deduped
    // configs (PBI parity — ONE surviving cfgId per agent), but agents
    // whose configs are fully RLS-blocked have NO base-map coverage.
    // Without augmentation those agents' events miss the synth lookup
    // and dump into the blank-topic row.
    //
    // Mitigation: for agents NOT in `agentToSurvivingCfgId` (the base
    // map's agent set), bootstrap a synth row using the smallest cfgId
    // observed on KPI rows for that agent (matches PBI's
    // `Table.Distinct` first-wins behavior — lexicographic sort =
    // OData primary-key ASC). Agents that ARE in the base map already
    // have PBI's pick — augmenting them would double-cover and inflate
    // Conv Start (the previous bug).
    //
    // Events keyed by `cat_copilotid` (agent ID, on cat_copilotkpis
    // rows). Events without an agent ID are keyed as their own bucket
    // so each gets a synth row — best-effort PBI-ish behavior since
    // PBI's M can't dedupe without an agent ID either.
    const agentToCfgIds = new Map<string, Set<string>>();
    let rowsWithCfgId = 0;
    let rowsWithoutAgent = 0;
    for (const r of rows) {
      const cfgRaw = (r as { _cat_copilotconfigurationid_value?: unknown })
        ._cat_copilotconfigurationid_value;
      if (typeof cfgRaw !== "string" || cfgRaw === "") continue;
      const cfgId = cfgRaw.replace(/[{}]/g, "").trim().toLowerCase();
      if (!cfgId) continue;
      rowsWithCfgId += 1;
      const agentRaw = (r as { cat_copilotid?: unknown }).cat_copilotid;
      const hasAgent = typeof agentRaw === "string" && agentRaw.length > 0;
      const agentKey = hasAgent
        ? (agentRaw as string).replace(/[{}]/g, "").trim().toLowerCase()
        : `__noagent_${cfgId}`;
      if (!hasAgent) rowsWithoutAgent += 1;
      let set = agentToCfgIds.get(agentKey);
      if (!set) {
        set = new Set<string>();
        agentToCfgIds.set(agentKey, set);
      }
      set.add(cfgId);
    }
    const augmentedMap = new Map<string, string>(baseMap);
    let augmentedCs = 0;
    let augmentedUi = 0;
    let skippedAgentsAlreadyCovered = 0;
    let droppedAsNonSurviving = 0;
    for (const [agentKey, cfgSet] of agentToCfgIds) {
      if (agentToSurvivingCfgId.has(agentKey)) {
        // Base map already has PBI's pick for this agent. Do NOT
        // augment — doing so would double-cover and inflate Conv Start
        // for events under non-surviving cfgIds (older config
        // versions). Those events SHOULD miss the lookup and surface
        // as blank-topic per PBI.
        skippedAgentsAlreadyCovered += 1;
        continue;
      }
      // PBI's Table.Distinct keeps the first row in OData iteration
      // order (primary-key ASC). Sort lexicographically and pick the
      // first.
      const sorted = [...cfgSet].sort();
      const surviving = sorted[0];
      droppedAsNonSurviving += sorted.length - 1;
      const csKey = `${surviving}-cs`;
      const uiKey = `${surviving}-ui`;
      if (!augmentedMap.has(csKey)) {
        augmentedMap.set(csKey, "Conversation Start");
        augmentedCs += 1;
      }
      if (!augmentedMap.has(uiKey)) {
        augmentedMap.set(uiKey, "Unrecognized Intent");
        augmentedUi += 1;
      }
    }
    const componentLookup = (componentId: string): string =>
      componentId ? augmentedMap.get(componentId.toLowerCase()) ?? "" : "";
    devInfo(
      `[ConversationKPIs] RRD synth-augment from KPI batch: base map=${baseMap.size}, augmented map=${augmentedMap.size} (+${augmentedCs} -cs, +${augmentedUi} -ui synth rows). ${rowsWithCfgId} rows with cfgId, ${rowsWithoutAgent} without agent ID, ${agentToCfgIds.size} unique agents in events, ${agentToSurvivingCfgId.size} agents already covered by base map, ${skippedAgentsAlreadyCovered} agents skipped (PBI parity), ${droppedAsNonSurviving} non-surviving cfgIds dropped per agent.`,
    );
    // PBI parity for the "Resolution Rate Drivers" visual on the
    // Conversation KPIs Summary page. The DAX measures (extracted from
    // the public Conversation KPIs.pbit Model schema, table `_Measures`)
    // are:
    //
    //   Sessions        = DISTINCTCOUNT('Session Details'[Session ID]) + 0
    //   Resolution Rate = DIVIDE(
    //                       COUNTROWS(FILTER('Session Details',
    //                           'Session Details'[Outcome] = "Resolved")),
    //                       [Sessions]) + 0
    //   Escalation Rate = DIVIDE(
    //                       COUNTROWS(FILTER('Session Details',
    //                           'Session Details'[Outcome] = "Escalated")),
    //                       [Sessions]) + 0
    //   CSAT            = AVERAGEX(FILTER('Session Details',
    //                           NOT(ISBLANK('Session Details'[CSAT]))),
    //                       'Session Details'[CSAT]) + 0
    //
    // The trailing `+ 0` on every measure is the critical detail: it
    // forces the measure to return 0 (not BLANK) for topics that have
    // no sessions in scope, which makes the PBI table show a row for
    // EVERY `Components.Name` value (including untouched topics). We
    // replicate that by seeding `out` with one row per name from the
    // Components lookup BEFORE folding in the traversed-component
    // aggregates. The user reported "lot of rows are missing in
    // compare to Power BI" because the previous implementation only
    // emitted topics that had at least one traversed event.
    //
    // The Topic column binds to `Components.Name` and the model uses
    // bidirectional relationships:
    //   Traversed Components.Component ID  <-> Components.Component ID
    //   Traversed Components.Session ID    <-> Session Details.Session ID
    //   Session Details.Conversation KPI ID <-> Conversation KPIs.Conversation KPI ID
    //
    // So slicing by Components.Name propagates BACK through Traversed
    // Components to Session Details, restricting `[Sessions]` to the
    // distinct sessions that traversed that topic. Outcome and CSAT come
    // from `Session Details`, NOT from the parent conversation row's
    // cat_globaloutcomecode / cat_csat (we used those previously, which
    // overcounted multi-session conversations and ignored per-session
    // outcomes).
    //
    // Implementation:
    //   1. For every cat_copilotkpis row, parse `cat_sessionsdetails`
    //      and index sessionId -> { outcome, csat } (PBI `Session
    //      Details`).
    //   2. Parse `cat_traversedcomponents` to get (sessionId,
    //      componentName) pairs (PBI `Traversed Components` joined to
    //      `Components.Name`).
    //   3. For every (topic, session) pair, add the session to the
    //      topic's distinct-session set.
    //   4. Aggregate per topic: Sessions = |set|, Resolved/Escalated =
    //      count of sessions in set whose outcome matches, CSAT = AVG
    //      of csat across sessions in set whose csat is not null.
    //   5. Backfill every Components.Name from the lookup universe
    //      that wasn't seen in (2-4) with 0/0%/0%/0 — the `+ 0` parity.
    interface SessionMeta {
      // PBI parity: `Resolution Rate` and `Escalation Rate` are
      // `COUNTROWS(FILTER('Session Details', [Outcome] = "..."))` —
      // they count Session Details ROWS, not distinct sessions. `CSAT`
      // is `AVERAGEX('Session Details', [CSAT])` — it averages across
      // every non-blank row. A single session that surfaces multiple
      // times in `cat_sessionsdetails` (re-runs, multi-engagement
      // sessions, replays) therefore contributes its row count and
      // CSAT values multiple times to those measures, while still
      // counting as 1 to `Sessions = DISTINCTCOUNT([Session ID])`.
      //
      // `outcomes` here is the RAW post-HandOff-replacement string
      // (NOT our normalised `GlobalOutcome` enum). PBI's Session
      // Details M only does ONE Outcome transform (`Table.ReplaceValue
      // (..., "HandOff", "Escalated", Replacer.ReplaceText, {"Outcome"})`)
      // and the RRD measures compare with literal string equality
      // (`[Outcome] = "Resolved"` / `[Outcome] = "Escalated"`). Using
      // the normalised `GlobalOutcome` here lets our `asOutcomeOrNull`
      // substring matcher (`escalat`, `resolv`, `handoff`, etc.)
      // bucket non-canonical Outcome values into Escalated/Resolved
      // that PBI would have left under their literal labels. Storing
      // the raw string ensures we count exactly what PBI counts.
      outcomes: string[];
      csats: number[];
    }
    // Keys in `sessionMeta` and `topicSessions` are ALWAYS stored
    // lowercased to mirror PBI's tabular model which dedupes string
    // columns case-insensitively. Without this normalisation we
    // observed slightly higher session counts in the app vs PBI when
    // the same logical sessionId surfaced in different casings across
    // the `cat_sessionsdetails` and `cat_traversedcomponents` blobs.
    const sessionMeta = new Map<string, SessionMeta>();
    const topicSessions = new Map<string, Set<string>>();
    const topicLabels = new Map<string, string>();
    // Dev builds only: per-event diagnostic ring exposed on
    // `window.__cskDebug.rrd` so the browser dev console can
    // reverse-engineer any per-topic discrepancy vs the PBI dashboard.
    const debugEvents: Array<{
      conversationId: string;
      agentConfigurationId: string;
      sessionId: string;
      componentName: string;
      componentId: string;
      trigger: string;
    }> = [];
    for (const r of rows) {
      const ctx = this.contextFor(r, agentLookup);
      // (1) Build per-session outcome + CSAT (PBI's `Session Details`
      // table). We use `d.outcomeRaw` (NOT the normalised `d.outcome`
      // GlobalOutcome enum) and apply ONLY the literal
      // "HandOff" → "Escalated" replacement that PBI's M does. The
      // RRD DAX measures use literal string equality against this
      // post-replacement value, so any other normalisation would
      // drift our counts away from PBI on non-canonical Outcome
      // values. Append every row — PBI's COUNTROWS / AVERAGEX iterate
      // per-row, not per distinct session.
      const details = parseSessionDetails(r.cat_sessionsdetails);
      for (const d of details) {
        if (!d.sessionId) continue;
        const key = d.sessionId.toLowerCase();
        let meta = sessionMeta.get(key);
        if (!meta) {
          meta = { outcomes: [], csats: [] };
          sessionMeta.set(key, meta);
        }
        const outcomeForPbi =
          d.outcomeRaw === "HandOff" ? "Escalated" : d.outcomeRaw;
        meta.outcomes.push(outcomeForPbi);
        if (d.csat !== null && Number.isFinite(d.csat)) {
          meta.csats.push(d.csat);
        }
      }
      // (2,3) Bucket each traversed-component event by topic and stash
      // its Session ID so we can DISTINCTCOUNT later. We pass the
      // session-outcomes map only to satisfy the parser signature -
      // the outcome on the returned row is not used here (we look it
      // up by sessionId against `sessionMeta` so we use the rich
      // CSAT-bearing per-session record, not just outcome).
      const sessionOutcomesForParser = parseSessionOutcomes(r.cat_sessionsdetails);
      const comps = parseTraversedComponents(
        r.cat_traversedcomponents,
        ctx,
        sessionOutcomesForParser,
        componentLookup,
        // PBI parity: Resolution Rate Drivers binds Topic strictly to
        // `Components.Name`. Disable the parser's friendly fallbacks so
        // lookup-miss events stay blank instead of being relabeled to
        // "Conversation Start" / "Unrecognized Intent" / "Unknown
        // topic" — which previously inflated those rows and hid the
        // blank-topic row that PBI surfaces.
        { strictName: true },
      );
      for (const c of comps) {
        if (!c.sessionId) continue;
        // PBI's engine compares text case-insensitively and ignores
        // trailing spaces, so "Sign in" / "Sign in " / "sign in" are one
        // topic row there. Group the same way (first-seen label wins).
        const key = topicKey(c.componentName);
        if (!topicLabels.has(key)) topicLabels.set(key, c.componentName.trimEnd());
        let set = topicSessions.get(key);
        if (!set) {
          set = new Set<string>();
          topicSessions.set(key, set);
        }
        set.add(c.sessionId.toLowerCase());
        if (IS_DEV_BUILD) {
          debugEvents.push({
            conversationId: ctx.conversationId ?? "",
            agentConfigurationId: ctx.agentConfigurationId ?? "",
            sessionId: c.sessionId.toLowerCase(),
            componentName: c.componentName,
            componentId: c.componentId ?? "",
            trigger: c.trigger ?? "",
          });
        }
      }
    }
    // (4) Aggregate per topic that was actually traversed in scope.
    // CRITICAL PBI parity: PBI's `Sessions = DISTINCTCOUNT('Session
    // Details'[Session ID])` only counts session IDs that exist in
    // `Session Details`. Traversed-component events whose sessionId
    // is missing from `cat_sessionsdetails` (either because the JSON
    // payload had no sessionId field and `parseTraversedComponents`
    // synthesised a `${conversationId}-${i}` placeholder, or because
    // the session row was filtered out upstream) do NOT contribute to
    // PBI's count. We mirror that by skipping any sid without a
    // matching `sessionMeta` entry. Previously we used `sidSet.size`
    // as the denominator which inflated counts by a handful of rows
    // per topic vs PBI.
    const out: ComponentsPerformanceRow[] = [];
    const seen = new Set<string>();
    for (const [key, sidSet] of topicSessions) {
      seen.add(key);
      const componentName = topicLabels.get(key) ?? key;
      let sessions = 0;
      let resolved = 0;
      let escalated = 0;
      let csatSum = 0;
      let csatCount = 0;
      for (const sid of sidSet) {
        const meta = sessionMeta.get(sid);
        if (!meta) continue; // PBI: not in Session Details -> not counted.
        // Sessions = DISTINCTCOUNT([Session ID]) — count each distinct
        // session once regardless of how many Session Details rows it
        // has.
        sessions += 1;
        // Resolved / Escalated = COUNTROWS(FILTER('Session Details',
        // [Outcome] = "...")) — count per-row, so a session with two
        // Resolved rows contributes 2 to `resolved`.
        for (const o of meta.outcomes) {
          if (o === "Resolved") resolved += 1;
          else if (o === "Escalated") escalated += 1;
        }
        // CSAT = AVERAGEX('Session Details', [CSAT]) over non-blank
        // rows — average per-row, so a session with two non-blank
        // CSAT rows contributes both to the average pool.
        for (const c of meta.csats) {
          csatSum += c;
          csatCount += 1;
        }
      }
      out.push({
        componentName,
        sessions,
        resolutionRate: sessions ? resolved / sessions : 0,
        escalationRate: sessions ? escalated / sessions : 0,
        csat: csatCount ? csatSum / csatCount : 0,
      });
    }
    // (5) Backfill untouched Components.Name rows with zeros. PBI's
    // `+ 0` makes the measure non-blank for every name in the
    // Components table, so the visual shows a row per topic — even
    // ones with no sessions in scope. Skip names that were already
    // emitted above. The order is preserved by inserting AFTER the
    // sort below (untouched rows naturally appear at the bottom
    // because sessions = 0 sorts last).
    let backfilled = 0;
    for (const name of nameUniverse) {
      // PBI parity: blank `Components.Name` values DO surface as a
      // blank-topic row in PBI's `Resolution Rate Drivers` visual, so
      // only skip names we have already emitted from the aggregation
      // above (the previous `!name` guard incorrectly hid blank-topic
      // backfill rows).
      const key = topicKey(name);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        componentName: name.trimEnd(),
        sessions: 0,
        resolutionRate: 0,
        escalationRate: 0,
        csat: 0,
      });
      backfilled += 1;
    }
    // PBI parity: the visual sorts by Sessions desc with an
    // alphabetic tiebreak on Topic (case-insensitive). Without the
    // tiebreak two topics with identical session counts can appear in
    // different orders between app refreshes (Map iteration order is
    // insertion-order in JS, which depends on which conversation row
    // we processed first), causing spurious row-order diffs vs PBI.
    out.sort((a, b) => {
      const d = b.sessions - a.sessions;
      if (d !== 0) return d;
      return a.componentName.localeCompare(b.componentName, undefined, {
        sensitivity: "base",
      });
    });

    // Diagnostic: scan the aggregated rows for UUID-shaped names — they
    // mean the Components-table lookup missed for some component IDs.
    // With the current parser these should never appear ("Unknown topic"
    // is substituted), but we surface them anyway to help the user
    // detect data-quality issues without needing Dataverse access. Cap
    // at 25 entries to keep the log readable.
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const guidNames = out
      .map((r) => r.componentName)
      .filter((n) => uuidRe.test(n.trim()));
    if (guidNames.length > 0) {
      devWarn(
        `[ConversationKPIs] Resolution Rate Drivers: ${guidNames.length} aggregated row(s) still carry a raw UUID as Topic — these componentIds were NOT found in the Components lookup. First ${Math.min(25, guidNames.length)}:`,
        guidNames.slice(0, 25),
      );
    }
    devInfo(
      `[ConversationKPIs] Resolution Rate Drivers: emitted ${out.length} rows (${seen.size} touched in scope, ${backfilled} backfilled from Components universe of ${nameUniverse.size}).`,
    );
    // Expose the per-event ring on `window.__cskDebug.rrd` so we can
    // verify any per-topic discrepancy against the live PBI dashboard
    // from the browser dev console without redeploying. The histogram
    // groups by attributed `componentName` (empty string surfaces as
    // "(blank)") for a quick comparison with the visual's row counts.
    try {
      if (IS_DEV_BUILD && typeof window !== "undefined") {
        const w = window as unknown as {
          __cskDebug?: Record<string, unknown>;
        };
        const debug = w.__cskDebug ?? {};
        const sessionHistogram: Record<string, number> = {};
        const byTopic = new Map<string, Set<string>>();
        for (const e of debugEvents) {
          const key = e.componentName === "" ? "(blank)" : e.componentName;
          let s = byTopic.get(key);
          if (!s) {
            s = new Set<string>();
            byTopic.set(key, s);
          }
          s.add(e.sessionId);
        }
        for (const [k, s] of byTopic) sessionHistogram[k] = s.size;
        debug.rrd = {
          totalEvents: debugEvents.length,
          rows: out,
          events: debugEvents,
          sessionHistogram,
        };
        w.__cskDebug = debug;
        // Surface a compact per-topic distinct-session histogram in the
        // F12 console so PBI-vs-app parity can be eyeballed without
        // typing JSON.stringify(). Sorted desc by session count for
        // direct comparison with the visual which sorts the same way.
        // Stringified inline because Chrome collapses bare object
        // arguments to "Object" when the user copy-pastes the console
        // log into a chat — we need plain text.
        const sortedHist = Object.entries(sessionHistogram).sort(
          ([, a], [, b]) => b - a,
        );
        devInfo(
          `[ConversationKPIs] RRD per-topic distinct sessions (${debugEvents.length} events across ${byTopic.size} topics): ${JSON.stringify(Object.fromEntries(sortedHist))}`,
        );
        // Dump blank-topic events (lookup-miss) so we can reverse-
        // engineer the App-vs-PBI mismatch on the blank row. PBI's
        // Components table appears to resolve a handful of componentIds
        // that ours doesn't (most often re-attributing them to Greeting
        // / Adaptive Card). Sampling at most 25 keeps the log compact.
        const blankEvents = debugEvents.filter((e) => e.componentName === "");
        if (blankEvents.length > 0) {
          const sample = blankEvents.slice(0, 25).map((e) => ({
            conversationId: e.conversationId,
            agentConfigurationId: e.agentConfigurationId,
            sessionId: e.sessionId,
            componentId: e.componentId,
            trigger: e.trigger,
          }));
          devInfo(
            `[ConversationKPIs] RRD blank-topic events (${blankEvents.length} total, showing ${sample.length}): ${JSON.stringify(sample)}`,
          );
        }
      }
    } catch {
      /* ignore — diagnostic only */
    }
    return { rows: out, isMock: false, truncated };
  }

  async listUsersByDate(scope: PluginScope): Promise<PluginResult<UsersByDateRow>> {
    // Distinct-user-per-day count, derived from the cat_copilotkpis batch
    // already loaded for detail tabs (so this is free aside from the Set
    // bookkeeping). Mirrors the PBI semantic-model measure
    //   Users = DistinctCount(cat_copilotkpis[cat_userid]) per Date
    // with a fallback to cat_aadobjectid when cat_userid is null (matches
    // the PBI fallback chain).
    //
    // Caveat: when the scope contains more than COPILOT_KPI_MAX_ROWS rows
    // the per-day count is a lower bound for older days (we only see the
    // most-recent N rows). The SummaryTab surfaces the same truncation
    // banner via the conversations endpoint, so users already know.
    const { rows, truncated } = await this.getBatch(scope);
    const dayUsers = new Map<string, Set<string>>();
    for (const r of rows) {
      const rawDate = r.cat_conversationdate;
      if (!rawDate) continue;
      // Bucket by UTC calendar day so the series aligns with the PBI
      // x-axis (which uses the Conversation Date table's Date column).
      const day = new Date(rawDate).toISOString().slice(0, 10);
      const uid = r.cat_userid || r.cat_aadobjectid;
      if (!uid) continue;
      let set = dayUsers.get(day);
      if (!set) {
        set = new Set<string>();
        dayUsers.set(day, set);
      }
      set.add(uid);
    }
    const out: UsersByDateRow[] = Array.from(dayUsers.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, set]) => ({ date, users: set.size }));
    return { rows: out, isMock: false, truncated };
  }
}
