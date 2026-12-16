import { describe, expect, it } from 'vitest';
import {
  ActivityQueryError,
  activitiesKql,
  activityWindow,
  countActivities,
  creditDrivingTotal,
  formatActivityDelta,
  parseActivityResponse,
  type ActivityRow,
} from '../activities';

const COLUMNS = ['conversationId', 'itemType', 'name', 'nodeKind', 'activityType', 'dependencyType', 'dependencyOperation', 'n'];

const row = (conversationId: string, name: string, n: number, extra: Partial<ActivityRow> = {}): ActivityRow => ({
  conversationId, itemType: 'customEvent', name, nodeKind: '', activityType: '', dependencyType: '', dependencyOperation: '', n, ...extra,
});
const flow = (conversationId: string, n: number): ActivityRow =>
  row(conversationId, 'Contoso - Get Store Inventory', n, { itemType: 'dependency', dependencyType: 'CloudFlow' });

/** One evaluation run of five test cases, as Application Insights logged it. */
function sampleRun(): ActivityRow[] {
  const topics = { a: 2, b: 3, c: 3, d: 2, e: 2 } as const;
  const rows = Object.entries(topics).flatMap(([id, started]) => [
    row(id, 'BotMessageReceived', 1, { activityType: 'event' }),
    row(id, 'BotMessageReceived', 1, { activityType: 'message' }),
    row(id, 'BotMessageSend', 2),
    row(id, 'TopicStart', started),
    row(id, 'TopicAction', 1, { nodeKind: 'SendActivity' }),
  ]);
  return [
    ...rows,
    flow('a', 1), flow('b', 2), flow('c', 1), flow('d', 1), flow('e', 1),
    row('d', 'GenerativeAnswers', 1, { nodeKind: 'SearchAndSummarizeContent' }),
    row('d', 'TopicAction', 3, { nodeKind: 'SearchAndSummarizeContent' }),
    row('d', 'TopicAction', 1, { nodeKind: 'ConditionGroup' }),
    row('d', 'TopicEnd', 2),
  ];
}

describe('activitiesKql', () => {
  it('finds the agent’s evaluation conversations started in the run window', () => {
    const kql = activitiesKql('cat_ContosoStoreOperations', { start: '2026-12-15T13:57:34.000Z', end: '2026-12-15T14:02:08.000Z' });
    expect(kql).toContain('datetime(2026-12-15T13:57:34.000Z)');
    expect(kql).toContain('customDimensions.channelId) == "pva-maker-evaluation"');
    expect(kql).toContain('customDimensions.recipientName) == "cat_ContosoStoreOperations"');
    expect(kql).toContain('union customEvents, dependencies');
  });

  it('rejects a schema name that could change the query', () => {
    expect(() => activitiesKql('x" or 1==1 //', { start: 's', end: 'e' })).toThrow();
  });
});

describe('activityWindow', () => {
  it('spans from the request to completion, capped at six hours', () => {
    expect(activityWindow({ createdOn: '2026-12-15T13:57:34Z', startedOn: '2026-12-15T13:58:00Z', completedOn: '2026-12-15T14:02:08Z' }))
      .toEqual({ start: '2026-12-15T13:57:34.000Z', end: '2026-12-15T14:02:08.000Z' });
    expect(activityWindow({ createdOn: '2026-12-15T00:00:00Z', completedOn: '2026-12-16T00:00:00Z' })?.end)
      .toBe('2026-12-15T06:00:00.000Z');
    expect(activityWindow({ createdOn: '2026-12-15T00:00:00Z' })).toBeUndefined();
  });
});

describe('parseActivityResponse', () => {
  it('reads the query table by column name', () => {
    const response = JSON.stringify({ tables: [{ columns: COLUMNS.map((name) => ({ name })), rows: [['a', 'customEvent', 'TopicStart', '', '', '', '', 2]] }] });
    expect(parseActivityResponse(response)).toEqual([row('a', 'TopicStart', 2)]);
  });

  it('turns plug-in and Application Insights errors into a readable error', () => {
    expect(() => parseActivityResponse('Error: The API key is not valid')).toThrow(/The API key is not valid/);
    expect(() => parseActivityResponse(JSON.stringify({ error: { message: 'Bad query' } }))).toThrow(/Bad query/);
    expect(() => parseActivityResponse('not json')).toThrow(ActivityQueryError);
  });
});

describe('countActivities', () => {
  it('counts a run’s conversations, topics, flows and generative answers', () => {
    const counts = countActivities(sampleRun());
    expect(counts).toMatchObject({
      testCases: 5, userQuestions: 5, agentMessages: 10, topicsTriggered: 12, agentFlowCalls: 6,
      generativeAnswers: 1, knowledgeNodes: 3, otherTopicNodes: 6, toolCalls: 0, errors: 0, unclassified: 0,
    });
    expect(creditDrivingTotal(counts)).toBe(19);
  });

  it('counts a flow once when both its topic node and its dependency are logged', () => {
    const counts = countActivities([
      row('a', 'TopicAction', 1, { nodeKind: 'InvokeFlowAction' }),
      flow('a', 1),
      row('b', 'TopicAction', 1, { nodeKind: 'InvokeFlowAction' }),
    ]);
    expect(counts.agentFlowCalls).toBe(2);
  });

  it('does not count connection checks as tool calls', () => {
    const connector = (dependencyOperation: string) =>
      row('a', 'Office 365', 1, { itemType: 'dependency', dependencyType: 'Connector', dependencyOperation });
    expect(countActivities([connector('TestConnection'), connector('SendEmailV2')]).toolCalls).toBe(1);
  });
});

it('shows the change against the earliest run', () => {
  expect(formatActivityDelta(15, 12)).toBe('+3');
  expect(formatActivityDelta(10, 12)).toBe('\u22122');
  expect(formatActivityDelta(12, 12)).toBe('0');
});
