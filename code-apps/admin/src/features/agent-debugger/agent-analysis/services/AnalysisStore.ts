// Server-side analysis in the AgentDebugger solution's tables, always in the app's own environment.
// cat_agentdebuggeranalysis: one row per environment and agent, shared by everyone; its id is uuidv5(environment|bot).
// The app starts a run by giving the agent's row a pending run; the "Agent Debugger | Analyze agent" flow reads the
// transcripts and the cat_AnalyzeConversations plug-in writes one digest per conversation to the elastic
// cat_agentdebuggerdigest table (partition = the analysis row id). When the flow publishes the run, the row's active run
// points at it.
import { getContext } from "@microsoft/power-apps/app";
import { MicrosoftDataverseService } from "../../../../generated/services/MicrosoftDataverseService";
import { type ConversationDigest, type OtherRun, type RunStatus, type SavedAnalysis } from "../models/AgentAnalysis";
import { skipTokenFrom } from "../lib/pagination";

interface Org { url: string }
type Row = Record<string, unknown>;

const ANALYSES = "cat_agentdebuggeranalysises";
const DIGESTS = "cat_agentdebuggerdigests";
export const DIGEST_PAGE = 5000;
const DIGEST_MAX_SHARDS = 6;
const MIN_SHARD_SPAN_MS = 60_000;
const STATUS: Record<RunStatus, number> = { Running: 335350000, Succeeded: 335350001, Failed: 335350002, Interrupted: 335350003, Cancelled: 335350004 };
const statusName = (v: unknown): RunStatus => (Object.keys(STATUS) as RunStatus[]).find((k) => STATUS[k] === Number(v)) ?? "Succeeded";
const COLUMNS = "cat_name,cat_agentid,cat_activerunidentifier,cat_rangestart,cat_rangeend,cat_completedon,cat_conversations,"
  + "cat_conversationsinrange,cat_notanalyzed,cat_failedconversations,cat_issues,cat_runstatuscode,cat_runmessage,cat_pendingrunidentifier,"
  + "cat_pendingrangestart,cat_pendingrangeend,cat_olderbefore,modifiedon,_cat_startedby_value";
const STARTED_BY = "_cat_startedby_value";

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const num = (v: unknown) => (v == null || v === "" ? undefined : Number(v));
const quote = (s: string) => s.replace(/'/g, "''");

async function list(org: Org, entity: string, q: { select?: string; filter?: string; fetchXml?: string; pageSize?: number; skipToken?: string; top?: number; partitionId?: string; names?: boolean }) {
  // `names` asks for display names of lookups (for example the owner's full name) alongside their ids.
  const prefer = [q.pageSize ? `odata.maxpagesize=${q.pageSize}` : "", q.names ? 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"' : ""].filter(Boolean).join(",");
  const r = await MicrosoftDataverseService.ListRecordsWithOrganization(
    org.url, entity, prefer || undefined, "application/json", undefined, undefined,
    q.select, q.filter, undefined, undefined, q.fetchXml, q.top, q.skipToken, q.partitionId,
  );
  if (!r.success || !Array.isArray(r.data?.value)) throw r.error ?? new Error(`Couldn't read ${entity}`);
  return { rows: r.data.value as Row[], next: skipTokenFrom(str(r.data["@odata.nextLink"])) };
}

async function write(org: Org, id: string, fields: Row): Promise<void> {
  const r = await MicrosoftDataverseService.UpdateRecordWithOrganization("return=minimal", "application/json", org.url, ANALYSES, id, fields);
  if (!r.success) throw r.error ?? new Error("Couldn't save the analysis");
}

function toAnalysis(r: Row, me: string): SavedAnalysis & { botId: string } {
  const pending = str(r.cat_pendingrunidentifier);
  return {
    id: String(r.cat_agentdebuggeranalysisid),
    botId: str(r.cat_agentid) ?? "",
    run: str(r.cat_activerunidentifier) ?? null,
    from: str(r.cat_rangestart) ?? "",
    to: str(r.cat_rangeend) ?? "",
    conversations: num(r.cat_conversations) ?? 0,
    conversationsInRange: num(r.cat_conversationsinrange) ?? 0,
    notAnalyzed: num(r.cat_notanalyzed) ?? 0,
    olderBefore: str(r.cat_olderbefore),
    savedOn: str(r.cat_completedon) ?? "",
    failed: num(r.cat_failedconversations),
    issues: num(r.cat_issues),
    status: statusName(r.cat_runstatuscode),
    message: str(r.cat_runmessage),
    pending: pending ? { run: pending, from: str(r.cat_pendingrangestart) ?? "", to: str(r.cat_pendingrangeend) ?? "" } : null,
    modifiedOn: str(r.modifiedon) ?? "",
    by: str(r[`${STARTED_BY}@OData.Community.Display.V1.FormattedValue`]) ?? "Someone",
    mine: str(r[STARTED_BY]) === me,
  };
}

/** The agent's row id: uuidv5 (URL namespace) of "environment|bot", so starting a run creates or updates the one row. */
export async function rowId(environmentUrl: string, botId: string): Promise<string> {
  const ns = "6ba7b8119dad11d180b400c04fd430c8".match(/../g)!.map((h) => parseInt(h, 16));
  const name = new TextEncoder().encode(`${environmentUrl.replace(/\/+$/, "").toLowerCase()}|${botId.toLowerCase()}`);
  const b = new Uint8Array(await crypto.subtle.digest("SHA-1", new Uint8Array([...ns, ...name]))).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The signed-in person's systemuser id here: who starts a run, and whether a run is theirs to stop. */
const me = new Map<string, Promise<string>>();
function myId(org: Org): Promise<string> {
  let p = me.get(org.url);
  if (!p) {
    p = (async () => {
      const aad = (await getContext()).user.objectId;
      if (!aad) throw new Error("Couldn't tell who is signed in.");
      const { rows } = await list(org, "systemusers", { select: "systemuserid", filter: `azureactivedirectoryobjectid eq ${aad}`, top: 1 });
      const id = str(rows[0]?.systemuserid);
      if (!id) throw new Error("You aren't a user in the app's environment.");
      return id;
    })();
    p.catch(() => me.delete(org.url));
    me.set(org.url, p);
  }
  return p;
}

/** The analyses of agents in one environment, keyed by lower-cased bot id. */
export async function listAnalyses(org: Org, environmentUrl: string): Promise<Map<string, SavedAnalysis>> {
  const owner = await myId(org);
  const { rows } = await list(org, ANALYSES, {
    select: COLUMNS, names: true, filter: `cat_environmenturl eq '${quote(environmentUrl)}'`, pageSize: 5000,
  });
  const out = new Map<string, SavedAnalysis>();
  for (const r of rows) {
    const a = toAnalysis(r, owner);
    if (a.botId) out.set(a.botId.toLowerCase(), a);
  }
  return out;
}

/** The analysis of one agent, read fresh; null when no one has analyzed it. */
export async function getAnalysis(org: Org, environmentUrl: string, botId: string): Promise<SavedAnalysis | null> {
  const owner = await myId(org);
  const { rows } = await list(org, ANALYSES, {
    select: COLUMNS, names: true, filter: `cat_agentdebuggeranalysisid eq ${await rowId(environmentUrl, botId)}`, top: 1,
  });
  return rows[0] ? toAnalysis(rows[0], owner) : null;
}

/**
 * Runs other people started that are still in progress in one environment, keyed by lower-cased bot id. While one
 * runs, no one else may start an analysis of that agent. A run silent for longer than `staleMs` is treated as
 * abandoned, not in progress.
 */
export async function listOthersRunning(org: Org, environmentUrl: string, staleMs: number, botId?: string): Promise<Map<string, OtherRun>> {
  const owner = await myId(org);
  const { rows } = await list(org, ANALYSES, {
    select: `cat_agentid,${STARTED_BY},modifiedon`, names: true, pageSize: 5000,
    filter: `cat_environmenturl eq '${quote(environmentUrl)}' and cat_runstatuscode eq ${STATUS.Running} and cat_pendingrunidentifier ne null`
      + `${botId ? ` and cat_agentid eq '${botId}'` : ""}`,
  });
  const out = new Map<string, OtherRun>();
  for (const r of rows) {
    const bot = str(r.cat_agentid), since = str(r.modifiedon) ?? "";
    if (!bot || str(r[STARTED_BY]) === owner || Date.now() - Date.parse(since) > staleMs) continue;
    out.set(bot.toLowerCase(), { by: str(r[`${STARTED_BY}@OData.Community.Display.V1.FormattedValue`]) ?? "Someone", since });
  }
  return out;
}

/** Gives the agent's row a new pending run, creating the row the first time. The flow starts on it. */
export async function startRun(org: Org, environmentUrl: string, botId: string, name: string, since: string, until: string, staleMs: number): Promise<SavedAnalysis> {
  const other = (await listOthersRunning(org, environmentUrl, staleMs, botId)).get(botId.toLowerCase());
  if (other) throw new Error(`${other.by} is analyzing this agent. Try again when that analysis finishes.`);
  const id = await rowId(environmentUrl, botId);
  const run = crypto.randomUUID();
  await write(org, id, {
    cat_name: name.slice(0, 200),
    cat_environmenturl: environmentUrl,
    cat_agentid: botId,
    "cat_StartedBy@odata.bind": `/systemusers(${await myId(org)})`,
    cat_runstatuscode: STATUS.Running,
    cat_runmessage: null,
    // The flow fills this in once it has listed the period's conversations; the app shows progress against it.
    cat_conversationsinrange: null,
    cat_pendingrunidentifier: run,
    cat_pendingrangestart: since,
    cat_pendingrangeend: until,
  });
  return (await getAnalysis(org, environmentUrl, botId)) ?? {
    id, run: null, from: "", to: "", conversations: 0, notAnalyzed: 0, conversationsInRange: 0, savedOn: "", status: "Running",
    pending: { run, from: since, to: until }, modifiedOn: new Date().toISOString(), by: "You", mine: true, botId,
  };
}

/**
 * Analyzes the next older conversations, when the published run stopped at the cap: the agent's row gets the same run
 * again as pending, for the same period but ending where the cap cut off. The flow sees the run is the published one,
 * keeps the period, and adds the conversations to it.
 */
export async function continueRun(org: Org, environmentUrl: string, shown: SavedAnalysis, staleMs: number): Promise<SavedAnalysis> {
  if (!shown.run || !shown.olderBefore) throw new Error("This analysis already covers every conversation in its period.");
  const other = (await listOthersRunning(org, environmentUrl, staleMs, shown.botId)).get(shown.botId.toLowerCase());
  if (other) throw new Error(`${other.by} is analyzing this agent. Try again when that analysis finishes.`);
  await write(org, shown.id, {
    "cat_StartedBy@odata.bind": `/systemusers(${await myId(org)})`,
    cat_runstatuscode: STATUS.Running,
    cat_runmessage: null,
    cat_failedconversations: null,
    cat_issues: null,
    cat_pendingrunidentifier: shown.run,
    cat_pendingrangestart: shown.from,
    cat_pendingrangeend: shown.olderBefore,
  });
  return (await getAnalysis(org, environmentUrl, shown.botId)) ?? { ...shown, status: "Running", pending: { run: shown.run, from: shown.from, to: shown.olderBefore }, mine: true };
}

/** Clears the pending run; the flow notices and writes nothing more. */
export async function stopRun(org: Org, id: string): Promise<void> {
  await write(org, id, { cat_runstatuscode: STATUS.Cancelled, cat_pendingrunidentifier: null, cat_pendingrangestart: null, cat_pendingrangeend: null });
}

export async function saveCounts(org: Org, id: string, failed: number | null, issues: number | null): Promise<void> {
  await write(org, id, { cat_failedconversations: failed, cat_issues: issues });
}

/** Digests are one per conversation in the analysis's partition (environment and agent), keyed by transcript id and upserted by every run. */
const partitionOf = (a: SavedAnalysis) => a.id.toLowerCase();

/** Analysis Status of a digest row (global choice cat_agentdebuggeranalysisstatus). Deferred: not reached in time, even when tried again. */
const ANALYZED = 335350000, NOT_ANALYZED = 335350001, DEFERRED = 335350002;

/** Conversations a run has written so far, analyzed or not: its progress. */
export async function countDigests(org: Org, a: SavedAnalysis, run: string): Promise<number> {
  const { rows } = await list(org, DIGESTS, {
    fetchXml: `<fetch aggregate="true"><entity name="cat_agentdebuggerdigest"><attribute name="cat_agentdebuggerdigestid" aggregate="count" alias="n"/>`
      + `<filter><condition attribute="partitionid" operator="eq" value="${partitionOf(a)}"/><condition attribute="cat_runidentifier" operator="eq" value="${run}"/></filter></entity></fetch>`,
  });
  return Number(rows[0]?.n ?? 0);
}

/** Why the published run couldn't analyze some conversations: each reason and how many it applies to, most first. */
export async function loadFailures(org: Org, a: SavedAnalysis): Promise<[string, number][]> {
  if (!a.run || !a.notAnalyzed) return [];
  const { rows } = await list(org, DIGESTS, {
    fetchXml: `<fetch aggregate="true"><entity name="cat_agentdebuggerdigest"><attribute name="cat_agentdebuggerdigestid" aggregate="count" alias="n"/>`
      + `<attribute name="cat_errormessage" groupby="true" alias="reason"/>`
      + `<filter><condition attribute="partitionid" operator="eq" value="${partitionOf(a)}"/><condition attribute="cat_runidentifier" operator="eq" value="${a.run}"/>`
      + `<condition attribute="cat_analysisstatuscode" operator="in"><value>${NOT_ANALYZED}</value><value>${DEFERRED}</value></condition></filter></entity></fetch>`,
  });
  // Messages name the row and where parsing stopped; the banner groups by the reason itself.
  const general = (m: string) => {
    const s = m.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s?/gi, "").replace(/\s+/g, " ").trim();
    const end = s.search(/\.\s/);
    return end > 0 ? s.slice(0, end + 1) : s;
  };
  const totals = new Map<string, number>();
  for (const r of rows) { const why = general(str(r.reason) ?? "Unknown error."); totals.set(why, (totals.get(why) ?? 0) + Number(r.n ?? 0)); }
  return [...totals].sort((x, y) => y[1] - x[1]);
}

/** The JSON leaves out what the row's columns hold (and the agent's name); put it back. */
function unpack(r: Row, agent: string): ConversationDigest {
  const body = JSON.parse(String(r.cat_digest)) as Partial<ConversationDigest>;
  return { ...body, agent, transcriptName: body.transcriptName ?? str(r.cat_name) ?? "", start: str(r.cat_conversationstart) ?? "" } as ConversationDigest;
}

/** A digest row: its id (to merge repeated reads), when it was last written, and the conversation. */
export interface DigestRow { id: string; createdOn: string; digest: ConversationDigest }

export interface DigestTimeShard {
  from: string;
  to: string;
  inclusiveEnd: boolean;
}

/** Splits a large published date range into disjoint parallel slices so Dataverse elastic paging runs concurrently. */
export function buildDigestTimeShards(fromIso: string, toIso: string, estimatedCount: number): DigestTimeShard[] | null {
  if (estimatedCount <= DIGEST_PAGE) return null;
  const start = Date.parse(fromIso);
  const end = Date.parse(toIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < MIN_SHARD_SPAN_MS) return null;
  const count = Math.min(DIGEST_MAX_SHARDS, Math.max(2, Math.ceil(estimatedCount / DIGEST_PAGE)));
  const shards: DigestTimeShard[] = [];
  for (let i = 0; i < count; i++) {
    const from = i === 0 ? fromIso : new Date(Math.round(start + ((end - start) * i) / count)).toISOString();
    const to = i === count - 1 ? toIso : new Date(Math.round(start + ((end - start) * (i + 1)) / count)).toISOString();
    shards.push({ from, to, inclusiveEnd: i === count - 1 });
  }
  return shards;
}

/**
 * A run's conversations. With `since`, the run in progress: digests it wrote at or after that time (an upsert keeps the
 * row's createdon, so this follows modifiedon). Otherwise the published run: the agent's digests whose conversation
 * started in the run's period and that this run wrote or a later run rewrote (after it was published). A digest an
 * earlier run wrote and this one didn't is left out: its transcript has since been deleted.
 */
export async function loadDigests(org: Org, a: SavedAnalysis, run: string, agent: string, since?: string, onPage?: (rows: DigestRow[]) => void): Promise<DigestRow[]> {
  const live = since !== undefined || run !== a.run;
  const analyzed = ` and cat_analysisstatuscode eq ${ANALYZED}`;
  const partitionId = partitionOf(a);
  const out: DigestRow[] = [];
  const seenIds = new Set<string>();

  const readRange = async (filter: string) => {
    const seenTokens = new Set<string>();
    let skipToken: string | undefined;
    for (;;) {
      const page = await list(org, DIGESTS, {
        select: "cat_agentdebuggerdigestid,modifiedon,cat_name,cat_conversationstart,cat_digest",
        filter, pageSize: DIGEST_PAGE, skipToken, partitionId,
      });
      const got: DigestRow[] = [];
      for (const r of page.rows) {
        const id = String(r.cat_agentdebuggerdigestid);
        if (seenIds.has(id)) continue;
        try {
          const row = { id, createdOn: str(r.modifiedon) ?? "", digest: unpack(r, agent) };
          seenIds.add(id);
          got.push(row);
        } catch { /* an unreadable digest is skipped, not fatal */ }
      }
      if (got.length) {
        out.push(...got);
        onPage?.(got);
      }
      if (!page.next || seenTokens.has(page.next)) break;
      seenTokens.add(page.next);
      skipToken = page.next;
    }
  };

  if (live) {
    await readRange(`cat_runidentifier eq '${run}'${since ? ` and modifiedon ge ${since}` : ""}${analyzed}`);
    return out;
  }

  const runClause = ` and (cat_runidentifier eq '${run}'${a.savedOn ? ` or modifiedon gt ${a.savedOn}` : ""})${analyzed}`;
  const shards = buildDigestTimeShards(a.from, a.to, a.conversations);
  if (shards) {
    await Promise.all(
      shards.map((shard) =>
        readRange(`cat_conversationstart ge ${shard.from} and cat_conversationstart ${shard.inclusiveEnd ? "le" : "lt"} ${shard.to}${runClause}`),
      ),
    );
    return out;
  }

  await readRange(`cat_conversationstart ge ${a.from} and cat_conversationstart le ${a.to}${runClause}`);
  return out;
}
