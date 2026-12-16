/**
 * Activity counts of a Copilot Studio evaluation run, read from the agent's
 * Application Insights telemetry. A model change can make the agent do more
 * (or less) for the same test cases — more topics, tool and flow calls or
 * generative answers — which drives Copilot Credits for standard agents.
 *
 * Copilot Studio evaluations log their conversations on the
 * `pva-maker-evaluation` channel. A run's conversations are the ones that
 * started on that channel for the agent (its schema name, the recipient of the
 * user's messages) between the run's start and end.
 */

import type { EvaluationRunVM } from './model-assessment';

export const EVALUATION_CHANNEL = 'pva-maker-evaluation';

/** Events of a conversation can be logged a little after the run is marked complete. */
const TRAILING_MINUTES = 15;
/** Runs longer than this are capped, so one query never scans an unbounded range. */
const MAX_WINDOW_MS = 6 * 60 * 60_000;
/** Application Insights usually has the events within minutes of the run. */
export const INGESTION_DELAY_MS = 10 * 60_000;
export const ACTIVITY_ROW_LIMIT = 10_000;

const SCHEMA = /^[A-Za-z0-9_.-]+$/;

export type ActivityKey =
  | 'testCases'
  | 'userQuestions'
  | 'agentMessages'
  | 'topicsTriggered'
  | 'toolCalls'
  | 'generativeAnswers'
  | 'knowledgeNodes'
  | 'agentFlowCalls'
  | 'promptToolCalls'
  | 'otherTopicNodes'
  | 'errors'
  | 'unclassified';

export interface ActivityDefinition {
  key: ActivityKey;
  label: string;
  group: 'Context' | 'Agent actions' | 'Generative answers' | 'Agent flow actions' | 'Text and generative AI tools' | 'Other';
  description: string;
  /** Counts that drive Copilot Credits for standard agents. */
  creditDriver: boolean;
}

export const ACTIVITY_DEFINITIONS: readonly ActivityDefinition[] = [
  { key: 'testCases', label: 'Test case conversations', group: 'Context', creditDriver: false,
    description: 'Evaluation conversations found for the run.' },
  { key: 'userQuestions', label: 'User questions', group: 'Context', creditDriver: false,
    description: 'Messages the evaluation sent to the agent.' },
  { key: 'agentMessages', label: 'Agent messages', group: 'Context', creditDriver: false,
    description: 'Messages the agent sent back.' },
  { key: 'topicsTriggered', label: 'Topics triggered', group: 'Agent actions', creditDriver: true,
    description: 'Topics that started, including system topics.' },
  { key: 'toolCalls', label: 'Tool calls', group: 'Agent actions', creditDriver: true,
    description: 'Connector, HTTP, MCP server and other tool calls.' },
  { key: 'generativeAnswers', label: 'Generative answers', group: 'Generative answers', creditDriver: true,
    description: 'Answers generated from knowledge.' },
  { key: 'knowledgeNodes', label: 'Knowledge search nodes', group: 'Generative answers', creditDriver: false,
    description: 'Generative answers nodes that ran in topics.' },
  { key: 'agentFlowCalls', label: 'Agent flow calls', group: 'Agent flow actions', creditDriver: true,
    description: 'Agent flows the agent ran.' },
  { key: 'promptToolCalls', label: 'Prompt tool calls', group: 'Text and generative AI tools', creditDriver: true,
    description: 'Prompts (AI Builder) the agent ran.' },
  { key: 'otherTopicNodes', label: 'Other topic nodes', group: 'Other', creditDriver: false,
    description: 'Messages, conditions, variables and other topic nodes.' },
  { key: 'errors', label: 'Errors', group: 'Other', creditDriver: false,
    description: 'Errors the agent logged.' },
  { key: 'unclassified', label: 'Other events', group: 'Other', creditDriver: false,
    description: 'Telemetry that does not fit another row.' },
];

export type ActivityCounts = Record<ActivityKey, number>;

export interface RunActivitiesVM {
  runId: string;
  counts: ActivityCounts;
  /** The query hit its row limit, so counts may be low. */
  truncated?: boolean;
}

export const emptyCounts = (): ActivityCounts =>
  Object.fromEntries(ACTIVITY_DEFINITIONS.map((d) => [d.key, 0])) as ActivityCounts;

export interface ActivityWindow {
  start: string;
  end: string;
}

/** The run's time range: from its request (or start) to its completion, capped at six hours. */
export function activityWindow(run: Pick<EvaluationRunVM, 'createdOn' | 'startedOn' | 'completedOn'>): ActivityWindow | undefined {
  const starts = [run.createdOn, run.startedOn].map((v) => Date.parse(v ?? '')).filter(Number.isFinite);
  const end = Date.parse(run.completedOn ?? '');
  if (starts.length === 0 || !Number.isFinite(end)) return undefined;
  const start = Math.min(...starts);
  if (end < start) return undefined;
  return {
    start: new Date(start).toISOString(),
    end: new Date(Math.min(end, start + MAX_WINDOW_MS)).toISOString(),
  };
}

export const isValidSchemaName = (schema: string | undefined): schema is string =>
  Boolean(schema && SCHEMA.test(schema));

/**
 * Activity rows of the run's evaluation conversations, one per conversation and
 * kind of event. `schema` must pass isValidSchemaName (it is put into the query).
 */
export function activitiesKql(schema: string, window: ActivityWindow): string {
  if (!isValidSchemaName(schema)) throw new Error('The agent schema name is not valid.');
  return [
    `let s = datetime(${window.start});`,
    `let e = datetime(${window.end});`,
    'let convs = customEvents',
    '| where timestamp between ((s - 2m) .. (e + 5m))',
    '| where name == "BotMessageReceived"',
    `| where tostring(customDimensions.channelId) == "${EVALUATION_CHANNEL}"`,
    `| where tostring(customDimensions.recipientName) == "${schema}"`,
    '| summarize firstTs = min(timestamp) by conversationId = tostring(customDimensions.conversationId)',
    '| where firstTs between (s .. e)',
    '| project conversationId;',
    'union customEvents, dependencies',
    `| where timestamp between ((s - 2m) .. (e + ${TRAILING_MINUTES}m))`,
    '| extend conversationId = tostring(customDimensions.conversationId)',
    '| where conversationId in (convs)',
    '| extend dependencyOperation = iff(itemType == "dependency", tostring(split(target, "/")[-1]), "")',
    '| summarize n = sum(itemCount) by conversationId, itemType, name, nodeKind = tostring(customDimensions.Kind), activityType = tostring(customDimensions.type), dependencyType = type, dependencyOperation',
    '| order by conversationId asc, itemType asc, name asc',
    `| take ${ACTIVITY_ROW_LIMIT}`,
  ].join('\n');
}

export interface ActivityRow {
  conversationId: string;
  itemType: string;
  name: string;
  nodeKind: string;
  activityType: string;
  dependencyType: string;
  /** Last segment of a dependency's target (the connector operation). */
  dependencyOperation: string;
  n: number;
}

/** Thrown when Application Insights answers with an error or something that is not a query result. */
export class ActivityQueryError extends Error {
  constructor(detail?: string) {
    super(detail
      ? `Application Insights returned an error: ${detail}`
      : "Application Insights' answer couldn't be read.");
    this.name = 'ActivityQueryError';
  }
}

interface QueryTable { columns?: { name?: string }[]; rows?: unknown[][] }

/** Rows of cat_ExecuteAppInsightsQueryWithConfig's cat_AppInsightsResponse. */
export function parseActivityResponse(response: unknown): ActivityRow[] {
  if (typeof response === 'string' && /^\s*Error\b/i.test(response)) {
    throw new ActivityQueryError(response.replace(/^\s*Error:?\s*/i, '').trim() || undefined);
  }
  let body: { tables?: QueryTable[]; error?: { message?: string; code?: string } };
  try {
    body = (typeof response === 'string' ? JSON.parse(response) : response) as typeof body;
  } catch {
    throw new ActivityQueryError();
  }
  if (body?.error) throw new ActivityQueryError(body.error.message || body.error.code || 'unknown error');
  const table = body?.tables?.[0];
  if (!table || !Array.isArray(table.rows)) throw new ActivityQueryError();
  const index = new Map((table.columns ?? []).map((c, i) => [c.name ?? '', i]));
  const cell = (row: unknown[], name: string) => row[index.get(name) ?? -1];
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return table.rows.map((row) => ({
    conversationId: text(cell(row, 'conversationId')),
    itemType: text(cell(row, 'itemType')),
    name: text(cell(row, 'name')),
    nodeKind: text(cell(row, 'nodeKind')),
    activityType: text(cell(row, 'activityType')),
    dependencyType: text(cell(row, 'dependencyType')),
    dependencyOperation: text(cell(row, 'dependencyOperation')),
    n: Math.max(0, Number(cell(row, 'n')) || 0),
  }));
}

const KNOWN_EVENTS = new Set(['BotMessageReceived', 'BotMessageSend', 'TopicStart', 'TopicEnd', 'TopicAction', 'GenerativeAnswers', 'OnErrorLog']);

type NodeCategory = 'knowledgeNodes' | 'agentFlowCalls' | 'promptToolCalls' | 'toolCalls' | 'otherTopicNodes';

/** The category of a topic node, from its Kind (the same rules as the customer query). */
export function topicNodeCategory(kind: string): NodeCategory {
  if (/searchandsummarize/i.test(kind)) return 'knowledgeNodes';
  if (/flow/i.test(kind)) return 'agentFlowCalls';
  if (/aibuilder|prompt/i.test(kind)) return 'promptToolCalls';
  if (/connector|http|mcp|skill|invoke/i.test(kind)) return 'toolCalls';
  return 'otherTopicNodes';
}

/**
 * Counts the run's activities. Flow and tool calls are counted from their
 * dependency telemetry (logged whether a topic or the orchestrator calls them);
 * for a conversation without such dependencies the matching topic nodes are
 * counted instead, so a call is never counted twice.
 */
export function countActivities(rows: ActivityRow[]): ActivityCounts {
  const counts = emptyCounts();
  const conversations = new Map<string, { nodes: Record<'agentFlowCalls' | 'toolCalls', number>; deps: Record<'agentFlowCalls' | 'toolCalls', number> }>();
  const of = (id: string) => {
    let c = conversations.get(id);
    if (!c) {
      c = { nodes: { agentFlowCalls: 0, toolCalls: 0 }, deps: { agentFlowCalls: 0, toolCalls: 0 } };
      conversations.set(id, c);
    }
    return c;
  };
  for (const row of rows) {
    const conversation = of(row.conversationId);
    if (row.itemType === 'dependency') {
      if (row.dependencyType === 'CloudFlow') conversation.deps.agentFlowCalls += row.n;
      else if (row.dependencyType === 'Connector') {
        // A connection check before the call is not a tool call of its own.
        if (!/test(connection)?$/i.test(row.dependencyOperation)) conversation.deps.toolCalls += row.n;
      }
      else counts.unclassified += row.n;
      continue;
    }
    switch (row.name) {
      case 'BotMessageReceived':
        if (row.activityType === 'message') counts.userQuestions += row.n;
        break;
      case 'BotMessageSend':
        counts.agentMessages += row.n;
        break;
      case 'TopicStart':
        counts.topicsTriggered += row.n;
        break;
      case 'GenerativeAnswers':
        counts.generativeAnswers += row.n;
        break;
      case 'OnErrorLog':
        counts.errors += row.n;
        break;
      case 'TopicAction': {
        const category = topicNodeCategory(row.nodeKind);
        if (category === 'agentFlowCalls' || category === 'toolCalls') conversation.nodes[category] += row.n;
        else counts[category] += row.n;
        break;
      }
      default:
        if (!KNOWN_EVENTS.has(row.name)) counts.unclassified += row.n;
    }
  }
  for (const { nodes, deps } of conversations.values()) {
    counts.agentFlowCalls += deps.agentFlowCalls || nodes.agentFlowCalls;
    counts.toolCalls += deps.toolCalls || nodes.toolCalls;
  }
  counts.testCases = [...conversations.keys()].filter(Boolean).length;
  return counts;
}

/** Credit-driving actions of a run (topics, tools, generative answers, flows and prompts). */
export function creditDrivingTotal(counts: ActivityCounts): number {
  return ACTIVITY_DEFINITIONS.filter((d) => d.creditDriver).reduce((sum, d) => sum + counts[d.key], 0);
}

/** e.g. "+3", "−2" or "0" against the baseline. */
export function formatActivityDelta(value: number, baseline: number): string {
  const delta = value - baseline;
  if (delta === 0) return '0';
  return delta > 0 ? `+${delta}` : `\u2212${Math.abs(delta)}`;
}

/** Average per test case conversation, one decimal. */
export function perTestCase(value: number, testCases: number): string {
  if (testCases <= 0) return '-';
  return (Math.round((value / testCases) * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 });
}

/** The run finished so recently that Application Insights may not have all its events yet. */
export function mayStillBeIngesting(run: Pick<EvaluationRunVM, 'completedOn'>, now = Date.now()): boolean {
  const end = Date.parse(run.completedOn ?? '');
  return Number.isFinite(end) && now - end < INGESTION_DELAY_MS;
}
