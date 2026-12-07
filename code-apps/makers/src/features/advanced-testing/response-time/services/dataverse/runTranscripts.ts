/**
 * Reads one run's conversation transcript from the agent's environment and turns it into timed steps. Only the agent's
 * own transcript counts: an agent that calls a connected agent has a second transcript whose name starts with the same
 * conversation id (same rule as the Enrich Agent Time flow). That connected agent's transcript gives the steps shown in
 * its box, as Agent Debugger reads them.
 */
import type { RunSteps, RunStepsTarget } from "../../models/types";
import { botIdOf } from "../../models/types";
import { parseRunSteps, withConnectedAgentSteps } from "../../utils/transcriptSteps";
import { DataverseError, listRecords, normalizeOrgUrl } from "./dataverseGateway";

export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Conversation ids are GUIDs or similar tokens; anything else isn't put into an OData filter or a query. */
export const CONVERSATION_ID = /^[A-Za-z0-9_.:-]{8,128}$/;
/** A connected agent's conversation id: the run's, its session's and sometimes its own joined by "_". */
const CHILD_CONVERSATION_ID = /^[A-Za-z0-9_.:-]{8,400}$/;
/** A long conversation is split into 1 MB records; more than this isn't one prompt's conversation or connected agent call. */
const MAX_TRANSCRIPT_RECORDS = 20;

interface TranscriptRow { content?: string | null; conversationstarttime?: string | null; metadata?: string | null }

export async function loadRunSteps(target: RunStepsTarget): Promise<RunSteps> {
  const org = normalizeOrgUrl(target.environmentUrl ?? "");
  const botId = botIdOf(target.agentId);
  // The run's saved details are incomplete (an old or edited row): nothing to read, and trying again can't help.
  const invalid = (what: string) => new DataverseError(`This run's steps can't be shown because its ${what} is missing or not valid.`, { retryable: false });
  if (!/^https:\/\/[^/]+$/i.test(org)) throw invalid("agent environment");
  if (!GUID.test(botId)) throw invalid("agent");
  if (!CONVERSATION_ID.test(target.conversationId)) throw invalid("conversation");
  const rows = await listRecords<TranscriptRow>(org, "conversationtranscripts", {
    select: ["content", "conversationstarttime", "metadata"],
    filter: `startswith(name, '${target.conversationId}') and _bot_conversationtranscriptid_value eq ${botId}`,
    // The latest transcript of the conversation holds its last message (same order as Agent Debugger), with all its records.
    orderBy: "conversationstarttime desc,createdon desc",
    top: MAX_TRANSCRIPT_RECORDS,
    maxRecords: MAX_TRANSCRIPT_RECORDS,
  });
  const steps = parseRunSteps(latestTranscript(rows), target.conversationId);
  return withConnectedAgentSteps(steps, await connectedAgentTranscripts(org, steps));
}

/** A record's position in its split transcript (Metadata.BatchId: 0, 1, …), or null when it has none. */
function batchId(row: TranscriptRow): number | null {
  try {
    const id = (JSON.parse(row.metadata ?? "") as { BatchId?: unknown } | null)?.BatchId;
    return typeof id === "number" && Number.isFinite(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * The content of the conversation's latest transcript; null when none is saved yet. Copilot Studio saves a transcript over
 * 1 MB as several records with the same start time: their activities are merged in order, so the prompt and the final
 * answer are both read when they're in different records (a Microsoft Copilot Harness agent's thinking traces can
 * put the prompt in the first record and the answer in the second).
 */
function latestTranscript(rows: TranscriptRow[]): string | null {
  if (rows.length === 0) return null;
  const records = rows.filter((r) => r.conversationstarttime === rows[0].conversationstarttime);
  if (records.length === 1) return records[0].content ?? "";
  // Oldest first: by BatchId, or the reverse of the newest-first order read when a record has none.
  const ordered = records.every((r) => batchId(r) !== null)
    ? [...records].sort((a, b) => (batchId(a) ?? 0) - (batchId(b) ?? 0))
    : [...records].reverse();
  const activities = ordered.flatMap((r) => {
    try {
      const parsed = JSON.parse(r.content ?? "") as { activities?: unknown } | null;
      return Array.isArray(parsed?.activities) ? parsed.activities : [];
    } catch {
      return [];
    }
  });
  // No record could be read: unreadable, as one empty record is.
  return activities.length ? JSON.stringify({ activities }) : "";
}

/**
 * Each connected agent's transcript records (content, in order), by its conversation id, as Agent Debugger fetches them
 * (connected-agent-service.ts fetchConnectedAgentTranscript). One that can't be read (not saved yet, no access) leaves
 * the agent's box empty rather than failing the run's steps.
 */
async function connectedAgentTranscripts(org: string, steps: RunSteps): Promise<Map<string, string[]>> {
  const ids = [...new Set(steps.steps.flatMap((s) => (s.childConversationId && CHILD_CONVERSATION_ID.test(s.childConversationId) ? [s.childConversationId] : [])))];
  const found = await Promise.all(ids.map(async (id) => {
    try {
      const records = await listRecords<{ content?: string | null }>(org, "conversationtranscripts", {
        select: ["content"],
        filter: `contains(name, '${id}')`,
        orderBy: "conversationstarttime asc,createdon asc",
        top: MAX_TRANSCRIPT_RECORDS,
        maxRecords: MAX_TRANSCRIPT_RECORDS,
      });
      return [id, records.flatMap((r) => (r.content ? [r.content] : []))] as const;
    } catch {
      return [id, []] as const;
    }
  }));
  return new Map(found.filter(([, contents]) => contents.length > 0).map(([id, contents]) => [id, [...contents]]));
}