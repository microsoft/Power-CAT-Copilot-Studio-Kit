/**
 * Maps Response Analyzer Dataverse rows (cat_responseanalyzerrun / cat_responseanalyzerresult) to domain objects (and back for create).
 * Run status and per-prompt results are derived from result rows; statistics stay in the app.
 */
import type {
  AgentTimeStatus,
  Benchmark,
  BenchmarkRun,
  BenchmarkStatus,
  DataSource,
  NewBenchmarkInput,
  PromptRunResult,
  PromptSource,
  ResponseTimeAgent,
  ResultStatus,
} from "../../models/types";
import { DEFAULT_RUN_COUNT, agentKey, effectiveDataSource } from "../../models/types";
import { shortServiceText } from "../../utils/serviceErrors";
import {
  AGENT_ERROR_PREFIX, AGENT_ERROR_REPLY, AGENT_HARNESS_CODE, AGENT_NOT_CALLED_REPLY, AGENT_TIME_STATUS_CODE, DATA_SOURCE_CODE, RECORD_TTL_SECONDS,
  RESULT, RESULT_STATUS_CODE, TEST, TEST_STATUS_CODE,
} from "./schema";

export type TestRow = Record<string, unknown>;
export type ResultRow = Record<string, unknown>;

interface StoredPrompt {
  index: number;
  text: string;
  source: PromptSource;
}

function invert<K extends string>(map: Record<K, number>): Map<number, K> {
  return new Map(Object.entries(map).map(([k, v]) => [v as number, k as K]));
}
/** Each prompt's source, kept in the run's prompts JSON (not a column). */
const PROMPT_SOURCE_CODE: Record<PromptSource, number> = { recent: 1, manual: 2, evaluation: 3, kitTestSet: 4 };
const DATA_SOURCE_BY_CODE = invert<DataSource>(DATA_SOURCE_CODE);
const PROMPT_SOURCE_BY_CODE = invert<PromptSource>(PROMPT_SOURCE_CODE);
const TEST_STATUS_BY_CODE = invert<BenchmarkStatus>(TEST_STATUS_CODE);
// "error" isn't stored: an agent error is saved as Failed with an "Agent error:" reason.
const RESULT_STATUS_BY_CODE = invert<Exclude<ResultStatus, "error">>(RESULT_STATUS_CODE);
const AGENT_TIME_STATUS_BY_CODE = invert<AgentTimeStatus>(AGENT_TIME_STATUS_CODE);

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
/** A saved link, only when it's an https URL (it's opened from the page). */
const httpsUrl = (v: string | null): string | null => (v && /^https:\/\/[^\s]+$/i.test(v.trim()) ? v.trim() : null);

export const TEST_SELECT: string[] = [
  TEST.id, TEST.name, TEST.agentConfigLookup, TEST.agentName, TEST.agentId, TEST.environmentId, TEST.environmentUrl, TEST.agentHarness,
  TEST.dataSource, TEST.promptsJson, TEST.status, TEST.startedOn, TEST.modifiedOn, TEST.completedRuns, TEST.completedOn, TEST.lastError, TEST.flowRunUrl,
];

export const RESULT_SELECT: string[] = [
  RESULT.testLookup, RESULT.promptIndex, RESULT.runIndex, RESULT.status, RESULT.agentMs,
  RESULT.agentTimeStatus, RESULT.startedOn, RESULT.conversationId, RESULT.error, RESULT.lastResponse, RESULT.credits,
];

/** Parses cat_promptsjson; invalid JSON yields no prompts rather than failing the whole list. */
export function parseStoredPrompts(json: unknown): StoredPrompt[] {
  if (typeof json !== "string") return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<number>();
    return parsed
      .filter((p): p is Record<string, unknown> => typeof p === "object" && p !== null && typeof (p as { text?: unknown }).text === "string")
      .filter((p) => {
        // Duplicate indexes would merge results of different prompts; keep the first.
        if (typeof p.index !== "number" || seen.has(p.index)) return false;
        seen.add(p.index);
        return true;
      })
      .map((p) => ({
        index: p.index as number,
        text: p.text as string,
        source: PROMPT_SOURCE_BY_CODE.get(Number(p.sourceCode)) ?? "manual",
      }));
  } catch {
    return [];
  }
}

/**
 * Where a run's agent times are read, as the Enrich Agent Time flow decides: Application Insights for Application Insights
 * runs of standard harness agents (Microsoft Copilot Harness agents send no agent telemetry), otherwise the transcript.
 */
function agentTimeSourceOf(test: TestRow): DataSource {
  return Number(test[TEST.dataSource]) === DATA_SOURCE_CODE.appInsights && Number(test[TEST.agentHarness]) !== AGENT_HARNESS_CODE.githubCopilot
    ? "appInsights" : "transcripts";
}

/** One prompt call of a run; `timeSource` is where the run's agent times are read (agentTimeSourceOf). */
export function toRunResult(row: ResultRow | undefined, runIndex: number, timeSource: DataSource): PromptRunResult {
  if (!row) {
    return { runIndex, status: "pending", agentMs: null, agentTimeStatus: "pending", agentTimeSource: null };
  }
  const stored = RESULT_STATUS_BY_CODE.get(Number(row[RESULT.status])) ?? "pending";
  // A service's error the flow saved: its first part only (no exception trace).
  const savedError = str(row[RESULT.error]);
  const error = savedError ? shortServiceText(savedError) : savedError;
  const reply = str(row[RESULT.lastResponse]);
  // The action refused the agent and its message was saved as the reply: the agent never ran (no conversation, no
  // transcript, no agent time), so it's a failed call, not the agent's answer.
  if (stored === "success" && reply && AGENT_NOT_CALLED_REPLY.test(reply)) {
    const microsoft = reply.replace(/\s*\[[^\]]*\]\([^)]*\)/g, "").trim();
    return {
      runIndex, status: "failed", agentMs: null, agentTimeStatus: "unavailable", agentTimeSource: null, conversationId: null, startedOn: str(row[RESULT.startedOn]), reply: null,
      error: "Microsoft didn't run this agent: the action used to call it doesn't support this agent, so no conversation or transcript was "
        + `created and this call isn't counted. Error: "${microsoft}"`,
    };
  }
  // The flows save an agent error as Failed with "Agent error: ..."; results saved before that only have the reply.
  const agentError = (stored === "failed" && Boolean(error?.startsWith(AGENT_ERROR_PREFIX)))
    || (stored === "success" && Boolean(reply?.includes(AGENT_ERROR_REPLY)));
  const agentMs = agentError ? null : num(row[RESULT.agentMs]);
  return {
    runIndex,
    status: agentError ? "error" : stored,
    agentMs,
    agentTimeStatus: agentMs !== null ? "done" : (AGENT_TIME_STATUS_BY_CODE.get(Number(row[RESULT.agentTimeStatus])) ?? "pending"),
    agentTimeSource: agentMs !== null ? timeSource : null,
    conversationId: str(row[RESULT.conversationId]),
    startedOn: str(row[RESULT.startedOn]),
    error: agentError && !error ? `${AGENT_ERROR_PREFIX} ${reply}` : error,
    reply,
    credits: num(row[RESULT.credits]),
  };
}

/** The run's agent configuration (Agent configuration lookup; always in this Kit). */
function appInsightsConfigOf(test: TestRow): Benchmark["appInsightsConfig"] {
  const linked = str(test[TEST.agentConfigLookup]);
  return linked ? { configId: linked } : undefined;
}

/**
 * Number of runs of a run row. It isn't stored: the runner flows send the "Number of runs" setting when the run starts.
 * A completed run sent all of its runs (Completed Runs); otherwise the current setting, or more when the run already has
 * more (the setting was lowered since).
 */
function runCountOf(status: BenchmarkStatus, completedRuns: number, runsWithResults: number, settingRunCount: number): number {
  if (status === "completed" && completedRuns > 0) return Math.max(completedRuns, runsWithResults);
  return Math.max(settingRunCount, completedRuns, runsWithResults, 1);
}

/** Builds a Benchmark from its test row and (all or none of) its result rows; `settingRunCount` = the Number of runs setting. */
export function toBenchmark(test: TestRow, results: ResultRow[], settingRunCount: number = DEFAULT_RUN_COUNT): Benchmark {
  // A run row is created as Running (the runner flows start on it); without a known status it's shown as such.
  const status = TEST_STATUS_BY_CODE.get(Number(test[TEST.status])) ?? "running";
  const byKey = new Map<string, ResultRow>();
  const runStarts = new Map<number, string>();
  let runsWithResults = 0;
  for (const r of results) {
    const runIndex = num(r[RESULT.runIndex]);
    const promptIndex = num(r[RESULT.promptIndex]);
    if (runIndex === null || promptIndex === null) continue;
    byKey.set(`${promptIndex}:${runIndex}`, r);
    runsWithResults = Math.max(runsWithResults, runIndex + 1);
    const started = str(r[RESULT.startedOn]);
    const prev = runStarts.get(runIndex);
    if (started && (!prev || started < prev)) runStarts.set(runIndex, started);
  }
  const storedCompleted = num(test[TEST.completedRuns]) ?? 0;
  const runCount = runCountOf(status, storedCompleted, runsWithResults, settingRunCount);
  const completedRuns = Math.min(storedCompleted, runCount);

  const runs: BenchmarkRun[] = Array.from({ length: runCount }, (_, index) => ({
    index,
    status: index < completedRuns ? "complete" : runStarts.has(index) && status === "running" ? "running" : "pending",
    startedOn: runStarts.get(index) ?? null,
  }));

  const timeSource = agentTimeSourceOf(test);
  const prompts = parseStoredPrompts(test[TEST.promptsJson]).map((p) => ({
    index: p.index,
    text: p.text,
    source: p.source,
    runs: Array.from({ length: runCount }, (_, runIndex) => toRunResult(byKey.get(`${p.index}:${runIndex}`), runIndex, timeSource)),
  }));

  return {
    id: String(test[TEST.id]),
    agentId: agentKey(str(test[TEST.agentId]) ?? "", str(test[TEST.environmentId]) ?? ""),
    agentName: str(test[TEST.agentName]) ?? str(test[TEST.name]) ?? "Unknown agent",
    harness: Number(test[TEST.agentHarness]) === AGENT_HARNESS_CODE.githubCopilot ? "githubCopilot" : "standard",
    environmentUrl: str(test[TEST.environmentUrl]) ?? undefined,
    dataSource: DATA_SOURCE_BY_CODE.get(Number(test[TEST.dataSource])) ?? "transcripts",
    status,
    startedOn: str(test[TEST.startedOn]) ?? new Date(0).toISOString(),
    completedOn: str(test[TEST.completedOn]),
    // While running: the runner's last progress save (it waits WAIT_BETWEEN_RUNS_MINUTES after it before the next run).
    updatedOn: status === "running" ? str(test[TEST.modifiedOn]) : null,
    lastError: status === "failed" ? shortServiceText(str(test[TEST.lastError]) ?? "") || null : null,
    flowRunUrl: httpsUrl(str(test[TEST.flowRunUrl])),
    appInsightsConfig: appInsightsConfigOf(test),
    runs,
    prompts,
  };
}

/**
 * Row for a new test. Creating it (status Running) triggers the runner flow, which sends all runs (the "Number of runs"
 * setting) with WAIT_BETWEEN_RUNS_MINUTES between them. Elastic table: it's deleted RECORD_TTL_SECONDS after its last change.
 * The harness code picks the runner: the cloud flow calls the agent by schema name, the Copilot Studio
 * workflow (Microsoft Copilot Harness) by agent id; both use the environment id. The Agent Insights
 * configuration is linked only when agent time comes from Application Insights.
 */
export function toNewTestRow(id: string, input: NewBenchmarkInput, agent: ResponseTimeAgent, now: Date): Record<string, unknown> {
  const prompts = input.prompts.map((p, index) => ({ index, text: p.text, sourceCode: PROMPT_SOURCE_CODE[p.source] }));
  const dataSource = effectiveDataSource(agent.dataSource, input.dataSource);
  return {
    [TEST.id]: id,
    [TEST.name]: `${agent.name.slice(0, 180)} · ${now.toISOString().slice(0, 16).replace("T", " ")}`,
    ...(dataSource === "appInsights" && agent.appInsightsConfigId
      ? { [TEST.agentConfigBind]: `/cat_copilotconfigurations(${agent.appInsightsConfigId})` }
      : {}),
    [TEST.agentName]: agent.name.slice(0, 200),
    [TEST.agentId]: agent.botId,
    [TEST.agentSchemaName]: agent.schemaName,
    [TEST.environmentId]: agent.environmentId,
    [TEST.environmentUrl]: agent.environmentUrl,
    [TEST.agentHarness]: agent.harness === "githubCopilot" ? AGENT_HARNESS_CODE.githubCopilot : AGENT_HARNESS_CODE.standard,
    [TEST.dataSource]: DATA_SOURCE_CODE[dataSource],
    [TEST.promptsJson]: JSON.stringify(prompts),
    [TEST.status]: TEST_STATUS_CODE.running,
    [TEST.completedRuns]: 0,
    [TEST.ttl]: RECORD_TTL_SECONDS,
  };
}
