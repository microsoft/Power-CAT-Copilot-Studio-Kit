/**
 * AgentConfigService - Read-only projection of cat_copilotconfigurations
 * for the Agent slicer on the Conversation KPIs page.
 *
 * Includes only active configurations tagged with the "Conversation KPI"
 * type code (2), matching the existing Power BI report.
 */

import { Cat_copilotconfigurationsService } from "../../../generated/services/Cat_copilotconfigurationsService";
import type { Cat_copilotconfigurations } from "../../../generated/models/Cat_copilotconfigurationsModel";
import type { AgentConfiguration } from "../contracts/types";
import { paginatedFetchAll } from "./paginatedFetchAll";
import { setKpiUrlOrgUrl } from "./kpiUrlBuilder";
import { IS_DEV_BUILD, devInfo } from "../utils/devLog";

const SELECT: string[] = [
  "cat_copilotconfigurationid",
  "cat_name",
  "cat_agentname",
  "cat_copilotid",
  "cat_configurationtypescodes",
  // `cat_dataverseurl` is the environment URL each agent configuration
  // belongs to (e.g. `https://contoso.crm.dynamics.com`).
  // PBI uses this exact column for its `EnvironmentURL` parameter that
  // feeds the per-row `KPI URL` measure on `Conversation KPIs`. We pick
  // it up here so we can hydrate the in-app KPI URL builder even when
  // the Code App was launched outside the MDA shell (where
  // sessionStorage.mda_org_url would otherwise stay empty).
  "cat_dataverseurl",
  "statecode",
];

/**
 * Extended column projection used by `getComponentNameMap`. Adds the
 * `cat_copilotcomponents` JSON ntext column on top of the agent-slicer
 * projection so we can build a single componentId → displayName map
 * spanning every agent in scope. (Topics / components live as JSON
 * inside each Agent Configuration row, not as separate Dataverse rows.)
 */
const SELECT_WITH_COMPONENTS: string[] = [
  ...SELECT,
  "cat_copilotcomponents",
];

const CONVERSATION_KPI_CONFIG_FILTER =
  "statecode eq 0 and " +
  "Microsoft.Dynamics.CRM.ContainValues(" +
  "PropertyName='cat_configurationtypescodes',PropertyValues=['2'])";

function toAgentConfiguration(raw: Cat_copilotconfigurations): AgentConfiguration {
  return {
    cat_copilotconfigurationid: raw.cat_copilotconfigurationid,
    cat_name: raw.cat_name,
    cat_agentname: raw.cat_agentname,
    cat_copilotid: raw.cat_copilotid,
    cat_configurationtypescodes:
      raw.cat_configurationtypescodes != null
        ? String(raw.cat_configurationtypescodes)
        : undefined,
    statecode: raw.statecode != null ? Number(raw.statecode) : undefined,
  };
}

/**
 * Tolerant JSON parser used by `getComponentNameMap`. The
 * `cat_copilotcomponents` column is an OData-serialized JSON string in
 * production, but the SDK occasionally returns it pre-parsed as an array
 * (debug clients, mock data, certain runtime versions). Accept both, and
 * also accept object-wrapped variants like `{ components: [...] }`,
 * `{ value: [...] }`, `{ items: [...] }`, `{ data: [...] }` which appear
 * in some runtime payload shapes.
 */
function parseComponentsJson(raw: unknown): Array<Record<string, unknown>> {
  if (raw == null || raw === "") return [];
  if (Array.isArray(raw)) {
    return raw.filter(
      (v): v is Record<string, unknown> =>
        v !== null && typeof v === "object" && !Array.isArray(v),
    );
  }
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parseComponentsJson(parsed);
    } catch {
      return [];
    }
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    for (const key of ["components", "Components", "value", "items", "data", "topics", "Topics"]) {
      if (Array.isArray(obj[key])) return parseComponentsJson(obj[key]);
    }
  }
  return [];
}

/** Field name candidates for the component / topic id on a JSON entry. */
const COMPONENT_ID_KEYS: readonly string[] = [
  "botcomponentid",
  "botComponentId",
  "BotComponentId",
  "componentid",
  "componentId",
  "ComponentId",
  "id",
  "Id",
  "ID",
  "topicId",
  "topicid",
  "TopicId",
];

/** Field name candidates for the friendly display name on a JSON entry. */
const COMPONENT_NAME_KEYS: readonly string[] = [
  "name",
  "Name",
  "displayName",
  "DisplayName",
  "componentName",
  "ComponentName",
  "topicName",
  "TopicName",
  "topic",
  "Topic",
  "title",
  "Title",
  "friendlyName",
  "FriendlyName",
  "label",
  "Label",
];

function pickFromCandidates(
  item: Record<string, unknown>,
  keys: readonly string[],
): string {
  for (const k of keys) {
    const v = item[k];
    if (v != null && v !== "") return String(v);
  }
  return "";
}

export class AgentConfigService {
  /** Fetch active Conversation KPI configurations for the Agent slicer. */
  static async getActiveConfigs(): Promise<AgentConfiguration[]> {
    // PBI parity: only active configurations tagged with configuration
    // type 2 (Conversation KPIs) participate in the report. Loading every
    // active configuration exposes unrelated org agents in the slicer.
    const activeAll = await paginatedFetchAll<Cat_copilotconfigurations>(
      (opts) => Cat_copilotconfigurationsService.getAll(opts),
      {
        select: SELECT,
        filter: CONVERSATION_KPI_CONFIG_FILTER,
        orderBy: ["cat_copilotconfigurationid asc"],
      },
    );
    // Bootstrap the KPI URL builder with a fallback environment URL
    // sourced from any config's `cat_dataverseurl`. PBI's "KPI URL"
    // measure concatenates this column with the entity-record path, so
    // mirroring that here lets the KPI URL grid columns render real
    // Dataverse-record deep links even when the Code App was launched
    // outside the MDA shell (so `sessionStorage.mda_org_url` is empty).
    // We only set the cached URL when the session storage value is
    // missing — never override an explicit MDA-supplied org URL.
    try {
      const sessionVal = sessionStorage.getItem("mda_org_url");
      if (!sessionVal || !sessionVal.trim()) {
        const firstUrl = activeAll
          .map((c) => (c as { cat_dataverseurl?: string }).cat_dataverseurl)
          .find((v): v is string => !!v && v.trim().length > 0);
        if (firstUrl) setKpiUrlOrgUrl(firstUrl.trim());
      }
    } catch {
      /* sessionStorage may be unavailable */
    }
    // Group by display label (case-insensitive trim of
    // `cat_agentname ?? cat_name`) so the dropdown shows ONE entry per
    // human-recognized agent name, matching PBI's slicer which collapses
    // distinct cfg rows whose lookup FormattedValue resolves to the
    // same string. groupValue OR's the cfg-lookup ids of every active
    // sibling in the group, so picking the entry filters events for
    // every cfg version that contributes to that label. The
    // `agentScopeClause` builder in CopilotKpiService deliberately uses
    // ONLY cfg-lookup ids (NOT `cat_copilotid`) for that OR — PBI's
    // slicer filters strictly on the lookup FormattedValue, so ORing
    // cat_copilotid in would pull in events for sibling cfgs that
    // happen to share the same Copilot id but whose lookup
    // FormattedValue is different.
    type Group = {
      first: Cat_copilotconfigurations;
      copilotIds: string[];
      cfgIds: string[];
      seenCopilot: Set<string>;
      seenCfg: Set<string>;
    };
    const byLabel = new Map<string, Group>();

    for (const c of activeAll) {
      const label = ((c.cat_agentname ?? c.cat_name ?? "") as string)
        .toString()
        .trim();
      if (!label) continue;
      const labelKey = label.toLowerCase();
      let g = byLabel.get(labelKey);
      if (!g) {
        g = {
          first: c,
          copilotIds: [],
          cfgIds: [],
          seenCopilot: new Set<string>(),
          seenCfg: new Set<string>(),
        };
        byLabel.set(labelKey, g);
      }
      const copilotId = (c.cat_copilotid ?? "").toString().trim();
      if (copilotId) {
        const k = copilotId.toLowerCase();
        if (!g.seenCopilot.has(k)) {
          g.seenCopilot.add(k);
          g.copilotIds.push(copilotId);
        }
      }
      const cfgId = (c.cat_copilotconfigurationid ?? "").toString().trim();
      if (cfgId) {
        const k = cfgId.toLowerCase();
        if (!g.seenCfg.has(k)) {
          g.seenCfg.add(k);
          g.cfgIds.push(cfgId);
        }
      }
    }
    // UX-friendly alphabetical render order. Dedupe pick above used
    // PK-ASC for PBI parity; that order is meaningless to humans, so
    // sort the surviving groups by their display label before returning.
    const collator = new Intl.Collator(undefined, { sensitivity: "base" });
    const groups = Array.from(byLabel.values()).sort((a, b) =>
      collator.compare(
        (a.first.cat_agentname ?? a.first.cat_name ?? "").toString(),
        (b.first.cat_agentname ?? b.first.cat_name ?? "").toString(),
      ),
    );
    return groups.map((g) => {
      const base = toAgentConfiguration(g.first);
      const groupValue =
        g.copilotIds.length || g.cfgIds.length
          ? `g:${g.copilotIds.join(",")}|${g.cfgIds.join(",")}`
          : undefined;
      return { ...base, groupValue };
    });
  }

  /**
   * Builds a `componentId → displayName` map by parsing the
   * `cat_copilotcomponents` JSON column on Conversation-KPI agent
   * configurations. Mirrors the PBI semantic-model `Components` table
   * 1:1 — same OData filter, same dedupe steps, same JSON expansion —
   * so the topic / component names rendered on the "Resolution Rate
   * Drivers" visual match what PBI shows.
   *
   * PBI M (`Components.tmdl`, paraphrased):
   *
   *   Source = OData.Feed(... cat_copilotconfigurations
   *     ?$select=cat_copilotconfigurationid,cat_copilotcomponents,
   *              cat_copilotid,cat_name
   *     &$filter=cat_copilotcomponents ne null
   *        and statecode eq 0
   *        and ContainValues(cat_configurationtypescodes, ['2']))
   *   DistinctAgents = Table.Distinct(Source, {"cat_copilotid"})
   *   Parsed         = Json.Document each cat_copilotcomponents
   *   Expanded       = Expand record (botcomponentid, name, ...)
   *   Deduped        = Table.Distinct(_, {"Component ID"})
   *   AdditionalRows = Append `{configId}-ui` (Unrecognized Intent)
   *                  + `{configId}-cs` (Conversation Start) per cfg
   *
   * Why dedup by `cat_copilotid`: an agent can have multiple
   * Conversation-KPI configurations pointing at the same Copilot. PBI
   * keeps only ONE per agent so the same component id doesn't get
   * loaded twice with potentially divergent name strings. We mirror
   * that to stay parity-faithful.
   *
   * NOTE: an earlier revision intentionally widened this fetch (dropped
   * the type-code + statecode filter) hoping to recover topic names
   * for traversed-component ids the strict filter missed. That regressed
   * the dashboard by pulling KNOWLEDGE FILE entries (statecode=1 or
   * type-code=4 configs) into the dictionary so the visual ended up
   * showing file names like `01-attendance-policy.md` as topics. PBI
   * never does that, so we don't either. Any componentId not in this
   * (PBI-exact) dictionary will fall back to the raw GUID — matching
   * what PBI itself does when the join misses.
   *
   * Returns an empty Map on fetch failure — callers should treat the
   * lookup as best-effort.
   */
  static async getComponentNameMap(): Promise<{
    map: Map<string, string>;
    /**
     * For each agent (`cat_copilotid`) in the configs response, the
     * SURVIVING `cat_copilotconfigurationid` after PBI-style
     * `Table.Distinct(Source, {"cat_copilotid"})` dedupe. Used by the
     * RRD aggregator to know which agents already have synth coverage
     * via the base map vs which need event-cfgId-based augmentation.
     */
    agentToSurvivingCfgId: Map<string, string>;
  }> {
    // PBI-exact filter. The single-quote escape around '2' is required
    // because the OData ContainValues syntax expects a string array.
    const filter =
      `cat_copilotcomponents ne null and ${CONVERSATION_KPI_CONFIG_FILTER}`;
    let configs: Cat_copilotconfigurations[];
    try {
      configs = await paginatedFetchAll<Cat_copilotconfigurations>(
        (opts) => Cat_copilotconfigurationsService.getAll(opts),
        // PBI parity: PBI's OData URL has NO $orderby, so Dataverse
        // returns rows in primary-key (cat_copilotconfigurationid)
        // ASC order. PBI's downstream `Table.Distinct(Source,
        // {"cat_copilotid"})` then keeps the FIRST row per agent in
        // that order — i.e. the smallest cfgId per agent. Sorting by
        // `cat_name asc` here changes which cfgId wins the dedupe and
        // causes the base map's synth `${cfgId}-cs` rows to be keyed
        // on a DIFFERENT cfgId than PBI's, which is exactly the kind
        // of pick-mismatch that produces the Conversation Start over-
        // attribution we hit before (events under one cfg are
        // counted, events under the other are dropped to blank).
        { select: SELECT_WITH_COMPONENTS, filter, orderBy: ["cat_copilotconfigurationid asc"] }
      );
    } catch (err) {
       
      console.warn(
        "[ConversationKPIs] AgentConfigService.getComponentNameMap fetch failed:",
        err,
      );
      return { map: new Map<string, string>(), agentToSurvivingCfgId: new Map<string, string>() };
    }

    // Mirror PBI's `Table.Distinct(Source, {"cat_copilotid"})` step:
    // keep the FIRST config row per agent (input is ordered by
    // cat_copilotconfigurationid asc — PBI's default iteration order
    // when no $orderby is given — so we pick the smallest cfgId per
    // agent, matching PBI's surviving-cfg pick exactly). Configs
    // without a cat_copilotid still flow through under their own
    // bucket via the configurationid key so they aren't silently dropped.
    const dedupedByAgent: Cat_copilotconfigurations[] = [];
    const seenAgents = new Set<string>();
    // Track each agent's surviving cfgId so the RRD aggregator can
    // skip event-cfgId augmentation for agents already covered here.
    const agentToSurvivingCfgId = new Map<string, string>();
    for (const c of configs) {
      const agentKey = (c.cat_copilotid ?? c.cat_copilotconfigurationid ?? "")
        .toString()
        .toLowerCase();
      if (!agentKey || seenAgents.has(agentKey)) continue;
      seenAgents.add(agentKey);
      dedupedByAgent.push(c);
      const cfgId = (c.cat_copilotconfigurationid ?? "").toString().toLowerCase();
      if (cfgId) agentToSurvivingCfgId.set(agentKey, cfgId);
    }

    const map = new Map<string, string>();
    let totalParsed = 0;
    let idWithoutName = 0;
    const idlessSamples: Record<string, unknown>[] = [];
    // Treat UUID-shaped values as "no name" — sometimes the runtime
    // writes the bot-component id back into the `name` field, which
    // would surface as a raw GUID on the dashboard. Filter those out so
    // the lookup never returns a UUID as a "friendly" name.
    const UUID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    for (const c of dedupedByAgent) {
      const parsed = parseComponentsJson(c.cat_copilotcomponents);
      for (const item of parsed) {
        const id = pickFromCandidates(item, COMPONENT_ID_KEYS).toLowerCase();
        const rawName = pickFromCandidates(item, COMPONENT_NAME_KEYS);
        const name =
          rawName && !UUID_LIKE.test(rawName.trim()) ? rawName : "";
        if (id && name) {
          // `Table.Distinct(_, {"Component ID"})` in PBI keeps the FIRST
          // record per component id. We do the same with `if (!has)`.
          if (!map.has(id)) map.set(id, name);
          totalParsed += 1;
        } else if (id && !name) {
          idWithoutName += 1;
          if (idlessSamples.length < 3) idlessSamples.push(item);
        }
      }
    }
    // Synthesize the PBI-style `{cfgId}-cs` / `{cfgId}-ui` rows for
    // the per-agent-deduped subset ONLY — strict PBI parity. PBI's M
    // emits synth rows for `FilteredAgentConfigs = Table.Distinct(
    // SelectColumns(_, {"Agent Configuration ID"}))` which equals
    // dedupedByAgent. Adding synth rows for non-surviving cfgIds over-
    // covers vs PBI and causes the +8K Conv Start over-attribution
    // (events under older config versions become Conv Start in our app
    // but blank in PBI).
    //
    // Coverage for agents whose configs are RLS-trimmed from this
    // response is bootstrapped separately by RealConversationKpiPlugin
    // Service.listComponentsPerformance using cfgIds from KPI events,
    // gated on agentToSurvivingCfgId membership so we don't double-cover.
    let synthRowsAdded = 0;
    for (const c of dedupedByAgent) {
      const cfgId = (c.cat_copilotconfigurationid ?? "").toString();
      if (!cfgId) continue;
      const lower = cfgId.toLowerCase();
      const uiId = `${lower}-ui`;
      const csId = `${lower}-cs`;
      if (!map.has(uiId)) {
        map.set(uiId, "Unrecognized Intent");
        synthRowsAdded += 1;
      }
      if (!map.has(csId)) {
        map.set(csId, "Conversation Start");
        synthRowsAdded += 1;
      }
    }
    devInfo(
      `[ConversationKPIs] AgentConfigService.getComponentNameMap: parsed ${totalParsed} components across ${dedupedByAgent.length} unique agents (of ${configs.length} configs returned; map size=${map.size}, idWithoutName=${idWithoutName}, synthRowsAdded=${synthRowsAdded}).`,
    );
    if (idlessSamples.length > 0) {
      devInfo(
        "[ConversationKPIs] getComponentNameMap — entries with id but no recognized name field (first 3):",
        idlessSamples,
      );
    }
    // Dev builds only: expose the lookup map on `window` so specific
    // component IDs can be resolved from the browser dev console, e.g.
    //   window.__cskDebug.lookupComponent("9fd57f08-…")
    //   window.__cskDebug.componentMap // raw Map
    try {
      if (IS_DEV_BUILD && typeof window !== "undefined") {
        const w = window as unknown as {
          __cskDebug?: {
            componentMap?: Map<string, string>;
            lookupComponent?: (id: string) => string;
          };
        };
        const debug = w.__cskDebug ?? {};
        debug.componentMap = map;
        debug.lookupComponent = (id: string): string => {
          if (!id) return "(no id)";
          const trimmed = id.trim().toLowerCase();
          const hit = map.get(trimmed);
          return hit ?? `(missing — not in lookup; map size=${map.size})`;
        };
        w.__cskDebug = debug;
      }
    } catch {
      /* window may be unavailable */
    }
    return { map, agentToSurvivingCfgId };
  }
}
