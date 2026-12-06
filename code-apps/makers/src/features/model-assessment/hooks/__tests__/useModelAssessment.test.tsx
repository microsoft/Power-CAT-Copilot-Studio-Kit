import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAssessmentData, type AssessmentData } from '../useModelAssessment';
import type { AgentEnvironment } from '../../services/agent-environments';

const mocks = vi.hoisted(() => ({
  useQueries: vi.fn(),
  useQuery: vi.fn(),
  live: vi.fn(),
  details: vi.fn(),
  graders: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueries: mocks.useQueries,
  useQuery: mocks.useQuery,
  useMutation: vi.fn(),
  useQueryClient: vi.fn(),
}));

vi.mock('../../services/model-assessment-service', () => ({
  getTrackedAgents: vi.fn(),
  getModelHistory: vi.fn(),
  getEvaluationRuns: vi.fn(),
  getEvaluationResults: vi.fn(),
  getTestCaseDetails: mocks.details,
  getTestSetGraders: mocks.graders,
}));

vi.mock('../../services/agent-discovery-service', () => ({
  getLiveAgentModel: mocks.live,
}));

vi.mock('../../../../generated/services/MicrosoftDataverseService', () => ({ MicrosoftDataverseService: {} }));

vi.mock('../../services/agent-eligibility-service', () => ({
  syncEligibleAgents: vi.fn(),
}));

const BOT = '11111111-2222-3333-4444-555555555555';
const KIT_ENV: AgentEnvironment = { id: 'kit', name: 'Kit', url: '', organization: 'current', current: true };
const SALES_ENV: AgentEnvironment = {
  id: 'sales', name: 'Sales', url: 'https://sales.crm.dynamics.com/',
  organization: 'https://sales.crm.dynamics.com/', current: false,
};

const makeQuery = (data: unknown = []) => ({
  data,
  isLoading: false,
  isSuccess: true,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
});

function readData(environment: AgentEnvironment | null = KIT_ENV) {
  let data: AssessmentData | undefined;
  function Probe() {
    data = useAssessmentData(environment ?? undefined);
    return null;
  }
  renderToStaticMarkup(<Probe />);
  if (!data) throw new Error('Assessment data was not rendered');
  return data;
}

type Query = ReturnType<typeof makeQuery>;

describe('assessment refresh', () => {
  beforeEach(() => vi.clearAllMocks());

  function setup(withCases = true, withAgents = true) {
    const queries = [
      makeQuery(withAgents ? [{ id: 'a1', copilotAgentId: BOT, currentModel: 'GPT41' }] : []),
      makeQuery(),
      makeQuery(),
      makeQuery(withCases ? [{ testCaseId: 'case-1', question: '' }] : []),
    ];
    const details: Query = makeQuery(undefined);
    const liveModels: Query = makeQuery(undefined);
    const eligibility: Query = makeQuery({
      agents: { a1: { engines: { copilot: true, kit: false, harness: false } } },
      unavailable: false,
    });
    mocks.useQueries.mockReturnValue(queries);
    mocks.useQuery.mockImplementation((options: { queryKey: unknown[] }) =>
      options.queryKey[1] === 'live-models' ? liveModels
        : options.queryKey[1] === 'eligibility' ? eligibility : details);
    return { queries, details, liveModels, eligibility };
  }

  const callFor = (key: string) =>
    mocks.useQuery.mock.calls.find(([options]) => options.queryKey[1] === key)?.[0];

  it('refreshes all four assessment reads, eligibility, the test-case details and the live models', () => {
    const { queries, details, liveModels, eligibility } = setup();
    readData().refetch();
    for (const query of [...queries, details, liveModels, eligibility]) {
      expect(query.refetch).toHaveBeenCalledTimes(1);
    }
  });

  it('does not request test-case details when there are no test cases', () => {
    const { queries, details } = setup(false);
    readData().refetch();
    expect(queries.every((query) => query.refetch.mock.calls.length === 1)).toBe(true);
    expect(details.refetch).not.toHaveBeenCalled();
  });

  it('does not read live models when no agent has a valid Copilot Studio id', () => {
    const { liveModels } = setup(true, false);
    readData().refetch();
    expect(callFor('live-models').enabled).toBe(false);
    expect(liveModels.refetch).not.toHaveBeenCalled();
  });

  it('keeps refresh busy until details and live models finish loading', () => {
    const { details, liveModels } = setup();
    details.isFetching = true;
    expect(readData().isFetching).toBe(true);
    details.isFetching = false;
    liveModels.isFetching = true;
    expect(readData().isFetching).toBe(true);
  });

  it('surfaces a failed details request when a question label is missing', () => {
    const { details } = setup();
    details.isError = true;
    expect(readData().isError).toBe(true);
  });

  it('does not fail the page when details fail but every result has a saved question', () => {
    const { queries, details } = setup();
    queries[3].data = [{ testCaseId: 'saved-case', question: 'Saved question' }];
    details.isError = true;
    expect(readData().isError).toBe(false);
  });

  it('looks up every test case, deduplicated case-insensitively', () => {
    const { queries } = setup();
    queries[3].data = [
      { testCaseId: 'saved-case', question: 'Saved historical question' },
      { testCaseId: 'MISSING-CASE', question: '' },
      { testCaseId: 'missing-case', question: ' ' },
    ];
    readData();
    expect(callFor('test-case-details').queryKey.at(-1))
      .toEqual([{ organization: 'current', ids: ['missing-case', 'saved-case'] }]);
  });

  it('preserves historical question snapshots when filling missing labels', () => {
    const { queries, details } = setup();
    queries[3].data = [
      { testCaseId: 'same-case', question: 'Saved historical question' },
      { testCaseId: 'SAME-CASE', question: ' ' },
    ];
    details.data = { 'current|same-case': { name: 'Case name', questions: ['Current question text'] } };
    expect(readData().results.map((result) => result.question))
      .toEqual(['Saved historical question', 'Current question text']);
  });

  it('attaches every multi-turn question when the conversation starts with the saved question', () => {
    const { queries, details } = setup();
    queries[3].data = [
      { testCaseId: 'multi', question: 'Add a ticket.' },
      { testCaseId: 'edited', question: 'Old first turn' },
    ];
    details.data = {
      'current|multi': { questions: ['Add a ticket.', 'Environment: HelpDesk.'] },
      'current|edited': { questions: ['New first turn', 'Second turn'] },
    };
    const [multi, edited] = readData().results;
    expect(multi.questions).toEqual(['Add a ticket.', 'Environment: HelpDesk.']);
    expect(edited.questions).toBeUndefined();
    expect(edited.question).toBe('Old first turn');
  });

  describe('cross-environment results', () => {
    const SALES_ORG = SALES_ENV.organization;
    const CASE = 'aaaaaaaa-0000-0000-0000-000000000001';
    const SET = 'bbbbbbbb-0000-0000-0000-000000000001';

    function setupTwoEnvironments() {
      const context = setup();
      context.queries[0].data = [
        { id: 'a1', copilotAgentId: BOT },
        { id: 'a2', copilotAgentId: BOT, environmentId: 'sales', organization: SALES_ORG },
      ];
      context.queries[2].data = [{ id: 'kit-run', agentId: 'a1' }, { id: 'SALES-RUN', agentId: 'A2' }];
      // The same botcomponent ids exist in both environments after a solution import.
      context.queries[3].data = [
        { runId: 'kit-run', testCaseId: CASE, testSetId: SET, metric: 'CustomLabels', question: 'Kit question' },
        { runId: 'sales-run', testCaseId: CASE, testSetId: SET, metric: 'CustomLabels', question: 'Sales question' },
        { runId: 'unknown-run', testCaseId: 'orphan', question: 'Orphan' },
      ];
      return context;
    }

    it("looks up test cases and test sets in each run's agent environment", async () => {
      setupTwoEnvironments();
      readData();
      const details = callFor('test-case-details');
      const graders = callFor('test-set-graders');
      expect(details.queryKey.at(-1)).toEqual([
        { organization: 'current', ids: [CASE, 'orphan'] },
        { organization: SALES_ORG, ids: [CASE] },
      ]);
      expect(graders.queryKey.at(-1)).toEqual([
        { organization: 'current', ids: [SET] },
        { organization: SALES_ORG, ids: [SET] },
      ]);

      mocks.details.mockImplementation(async (_ids: string[], organization: string) => ({
        [CASE.toUpperCase()]: { questions: [`${organization} first`], multiTurn: false },
      }));
      mocks.graders.mockResolvedValue({ [SET]: [] });
      expect(await details.queryFn()).toEqual({
        [`current|${CASE}`]: { questions: ['current first'], multiTurn: false },
        [`${SALES_ORG}|${CASE}`]: { questions: [`${SALES_ORG} first`], multiTurn: false },
      });
      expect(mocks.details).toHaveBeenCalledWith([CASE], SALES_ORG);
      await graders.queryFn();
      expect(mocks.graders).toHaveBeenCalledWith([SET], SALES_ORG);
    });

    it("attaches each environment's own multi-turn conversation", () => {
      const { details } = setupTwoEnvironments();
      details.data = {
        [`current|${CASE}`]: { questions: ['Kit question', 'Kit second turn'], multiTurn: true },
        [`${SALES_ORG}|${CASE}`]: { questions: ['Sales question', 'Sales second turn'], multiTurn: true },
      };
      const [kit, sales] = readData().results;
      expect(kit.questions).toEqual(['Kit question', 'Kit second turn']);
      expect(sales.questions).toEqual(['Sales question', 'Sales second turn']);
    });

    it('waits for the tracked agents and runs before looking results up', () => {
      const { queries } = setupTwoEnvironments();
      queries[2].isSuccess = false;
      readData();
      expect(callFor('test-case-details').enabled).toBe(false);
      expect(callFor('test-set-graders').enabled).toBe(false);
    });

    it('skips another environment that cannot be read but surfaces Kit environment failures', async () => {
      setupTwoEnvironments();
      readData();
      const details = callFor('test-case-details');
      mocks.details.mockImplementation(async (_ids: string[], organization: string) => {
        if (organization !== 'current') throw new Error('No access');
        return { [CASE]: { questions: ['Kit question'], multiTurn: false } };
      });
      expect(await details.queryFn()).toEqual({ [`current|${CASE}`]: { questions: ['Kit question'], multiTurn: false } });

      mocks.details.mockRejectedValue(new Error('Kit unavailable'));
      await expect(details.queryFn()).rejects.toThrow('Kit unavailable');
    });
  });

  it('exposes the live Copilot Studio model on each agent', () => {
    const { liveModels } = setup();
    liveModels.data = { a1: 'GPT5Auto' };
    expect(readData().agents[0]).toMatchObject({ currentModel: 'GPT41', liveModel: 'GPT5Auto' });
  });

  it('shows only eligible agents, with their evaluation engines', () => {
    const { queries, eligibility } = setup();
    queries[0].data = [
      { id: 'a1', copilotAgentId: BOT, currentModel: 'GPT41' },
      { id: 'a2', copilotAgentId: '99999999-2222-3333-4444-555555555555' },
    ];
    expect(readData().agents.map((agent) => [agent.id, agent.engines?.copilot])).toEqual([['a1', true]]);
    eligibility.data = undefined;
    expect(readData().agents).toEqual([]);
  });

  it('reads eligibility for the selected environment', () => {
    const { eligibility } = setup();
    eligibility.data = { agents: {}, unavailable: true };
    const data = readData(SALES_ENV);
    const options = callFor('eligibility');
    expect(options.queryKey).toEqual(['mat', 'eligibility', 'sales', SALES_ENV.organization]);
    expect(options.enabled).toBe(true);
    expect(data.environmentUnavailable).toBe(true);
  });

  it('waits for an environment before reading eligibility', () => {
    const { eligibility } = setup();
    const data = readData(null);
    expect(callFor('eligibility').enabled).toBe(false);
    expect(data.isLoading).toBe(true);
    data.refetch();
    expect(eligibility.refetch).not.toHaveBeenCalled();
  });

  it('keeps tracked agents apart when the same bot id is in two environments', () => {
    const { queries, eligibility, liveModels } = setup();
    queries[0].data = [
      { id: 'A1', copilotAgentId: BOT },
      {
        id: 'a2', copilotAgentId: BOT, environmentId: 'SALES', environmentName: 'Sales',
        organization: SALES_ENV.organization,
      },
    ];
    eligibility.data = { agents: { a2: { engines: { kit: true }, iconUrl: 'icon' } }, unavailable: false };
    liveModels.data = { a2: 'GPT5Auto' };
    expect(readData(SALES_ENV).agents.map((agent) => [agent.id, agent.liveModel, agent.iconUrl])).toEqual([
      ['a2', 'GPT5Auto', 'icon'],
    ]);
  });

  it('reads live models only for agents in the selected environment', async () => {
    const { queries } = setup();
    queries[0].data = [
      { id: 'a1', copilotAgentId: BOT },
      { id: 'a2', copilotAgentId: BOT, environmentId: 'sales', organization: SALES_ENV.organization },
    ];
    mocks.live.mockResolvedValue('GPT41');

    readData(KIT_ENV);
    expect(callFor('live-models').queryKey.at(-1)).toEqual([`a1|current|${BOT}`]);

    mocks.useQuery.mockClear();
    readData(SALES_ENV);
    const options = callFor('live-models');
    expect(options.queryKey.at(-1)).toEqual([`a2|${SALES_ENV.organization}|${BOT}`]);
    expect(await options.queryFn()).toEqual({ a2: 'GPT41' });
    expect(mocks.live).toHaveBeenCalledWith(BOT, SALES_ENV.organization);
  });

  it('omits live models that fail to read', async () => {
    setup();
    mocks.live.mockRejectedValue(new Error('Unavailable'));
    readData();
    expect(await callFor('live-models').queryFn()).toEqual({});
  });
});
