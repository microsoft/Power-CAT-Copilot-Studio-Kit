// Live implementation: lists the Dataverse environments the signed-in user can open,
// then reads bots and conversationtranscripts from the chosen one through the
// Dataverse connector. Analyzing runs on the server (AnalysisStore): the app starts a run, follows it, and opens its digests.
import { getContext } from "@microsoft/cmr-apps/app";
import { getOrganizations } from "../../services/dataverse-client";
import { MicrosoftDataverseService } from "../../../../data/services/MicrosoftDataverseService";
import { PowerAppsforMakersService } from "../../../../data/services/PowerAppsforMakersService";
import {
  ANALYSIS,
  AgentAnalysisError,
  type AgentList,
  type OtherRun,
  type ConversationDigest,
  type EnvironmentSummary,
  type IAgentAnalysisService,
  type RecordCount,
  type SavedAnalysis,
  type SetupItem,
  type SetupStatus,
  type AvailableConnection,
} from "../models/AgentAnalysis";
import { norm, setupItem, type ComponentRow } from "../lib/setup";
import { conversationKey, parseConversation, type TranscriptRow } from "../lib/parseTranscript";
import { skipTokenFrom } from "../lib/pagination";
import { foldConnected } from "../lib/connected";
import { continueRun, countDigests, getAnalysis, listAnalyses, listOthersRunning, loadDigests, loadFailures, saveCounts, startRun, stopRun, type DigestRow } from "./AnalysisStore";
import { withAnalysisOrigin } from "../../utils/deep-link";
import { rememberLiveAgents } from "../../services/live-agent-service";

const DAY = 864e5;
const sinceIso = (days: number) => new Date(Date.now() - days * DAY).toISOString();
/** Rows read when counting records per agent for the picker. */
const INDEX_PAGE = 5000;
const INDEX_MAX_PAGES = 10;
const INDEX_DAYS = 90;
/** Dataverse refuses aggregate queries over 50,000 rows. */
const AGGREGATE_CAP = 50000;
const ROW_FIELDS = "conversationtranscriptid,name,conversationstarttime,createdon,content,metadata";
const ORDER = "conversationstarttime desc,name asc";

/** `copilotHarness`: built on the Microsoft 365 Copilot harness (template cliagent-…), whose transcripts don't classify sessions. */
interface Agent { id: string; name: string; schema?: string; icon?: string; copilotHarness: boolean }
type Row = Record<string, unknown>;
type IndexRow = TranscriptRow & { _bot_conversationtranscriptid_value?: string };

interface Query { select?: string; filter?: string; orderby?: string; top?: number; pageSize?: number; fetchXml?: string; skipToken?: string; prefer?: string }

let environments: Promise<EnvironmentSummary[]> | null = null;
let allEnvironments: Promise<EnvironmentSummary[]> | null = null;
const agentsByEnv = new Map<string, Map<string, Agent>>();

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});

function failure(error: unknown, what: string, where: string): AgentAnalysisError {
  const msg = str(obj(error).message) ?? "";
  if (/403|forbidden|privilege|access|not a member/i.test(msg)) {
    return new AgentAnalysisError(`You don't have access to ${what} in ${where}. Ask an admin for a security role that can read agents and transcripts.`, { cause: error });
  }
  return new AgentAnalysisError(`Couldn't read ${what} from ${where}. ${msg}`.trim(), { cause: error });
}

async function envById(id: string): Promise<EnvironmentSummary> {
  const env = (await allEnvs()).find((e) => e.id === id);
  if (!env) throw new AgentAnalysisError("That environment isn't available to you. Pick another one.");
  return env;
}

async function list(env: EnvironmentSummary, entity: string, what: string, q: Query) {
  const prefer = q.prefer ?? (q.pageSize ? `odata.maxpagesize=${q.pageSize}` : undefined);
  const r = await MicrosoftDataverseService.ListRecordsWithOrganization(
    env.url, entity, prefer, "application/json", undefined, undefined,
    q.select, q.filter, q.orderby, undefined, q.fetchXml, q.top, q.skipToken,
  );
  if (!r.success || !Array.isArray(r.data?.value)) throw failure(r.error, what, env.name);
  return {
    rows: r.data.value as Row[],
    next: skipTokenFrom(str(r.data["@odata.nextLink"])),
    moreRecords: r.data["@Microsoft.Dynamics.CRM.morerecords"] as boolean | undefined,
  };
}

async function readAll(env: EnvironmentSummary, entity: string, what: string, q: Query, maxPages: number) {
  const rows: Row[] = [];
  const seen = new Set<string>();
  let skipToken: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const page = await list(env, entity, what, { ...q, skipToken });
    rows.push(...page.rows);
    if (!page.next || seen.has(page.next)) break;
    seen.add(page.next);
    skipToken = page.next;
  }
  return rows;
}

type Env = Awaited<ReturnType<typeof envById>>;

/** Active agents that have at least one transcript; icons load lazily so the grid isn't blocked on megabytes of base64 PNGs. */
const BOTS_WITH_TRANSCRIPTS = `<fetch><entity name="bot">
<attribute name="name"/><attribute name="botid"/><attribute name="schemaname"/><attribute name="template"/>
<order attribute="name"/><order attribute="botid"/>
<filter><condition attribute="statecode" operator="eq" value="0"/></filter>
<link-entity name="conversationtranscript" from="bot_conversationtranscriptid" to="botid" link-type="exists"/>
</entity></fetch>`;

/** Lazy icon query: fetches only non-null icons after the agents grid has already rendered. */
const BOT_ICONS_WITH_TRANSCRIPTS = `<fetch><entity name="bot">
<attribute name="botid"/><attribute name="iconbase64"/>
<filter type="and">
<condition attribute="statecode" operator="eq" value="0"/>
<condition attribute="iconbase64" operator="not-null"/>
</filter>
<link-entity name="conversationtranscript" from="bot_conversationtranscriptid" to="botid" link-type="exists"/>
</entity></fetch>`;

/** Agent names are unique per environment; duplicates get an id suffix. Cached per environment and deduplicated in flight. */
const agentsLoading = new Map<string, Promise<Map<string, Agent>>>();
function loadAgents(env: Env, envId: string, force = false): Promise<Map<string, Agent>> {
  if (!force) {
    const cached = agentsByEnv.get(envId);
    if (cached) return Promise.resolve(cached);
  }
  let p = agentsLoading.get(envId);
  if (!p) {
    p = fetchAgents(env, envId).finally(() => agentsLoading.delete(envId));
    agentsLoading.set(envId, p);
  }
  return p;
}

async function fetchAgents(env: Env, envId: string): Promise<Map<string, Agent>> {
  const { rows: bots, next, moreRecords } = await list(env, "bots", "agents", {
    fetchXml: BOTS_WITH_TRANSCRIPTS,
    prefer: 'odata.include-annotations="Microsoft.Dynamics.CRM.morerecords"',
  });
  const bots2 = bots.map((b) => ({
    id: String(b.botid), name: str(b.name) ?? str(b.schemaname) ?? String(b.botid), schema: str(b.schemaname), icon: str(b.iconbase64),
    copilotHarness: /^cliagent-/i.test(str(b.template) ?? ""),
  }));
  const dupes = new Map<string, number>();
  bots2.forEach((b) => dupes.set(b.name, (dupes.get(b.name) ?? 0) + 1));
  const map = new Map<string, Agent>();
  for (const b of bots2) {
    const name = (dupes.get(b.name) ?? 0) > 1 ? `${b.name} (${b.id.slice(0, 8)})` : b.name;
    map.set(name, { id: b.id, name, schema: b.schema, icon: b.icon, copilotHarness: b.copilotHarness });
  }
  agentsByEnv.set(envId, map);
  // Seed the Conversation Debugger's live-agent cache only when the catalog is known to be complete,
  // so multi-page environments still run getLiveAgents()'s full paging loop.
  const isCompleteCatalog = !next && (moreRecords === false || (moreRecords !== true && bots.length < 500));
  if (isCompleteCatalog) {
    rememberLiveAgents(
      env.url,
      [...map.values()].map((a) => ({
        id: `${env.url}|${a.id.toLowerCase()}`,
        botId: a.id,
        name: a.name,
        environmentUrl: env.url,
        environmentName: env.name,
        environmentId: env.id,
        isTranscriptAvailable: true,
      })),
      env.isCurrent,
    );
  }
  return map;
}

/** Reloads the agent list when it isn't cached yet, e.g. after a reload kept the screen but lost this module's state. */
async function agentFor(env: Env, envId: string, name: string): Promise<Agent> {
  const a = (agentsByEnv.get(envId) ?? await loadAgents(env, envId)).get(name);
  if (!a) throw new AgentAnalysisError(`Agent ${name} isn't in this environment.`);
  return a;
}

/** The agent's tools, agents, skills and knowledge sources (bot components); topics are left out. */
async function readSetup(env: Env, a: Agent): Promise<SetupItem[]> {
  const rows = await readAll(env, "botcomponents", "the agent's tools and knowledge", {
    select: "name,schemaname,componenttype,data",
    filter: `_parentbotid_value eq ${a.id} and statecode eq 0 and (componenttype eq 9 or componenttype eq 14 or componenttype eq 16) and not contains(schemaname,'.topic.')`,
    pageSize: 500,
  }, 4);
  return rows.map((r) => setupItem(r as ComponentRow)).filter((x): x is SetupItem => !!x);
}

/** Shared per-agent setup cache so toolNames() and agentSetup() never query botcomponents twice. */
const setupByAgent = new Map<string, Promise<SetupItem[]>>();
function cachedSetup(env: Env, envId: string, a: Agent): Promise<SetupItem[]> {
  const key = `${envId}|${a.id}`;
  let p = setupByAgent.get(key);
  if (!p) {
    p = readSetup(env, a).catch((err) => { setupByAgent.delete(key); throw err; });
    setupByAgent.set(key, p);
  }
  return p;
}

/**
 * The name the agent's maker gave each tool, agent and skill, by every id a transcript may call it (schema name, operation
 * id, …). Derived from the shared setup cache; when components can't be read, transcripts keep their own names.
 */
const toolNamesByAgent = new Map<string, Promise<Map<string, string>>>();
function toolNames(env: Env, envId: string, a: Agent): Promise<Map<string, string>> {
  const key = `${envId}|${a.id}`;
  let p = toolNamesByAgent.get(key);
  if (!p) {
    p = cachedSetup(env, envId, a).then((items) => {
      const names = new Map<string, string>();
      for (const it of items) if (it.source !== "knowledge") for (const k of it.keys) if (!names.has(k)) names.set(k, it.name);
      return names;
    }).catch(() => new Map<string, string>());
    toolNamesByAgent.set(key, p);
  }
  return p;
}

/** The digest with tools, agents and skills under their makers' names: in its path, its messages' steps and its failures. */
function named(d: ConversationDigest, names: Map<string, string>): ConversationDigest {
  if (!names.size) return d;
  const name = (n: string) => names.get(norm(n)) ?? n;
  return {
    ...d,
    path: d.path.map((p) => (p.status === "topic" ? p : { ...p, name: name(p.name) })),
    turns: (d.turns ?? []).map((t) => (t.topic ? { ...t, topic: name(t.topic) } : t)),
    failures: d.failures.map((f) => ({ ...f, tool: name(f.tool) })),
  };
}

const filterFor = (botId: string, since: string, until: string) =>
  `_bot_conversationtranscriptid_value eq ${botId} and conversationstarttime ge ${since} and conversationstarttime le ${until}`;

const countXml = (botId: string, since: string, until: string) => `<fetch aggregate="true"><entity name="conversationtranscript">
<attribute name="conversationtranscriptid" aggregate="count" alias="n"/>
<filter><condition attribute="bot_conversationtranscriptid" operator="eq" value="${botId}"/>
<condition attribute="conversationstarttime" operator="ge" value="${since}"/>
<condition attribute="conversationstarttime" operator="le" value="${until}"/></filter>
</entity></fetch>`;

/** Rows are sorted by start time then name, so a conversation's split rows sit together. */
function group(rows: TranscriptRow[]): TranscriptRow[][] {
  const groups: TranscriptRow[][] = [];
  let key: string | null = null;
  for (const r of rows) {
    const k = conversationKey(r);
    if (k !== key) { groups.push([]); key = k; }
    groups[groups.length - 1].push(r);
  }
  return groups;
}

/** Connected-agent transcripts read per page of conversations; they are context, so a busy page can't stall the scan. */
const CONNECTED_MAX_ROWS = 200;
/** Name prefixes per query; Teams conversation ids are long, and the filter goes in the URL. */
const CONNECTED_BATCH = 10;
/** Child transcripts can be up to 1 MB each, like any transcript. */
const CONNECTED_PAGE = 25;

/**
 * Reads the transcripts of connected agents these conversations called, and folds them in (see foldConnected).
 */
async function withConnected(env: Env, envId: string, agentId: string, digests: ConversationDigest[]): Promise<ConversationDigest[]> {
  const parents = digests.filter((d) => d.connectedConversation);
  if (!parents.length) return digests;
  const agents = [...(agentsByEnv.get(envId)?.values() ?? [])];
  const prefixes = [...new Set(parents.map((d) => d.connectedConversation!))];
  const rows: IndexRow[] = [];
  try {
    for (let i = 0; i < prefixes.length && rows.length < CONNECTED_MAX_ROWS; i += CONNECTED_BATCH) {
      const names = prefixes.slice(i, i + CONNECTED_BATCH).map((x) => `startswith(name,'${x.replace(/'/g, "''")}_')`).join(" or ");
      const got = await readAll(env, "conversationtranscripts", "connected agent transcripts", {
        select: ROW_FIELDS + ",_bot_conversationtranscriptid_value", filter: `_bot_conversationtranscriptid_value ne ${agentId} and (${names})`, orderby: ORDER, pageSize: CONNECTED_PAGE,
      }, Math.ceil((CONNECTED_MAX_ROWS - rows.length) / CONNECTED_PAGE));
      rows.push(...(got as IndexRow[]));
    }
  } catch {
    // Connected agents add detail; losing them must not fail the analysis of the agent itself.
    return digests;
  }
  return foldConnected(digests, group(rows), agents);
}

/** Every Dataverse environment the user can see, before the access check. */
function allEnvs(): Promise<EnvironmentSummary[]> {
  allEnvironments ??= loadAllEnvironments().catch((e) => { allEnvironments = null; throw e; });
  return allEnvironments;
}

/** Environments passed the access check so far, while the first check is still running. */
type Progress = { found: EnvironmentSummary[]; done: boolean };
let progress: Progress = { found: [], done: false };
const progressListeners = new Set<() => void>();
const setProgress = (p: Progress) => { progress = p; progressListeners.forEach((l) => l()); };
export const environmentProgress = {
  get: () => progress,
  subscribe: (l: () => void) => { progressListeners.add(l); return () => { progressListeners.delete(l); }; },
};

// Remembered across visits so the picker opens instantly; the check re-runs in the background at most once a day.
const READABLE_KEY = "agentAnalysis.readableEnvironments";
const RECHECK_MS = 24 * 60 * 60 * 1000;
/** Starts after the first screen's queries so the probes don't compete with them. */
const RECHECK_DELAY_MS = 15_000;
const FIRST_PROBE_DELAY_MS = 3_000;
const RECHECK_PARALLEL = 4;
let pendingEnvScan: (() => void) | null = null;
function remembered(): { ids: string[]; at: number } {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(READABLE_KEY) ?? "[]");
    // Older versions stored a bare id array.
    const o = Array.isArray(v) ? { ids: v, at: 0 } : obj(v);
    const ids = Array.isArray(o.ids) ? o.ids.filter((x): x is string => typeof x === "string") : [];
    return { ids, at: typeof o.at === "number" ? o.at : 0 };
  } catch { return { ids: [], at: 0 }; }
}
/** A partial list is saved with no timestamp, so the next visit finishes the check. */
function remember(envs: EnvironmentSummary[], complete = true) {
  try { localStorage.setItem(READABLE_KEY, JSON.stringify({ ids: envs.map((e) => e.id), at: complete ? Date.now() : 0 })); } catch { /* storage blocked */ }
}

const LAST_ENV_KEY = "agentAnalysis.lastEnvironment";
/** The environment picked last time, so the next visit opens there. */
export function lastEnvironment(): string | null {
  try { return localStorage.getItem(LAST_ENV_KEY); } catch { return null; }
}
export function rememberEnvironment(id: string) {
  try { localStorage.setItem(LAST_ENV_KEY, id); } catch { /* storage blocked */ }
}

function swapIn(fresh: EnvironmentSummary[], shown: EnvironmentSummary[]) {
  if (fresh.length && fresh.map((e) => e.id).join() !== shown.map((e) => e.id).join()) environments = Promise.resolve(fresh);
  setProgress({ found: fresh.length ? fresh : shown, done: true });
}

/** Orders environments that Dataverse already lists for this user ahead of inaccessible orgs. */
async function prioritizeDataverseOrgs(envs: EnvironmentSummary[]): Promise<EnvironmentSummary[]> {
  if (envs.length <= 8) return envs;
  try {
    const r = await getOrganizations();
    const urls = new Set(
      (r.success && Array.isArray(r.data?.value) ? r.data.value : [])
        .map((o) => { try { return o.Url && o.Url.toLowerCase() !== "current" ? new URL(o.Url).origin.toLowerCase() : ""; } catch { return ""; } })
        .filter(Boolean),
    );
    if (!urls.size) return envs;
    return [...envs.filter((e) => urls.has(e.url)), ...envs.filter((e) => !urls.has(e.url))];
  } catch {
    return envs;
  }
}

async function loadEnvironments(): Promise<EnvironmentSummary[]> {
  const envs = await allEnvs();
  const saved = remembered();
  const ids = new Set(saved.ids);
  const known = envs.filter((e) => ids.has(e.id));
  if (known.length) {
    setProgress({ found: known, done: true });
    if (Date.now() - saved.at > RECHECK_MS) {
      setTimeout(() => {
        setProgress({ found: known, done: false });
        void prioritizeDataverseOrgs(envs)
          .then((ordered) => keepReadable(ordered, undefined, RECHECK_PARALLEL))
          .then((r) => {
            // An environment that didn't answer keeps its last known state instead of disappearing.
            const ordered = envs.filter((e) => r.ok.includes(e) || (r.unsure.includes(e) && ids.has(e.id)));
            remember(ordered, !r.unsure.length);
            swapIn(ordered, known);
          }, () => setProgress({ found: known, done: true }));
      }, RECHECK_DELAY_MS);
    }
    return known;
  }

  // First visit: check the likely environments first so the picker opens in a second or two.
  const last = lastEnvironment();
  const likely = envs.filter((e) => e.isCurrent || e.id === last);
  const rest = envs.filter((e) => !likely.includes(e));
  const firstCheck = await keepReadable(likely);
  const first = firstCheck.ok;
  let unsure = firstCheck.unsure.length;
  const all = (found: EnvironmentSummary[]) => envs.filter((e) => first.includes(e) || found.includes(e));
  const runRest = () => prioritizeDataverseOrgs(rest).then((ordered) =>
    keepReadable(ordered, (found) => {
      const sofar = all(found);
      remember(sofar, false);
      setProgress({ found: sofar, done: false });
    }, PROBE_PARALLEL),
  ).then((r) => {
    unsure += r.unsure.length;
    const full = all(r.ok);
    // If some environments didn't answer, save the list as partial so the next visit checks again.
    remember(full, unsure === 0);
    return full;
  });

  if (first.length) {
    remember(first, false);
    setProgress({ found: first, done: rest.length === 0 });
    if (rest.length) {
      let started = false;
      const start = () => {
        if (started) return;
        started = true;
        pendingEnvScan = null;
        clearTimeout(timer);
        void runRest().then((r) => swapIn(r, first), () => setProgress({ found: first, done: true }));
      };
      const timer = setTimeout(start, FIRST_PROBE_DELAY_MS);
      pendingEnvScan = start;
    }
    return first;
  }
  const readable = await runRest();
  setProgress({ found: readable, done: true });
  if (!readable.length && unsure) throw new AgentAnalysisError("Your environments didn't answer in time. Try again in a minute.");
  if (!readable.length) throw new AgentAnalysisError("You can't read agents in any environment. Ask an admin for the Bot Transcript Viewer role.");
  return readable;
}

async function loadAllEnvironments(): Promise<EnvironmentSummary[]> {
  const [r, current] = await Promise.all([
    PowerAppsforMakersService.Get_Environments("2022-11-01"),
    getContext().then((c) => c.app.environmentId?.toLowerCase()).catch(() => undefined),
  ]);
  const value = obj(r.data).value;
  if (!r.success || !Array.isArray(value)) throw failure(r.error, "your environments", "Power Apps");
  const envs = value.flatMap((v): EnvironmentSummary[] => {
    const e = obj(v);
    const p = obj(e.properties);
    const meta = obj(p.linkedEnvironmentMetadata);
    const url = str(meta.instanceUrl);
    const id = str(e.name);
    if (!url || !id) return [];
    return [{ id, url: new URL(url).origin.toLowerCase(), name: str(p.displayName) ?? str(meta.friendlyName) ?? url, isCurrent: id.toLowerCase() === current }];
  });
  return envs.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || a.name.localeCompare(b.name));
}

/**
 * Read one bot row. Only a refusal hides an environment; a slow or failed answer is "unsure", so the caller keeps
 * what it knew and checks again later. CMR queues connector calls, so late probes can take 15 s or more; the long
 * cap only guards against a call that never settles. Bounded concurrency keeps connector bandwidth free for the
 * active screen.
 */
const PROBE_MS = 60_000;
const PROBE_PARALLEL = 6;
type ProbeResult = "ok" | "denied" | "unsure";
const isDenied = (e: unknown) => e instanceof AgentAnalysisError && e.message.startsWith("You don't have access");
async function canReadBots(env: EnvironmentSummary): Promise<ProbeResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"unsure">((r) => { timer = setTimeout(() => r("unsure"), PROBE_MS); });
  const probe = list(env, "bots", "agents", { select: "botid", top: 1 }).then(
    () => "ok" as const,
    (e: unknown) => (isDenied(e) ? "denied" as const : "unsure" as const));
  try { return await Promise.race([probe, timeout]); } finally { clearTimeout(timer); }
}

async function keepReadable(
  envs: EnvironmentSummary[], onFound?: (sofar: EnvironmentSummary[]) => void, parallel = PROBE_PARALLEL,
): Promise<{ ok: EnvironmentSummary[]; unsure: EnvironmentSummary[] }> {
  const res = new Array<ProbeResult>(envs.length).fill("unsure");
  let next = 0;
  const worker = async () => {
    while (next < envs.length) {
      const i = next++;
      res[i] = await canReadBots(envs[i]);
      if (res[i] === "ok") onFound?.(envs.filter((_, j) => res[j] === "ok"));
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, envs.length) }, worker));
  return { ok: envs.filter((_, i) => res[i] === "ok"), unsure: envs.filter((_, i) => res[i] === "unsure") };
}

type Stats = Map<string, { rows: number; first: string; last: string }>;
const statsXml = (days: number, botId?: string) => `<fetch aggregate="true"><entity name="conversationtranscript">
<attribute name="bot_conversationtranscriptid" groupby="true" alias="bot"/>
<attribute name="conversationtranscriptid" aggregate="count" alias="n"/>
<attribute name="conversationstarttime" aggregate="min" alias="first"/>
<attribute name="conversationstarttime" aggregate="max" alias="last"/>
<filter><condition attribute="conversationstarttime" operator="ge" value="${sinceIso(days)}"/>${botId ? `<condition attribute="bot_conversationtranscriptid" operator="eq" value="${botId}"/>` : ""}</filter>
</entity></fetch>`;

function addStats(into: Stats, rows: Row[]) {
  for (const r of rows) {
    const id = str(r.bot) ?? str(r._bot_value);
    if (id) into.set(id.toLowerCase(), { rows: Number(r.n ?? 0), first: str(r.first) ?? "", last: str(r.last) ?? "" });
  }
}

/**
 * Records per agent from server-side counts: one grouped aggregate, then one per agent when the
 * environment is over Dataverse's 50,000-row aggregate limit, then a row read as the last resort.
 */
async function agentStats(env: Env, bots: () => Promise<Map<string, Agent>>): Promise<Stats> {
  const what = "conversation transcripts";
  const stats: Stats = new Map();
  try {
    addStats(stats, (await list(env, "conversationtranscripts", what, { fetchXml: statsXml(INDEX_DAYS) })).rows);
    return stats;
  } catch { /* over the aggregate limit */ }
  try {
    const ids = [...(await bots()).values()].map((a) => a.id);
    let next = 0;
    const worker = async () => {
      while (next < ids.length) {
        const id = ids[next++];
        const rows = await list(env, "conversationtranscripts", what, { fetchXml: statsXml(INDEX_DAYS, id) })
          .then((r) => r.rows)
          // This agent alone is over the limit; it has at least that many.
          .catch(() => [{ bot: id, n: AGGREGATE_CAP }]);
        addStats(stats, rows);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PROBE_PARALLEL, ids.length) }, worker));
    return stats;
  } catch { /* fall through */ }
  const index = await readAll(env, "conversationtranscripts", what, {
    select: "_bot_conversationtranscriptid_value,conversationstarttime",
    filter: `conversationstarttime ge ${sinceIso(INDEX_DAYS)}`,
    orderby: "conversationstarttime desc",
    pageSize: INDEX_PAGE,
  }, INDEX_MAX_PAGES) as IndexRow[];
  for (const r of index) {
    const id = r._bot_conversationtranscriptid_value?.toLowerCase();
    const at = r.conversationstarttime ?? "";
    if (!id) continue;
    const x = stats.get(id);
    if (!x) stats.set(id, { rows: 1, first: at, last: at });
    else { x.rows++; if (at < x.first) x.first = at; if (at > x.last) x.last = at; }
  }
  return stats;
}

export class AgentAnalysisService implements IAgentAnalysisService {
  listAllEnvironments(): Promise<EnvironmentSummary[]> {
    return allEnvs();
  }

  listEnvironments(): Promise<EnvironmentSummary[]> {
    environments ??= loadEnvironments().catch((e) => { environments = null; throw e; });
    return environments;
  }

  checkAllEnvironments(): void {
    pendingEnvScan?.();
  }

  async listAgentIcons(envId: string): Promise<Map<string, string>> {
    const env = await envById(envId);
    const { rows } = await list(env, "bots", "agent icons", { fetchXml: BOT_ICONS_WITH_TRANSCRIPTS });
    const icons = new Map<string, string>();
    for (const r of rows) {
      const id = str(r.botid);
      const icon = str(r.iconbase64);
      if (id && icon) icons.set(id, icon);
    }
    return icons;
  }

  async listAgents(envId: string): Promise<AgentList> {
    const env = await envById(envId);
    const t0 = performance.now();
    const [map, stats] = await Promise.all([loadAgents(env, envId), agentStats(env, () => loadAgents(env, envId))]);
    const queryMs = Math.round(performance.now() - t0);

    const items = [...map.values()]
      .map((a) => { const s = stats.get(a.id.toLowerCase()); return { agent: a.name, id: a.id, icon: a.icon, records: s?.rows ?? 0, first: s?.first ?? null, last: s?.last ?? null }; })
      .sort((a, b) => b.records - a.records || a.agent.localeCompare(b.agent));
    return {
      environment: env.name,
      queryMs,
      sample: (() => { const n = [...stats.values()].reduce((t, x) => t + x.rows, 0); return { conversations: n, records: n, fullScanMs: null, recordsPerPass: null }; })(),
      items,
    };
  }

  async preview(envId: string, agent: string, since: string, until: string): Promise<Meta> {
    const env = await envById(envId);
    const a = await agentFor(env, envId, agent);
    return rangeMeta(env, a, since, until);
  }

  async listConversations(envId: string, agent: string, since: string, until: string, top: number): Promise<ConversationDigest[]> {
    const env = await envById(envId);
    const a = await agentFor(env, envId, agent);
    const { rows } = await list(env, "conversationtranscripts", "conversation transcripts", {
      select: ROW_FIELDS, filter: filterFor(a.id, since, until), orderby: ORDER, top: Math.min(top, 100),
    });
    return withConnected(env, envId, a.id, group(rows as TranscriptRow[]).map((g) => parseConversation(g, agent)));
  }

  /** The conversation view of this Agent Debugger, opened on the agent (and the conversation, when given). */
  async debuggerLink(envId: string, agent: string, transcriptName?: string): Promise<string | null> {
    const env = await envById(envId);
    const a = await agentFor(env, envId, agent);
    const q = new URLSearchParams({ environmentUrl: env.url, agentId: a.id });
    if (!transcriptName) return `#/agent-debugger?${q.toString()}`;
    q.set("conversationId", transcriptName);
    // A conversation opens from its agent's analysis, so the debugger's breadcrumb returns to it.
    return `#/agent-debugger?${withAnalysisOrigin(q, { environmentId: envId, agent }).toString()}`;
  }

  async savedAnalyses(envId: string): Promise<Map<string, SavedAnalysis>> {
    const env = await envById(envId);
    const [agents, rows] = await Promise.all([loadAgents(env, envId), listAnalyses(await home(), env.url)]);
    const out = new Map<string, SavedAnalysis>();
    for (const a of agents.values()) {
      const row = rows.get(a.id.toLowerCase());
      if (row) out.set(a.name, row);
    }
    return out;
  }

  async analysis(envId: string, agent: string): Promise<SavedAnalysis | null> {
    const env = await envById(envId);
    const a = await agentFor(env, envId, agent);
    return getAnalysis(await home(), env.url, a.id);
  }

  async startAnalysis(envId: string, agent: string, since: string, until: string): Promise<SavedAnalysis> {
    const env = await envById(envId);
    const a = await agentFor(env, envId, agent);
    return startRun(await home(), env.url, a.id, a.name, since, until, ANALYSIS.staleMs);
  }

  async continueAnalysis(envId: string, agent: string): Promise<SavedAnalysis> {
    const env = await envById(envId);
    const a = await agentFor(env, envId, agent);
    const shown = await getAnalysis(await home(), env.url, a.id);
    if (!shown) throw new Error("This agent hasn't been analyzed yet.");
    return continueRun(await home(), env.url, shown, ANALYSIS.staleMs);
  }

  async othersRunning(envId: string): Promise<Map<string, OtherRun>> {
    const env = await envById(envId);
    const [agents, runs] = await Promise.all([loadAgents(env, envId), listOthersRunning(await home(), env.url, ANALYSIS.staleMs)]);
    const out = new Map<string, OtherRun>();
    for (const a of agents.values()) {
      const r = runs.get(a.id.toLowerCase());
      if (r) out.set(a.name, r);
    }
    return out;
  }

  async stopAnalysis(envId: string, agent: string): Promise<void> {
    const row = await this.analysis(envId, agent);
    // Only the person who started a run can stop it.
    if (row?.pending && row.mine) await stopRun(await home(), row.id);
  }

  async countAnalyzed(analysis: SavedAnalysis, run: string): Promise<number> {
    return countDigests(await home(), analysis, run);
  }

  async loadAnalyzed(envId: string, agent: string, analysis: SavedAnalysis, run: string, since?: string, onPage?: (rows: DigestRow[]) => void) {
    const env = await envById(envId);
    const a = await agentFor(env, envId, agent);
    // Start tool-name lookup and digest loading in parallel, buffering any early pages until names resolve
    // so onPage consumers (e.g. live runs) always receive the same maker-assigned tool names as the return value.
    let resolvedNames: Map<string, string> | null = null;
    const pendingPages: DigestRow[][] = [];
    // The Microsoft 365 Copilot harness logs every session as unengaged: Copilot Studio classifies sessions only on the
    // standard harness. Its sessions have no outcome here rather than a wrong one.
    const fix = (rows: DigestRow[], names: Map<string, string>) =>
      rows.map((r) => ({ ...r, digest: named({ ...r.digest, session: a.copilotHarness ? null : r.digest.session }, names) }));
    const flushPending = (names: Map<string, string>) => {
      if (!onPage || !pendingPages.length) return;
      const queued = pendingPages.splice(0, pendingPages.length);
      for (const chunk of queued) onPage(fix(chunk, names));
    };
    const namesPromise = toolNames(env, envId, a).then((n) => {
      resolvedNames = n;
      flushPending(n);
      return n;
    });
    const rawRows = await loadDigests(
      await home(),
      analysis,
      run,
      agent,
      since,
      onPage && ((rows) => {
        if (resolvedNames) onPage(fix(rows, resolvedNames));
        else pendingPages.push(rows);
      }),
    );
    const names = await namesPromise;
    flushPending(names);
    return fix(rawRows, names);
  }

  async saveCounts(analysis: SavedAnalysis, failed: number | null, issues: number | null): Promise<void> {
    await saveCounts(await home(), analysis.id, failed, issues);
  }

  async failures(analysis: SavedAnalysis): Promise<[string, number][]> {
    return loadFailures(await home(), analysis);
  }
  /** Tools, agents, skills and knowledge sources the agent is set up with; topics are left out. */
  async agentSetup(envId: string, agent: string): Promise<SetupItem[]> {
    const env = await envById(envId);
    return cachedSetup(env, envId, await agentFor(env, envId, agent));
  }

  async setupStatus(): Promise<SetupStatus> {
    const env = await home();
    const [ref, flow] = await Promise.all([
      list(env, "connectionreferences", "the connection reference", {
        select: "connectionreferenceid,connectionreferencedisplayname,connectionreferencelogicalname,connectorid,connectionid,statecode",
        filter: `connectionreferencelogicalname eq '${CONNECTION_REFERENCE}'`, top: 1,
      }),
      list(env, "workflows", "the Analyze agent flow", { select: "name,statecode,resourceid,modifiedon", filter: `workflowid eq ${ANALYZE_FLOW}`, top: 1 }),
    ]);
    const r = ref.rows[0], f = flow.rows[0];
    return {
      environmentId: env.id, environmentName: env.name,
      connectionReference: r ? {
        id: String(r.connectionreferenceid),
        displayName: str(r.connectionreferencedisplayname) ?? CONNECTION_REFERENCE, logicalName: str(r.connectionreferencelogicalname) ?? CONNECTION_REFERENCE,
        connectorId: str(r.connectorid) ?? DATAVERSE_CONNECTOR, connectionId: str(r.connectionid) ?? null, active: Number(r.statecode) === 0,
      } : null,
      flow: f ? {
        workflowId: ANALYZE_FLOW, flowId: str(f.resourceid) ?? null, name: str(f.name) ?? "Agent Debugger | Analyze agent",
        on: Number(f.statecode) === 1, modifiedOn: str(f.modifiedon) ?? null,
      } : null,
    };
  }

  async setFlowOn(on: boolean): Promise<void> {
    const env = await home();
    const r = await MicrosoftDataverseService.UpdateRecordWithOrganization("return=minimal", "application/json", env.url, "workflows", ANALYZE_FLOW,
      { statecode: on ? 1 : 0, statuscode: on ? 2 : 1 });
    if (!r.success) throw failure(r.error, on ? "turn on the Analyze agent flow" : "turn off the Analyze agent flow", env.name);
  }

  async connections(connectorId: string): Promise<AvailableConnection[]> {
    const env = await home();
    const apiId = `/providers/Microsoft.PowerApps/apis/${connectorId.split("/").pop()}`;
    const r = await PowerAppsforMakersService.Get_Connections("2016-11-01", `environment eq '${env.id}' and apiId eq '${apiId}'`, 1000);
    if (!r.success) throw failure(r.error, "list your connections", env.name);
    const rows = ((r.data as { value?: ConnectionRow[] } | undefined)?.value ?? [])
      .filter((c) => c.name && c.properties?.apiId?.toLowerCase() === apiId.toLowerCase());
    return rows
      .map((c) => ({
        name: c.name!, displayName: c.properties?.displayName ?? c.name!, status: c.properties?.statuses?.[0]?.status ?? "Unknown",
        createdBy: c.properties?.createdBy?.displayName ?? "", createdTime: c.properties?.createdTime ?? "",
      }))
      .sort((a, b) => b.createdTime.localeCompare(a.createdTime));
  }

  async setConnection(connectionReferenceId: string, connectionName: string): Promise<void> {
    const env = await home();
    const r = await MicrosoftDataverseService.UpdateRecordWithOrganization("return=minimal", "application/json", env.url, "connectionreferences", connectionReferenceId,
      { connectionid: connectionName });
    if (!r.success) throw failure(r.error, "change the connection", env.name);
  }
}

/** The Agent Debugger | Analyze agent flow in solution AgentDebugger. */
const ANALYZE_FLOW = "8d3c2f4e-7a61-4b0e-9f2d-5c1a7e3b9d02";
const CONNECTION_REFERENCE = "cat_CopilotStudioAcceleratorDataverse";
const DATAVERSE_CONNECTOR = "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps";

interface ConnectionRow {
  name?: string;
  properties?: { displayName?: string; apiId?: string; statuses?: { status?: string }[]; createdBy?: { displayName?: string }; createdTime?: string };
}

interface Meta { recordsInRange: RecordCount; lastActivity: string | null }

/** Counts the transcripts in the period, and finds the agent's latest conversation. */
async function rangeMeta(env: Env, a: Agent, since: string, until: string): Promise<Meta> {
  const [count, latest] = await Promise.all([
    list(env, "conversationtranscripts", "conversation transcripts", { fetchXml: countXml(a.id, since, until) })
      .then((r) => ({ total: Number(r.rows[0]?.n ?? 0), isCapped: false }))
      // Dataverse rejects the aggregate above 50,000 rows.
      .catch(() => ({ total: AGGREGATE_CAP, isCapped: true })),
    list(env, "conversationtranscripts", "conversation transcripts", {
      select: "conversationstarttime", filter: `_bot_conversationtranscriptid_value eq ${a.id}`, orderby: ORDER, top: 1,
    }),
  ]);
  return { recordsInRange: count, lastActivity: str(latest.rows[0]?.conversationstarttime) ?? null };
}

/** Analyses live in the app's own environment, whichever environment the agent is in. */
async function home(): Promise<EnvironmentSummary> {
  const env = (await allEnvs()).find((e) => e.isCurrent);
  if (!env) throw new AgentAnalysisError("Couldn't find the app's own environment, where analyses are saved.");
  return env;
}

const service = new AgentAnalysisService();
export const agentAnalysisService: IAgentAnalysisService = service;

/** The environment picked last time, else the app's own, else the first one listed. */
export const preferredEnvironment = (envs: EnvironmentSummary[]) => {
  const last = lastEnvironment();
  return (envs.find((e) => e.id === last) ?? envs.find((e) => e.isCurrent) ?? envs[0])?.id ?? null;
};
