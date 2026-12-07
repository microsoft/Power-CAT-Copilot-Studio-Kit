/**
 * Prompt discovery for a new test, read from the agent's own environment (its Dataverse URL): conversation transcripts
 * and Copilot Studio evaluation test sets (botcomponent componenttype 19); Copilot Studio Kit test sets
 * (cat_copilottestset / cat_copilottest) from the Kit environment the app runs in (the Kit isn't necessarily installed
 * in the agent's environment). Application Insights isn't a prompt source: it's only read for agent time and run
 * details. Nothing is written.
 */
import type { CandidatePrompt, EvaluationTestSet, RecentPromptsResult, ResponseTimeAgent } from "../../models/types";
import { isMultiTurnCase, uniqueEvaluationPrompts } from "../../utils/evaluationPrompts";
import { KIT_MULTI_TURN, uniqueKitTestPrompts } from "../../utils/kitTestPrompts";
import type { KitTestRow } from "../../utils/kitTestPrompts";
import { extractUserTurns, rankRecentPrompts } from "../../utils/recentPrompts";
import { CURRENT_ORG, DataverseError, listRecords, normalizeOrgUrl } from "./dataverseGateway";
import { rawErrorText } from "./dataverseErrors";

const LOOKBACK_DAYS = 30;
const MAX_TRANSCRIPTS = 200;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface BotComponentRow {
  botcomponentid: string;
  name?: string;
  data?: string;
  _parentbotcomponentid_value?: string;
}

function agentOrg(agent: ResponseTimeAgent): string {
  const org = normalizeOrgUrl(agent.environmentUrl);
  if (!/^https:\/\/[^/]+$/i.test(org)) {
    throw new DataverseError(`The prompts of "${agent.name}" can't be loaded because its environment couldn't be identified. Refresh the agents list, then try again.`, { retryable: false });
  }
  return org;
}

function agentTarget(agent: ResponseTimeAgent): { org: string; botId: string } {
  const org = agentOrg(agent);
  const botId = agent.botId.trim();
  if (!GUID.test(botId)) {
    throw new DataverseError(`The prompts of "${agent.name}" can't be loaded because the agent couldn't be identified. Refresh the agents list, then try again.`, { retryable: false });
  }
  return { org, botId };
}

/** Most frequent first messages (at most `limit`) of the agent's conversations in its transcripts (last 30 days). */
export async function recentPromptsFromTranscripts(agent: ResponseTimeAgent, limit: number): Promise<CandidatePrompt[]> {
  const { org, botId } = agentTarget(agent);
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString();
  const rows = await listRecords<{ content?: string }>(org, "conversationtranscripts", {
    select: ["content"],
    filter: `_bot_conversationtranscriptid_value eq ${botId} and createdon ge ${since}`,
    orderBy: "createdon desc",
    maxRecords: MAX_TRANSCRIPTS,
  });
  return rankRecentPrompts(rows.map((r) => extractUserTurns(r.content)), limit);
}

/**
 * Recent questions (at most `limit`) for the "Conversation transcripts" prompt input: the most frequent first messages
 * of the agent's conversations in its transcripts (last 30 days), whatever the response time input.
 */
export async function discoverRecentPrompts(agent: ResponseTimeAgent, limit: number): Promise<RecentPromptsResult> {
  return { prompts: await recentPromptsFromTranscripts(agent, limit) };
}

/** Evaluation components of the agent (test sets and their cases), read once per call. */
async function loadEvaluationComponents(agent: ResponseTimeAgent): Promise<BotComponentRow[]> {
  const { org, botId } = agentTarget(agent);
  return listRecords<BotComponentRow>(org, "botcomponents", {
    select: ["botcomponentid", "name", "data", "_parentbotcomponentid_value"],
    filter: `_parentbotid_value eq ${botId} and componenttype eq 19`,
    orderBy: "createdon asc",
    maxRecords: 2000,
  });
}

const isTestSet = (row: BotComponentRow) => /^\s*kind:\s*EvaluationSet\b/.test(row.data ?? "");
// Ids can come back in different letter case (lookup value vs primary key), so they're compared case-insensitively.
const sameId = (a: string | undefined, b: string | undefined) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/** The agent's evaluation test sets that have single-message test cases (sets without any aren't offered). */
export async function listEvaluationTestSets(agent: ResponseTimeAgent): Promise<EvaluationTestSet[]> {
  const rows = await loadEvaluationComponents(agent);
  return rows.filter(isTestSet).map((set) => ({
    id: set.botcomponentid,
    name: set.name || "Untitled test set",
    // Multi-turn cases aren't used (single messages only), so they aren't counted.
    caseCount: rows.filter((r) => sameId(r._parentbotcomponentid_value, set.botcomponentid) && !isMultiTurnCase(r.data)).length,
  })).filter((set) => set.caseCount > 0);
}

export async function evaluationPrompts(agent: ResponseTimeAgent, testSetId: string): Promise<CandidatePrompt[]> {
  const rows = await loadEvaluationComponents(agent);
  return uniqueEvaluationPrompts(rows.filter((r) => sameId(r._parentbotcomponentid_value, testSetId)).map((r) => r.data));
}

const KIT_TEST_SELECT: (keyof KitTestRow)[] = ["cat_copilottestid", "cat_name", "cat_testutterance", "cat_order", "cat_testtypecode", "_cat_parent_value"];
const MAX_KIT_TESTS = 2000;
const NOT_MULTI_TURN = `(cat_testtypecode eq null or cat_testtypecode ne ${KIT_MULTI_TURN})`;

/** Raised when the agent's Kit is older than multi-turn tests (no cat_parent column on cat_copilottest). */
class NoParentColumnError extends Error {}

/**
 * Reads a Kit table in the Kit environment the app runs in (test sets aren't tied to an agent). An older Kit without
 * multi-turn tests has no cat_parent column ("Could not find a property named ...").
 */
async function listKitRecords<T>(entitySet: string, options: Parameters<typeof listRecords>[2]): Promise<T[]> {
  try {
    return await listRecords<T>(CURRENT_ORG, entitySet, options);
  } catch (error) {
    if (/could not find a property named '_?cat_parent(_value)?'/i.test(rawErrorText(error))) throw new NoParentColumnError(rawErrorText(error));
    throw error;
  }
}

/** Runs the query with the multi-turn (cat_parent) parts; with an older Kit that has no such column, without them. */
async function withOlderKitFallback<T>(withParent: () => Promise<T>, withoutParent: () => Promise<T>): Promise<T> {
  try {
    return await withParent();
  } catch (error) {
    if (error instanceof NoParentColumnError) return withoutParent();
    throw error;
  }
}

/** Active Kit test sets of the Kit environment that have single-message test cases, with their number. */
export async function listKitTestSets(): Promise<EvaluationTestSet[]> {
  const [sets, tests] = await Promise.all([
    listKitRecords<{ cat_copilottestsetid: string; cat_name?: string }>("cat_copilottestsets", {
      select: ["cat_copilottestsetid", "cat_name"], filter: "statecode eq 0", orderBy: "cat_name asc", maxRecords: 500,
    }),
    // Test cases = single-message tests: multi-turn tests and their child tests aren't used. Older Kits have no child tests.
    withOlderKitFallback(
      () => listKitRecords<{ _cat_copilottestsetid_value?: string }>("cat_copilottests", {
        select: ["_cat_copilottestsetid_value"], filter: `statecode eq 0 and _cat_parent_value eq null and ${NOT_MULTI_TURN}`, maxRecords: 20_000,
      }),
      () => listKitRecords<{ _cat_copilottestsetid_value?: string }>("cat_copilottests", {
        select: ["_cat_copilottestsetid_value"], filter: `statecode eq 0 and ${NOT_MULTI_TURN}`, maxRecords: 20_000,
      }),
    ),
  ]);
  const counts = new Map<string, number>();
  for (const t of tests) {
    const id = t._cat_copilottestsetid_value?.toLowerCase();
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return sets.map((set) => ({
    id: set.cat_copilottestsetid,
    name: set.cat_name || "Untitled test set",
    caseCount: counts.get(set.cat_copilottestsetid.toLowerCase()) ?? 0,
  })).filter((set) => set.caseCount > 0);
}

/** Unique single-message prompts of a Kit test set (multi-turn tests and their child tests are skipped). */
export async function kitTestSetPrompts(testSetId: string): Promise<CandidatePrompt[]> {
  if (!GUID.test(testSetId)) throw new DataverseError("This Kit test set couldn't be found. Select the test set again.", { retryable: false });
  const filter = `_cat_copilottestsetid_value eq ${testSetId} and statecode eq 0`;
  const tests = await withOlderKitFallback(
    () => listKitRecords<KitTestRow>("cat_copilottests", { select: KIT_TEST_SELECT, filter, maxRecords: MAX_KIT_TESTS }),
    () => listKitRecords<KitTestRow>("cat_copilottests", {
      select: KIT_TEST_SELECT.filter((c) => c !== "_cat_parent_value"), filter, maxRecords: MAX_KIT_TESTS,
    }),
  );
  return uniqueKitTestPrompts(tests);
}
