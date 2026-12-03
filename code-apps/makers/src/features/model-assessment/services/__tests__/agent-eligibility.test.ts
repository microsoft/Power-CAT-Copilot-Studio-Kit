import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  agents: vi.fn(),
  add: vi.fn(),
  currentId: vi.fn(),
  saveKit: vi.fn(),
  updateTracked: vi.fn(),
}));
vi.mock('../../../../shared/services/dataversePaging', () => ({ listDataverseRows: mocks.list }));
vi.mock('@microsoft/power-apps/app', () => ({ getContext: vi.fn() }));
vi.mock('../../../../generated/services/MicrosoftDataverseService', () => ({ MicrosoftDataverseService: {} }));
vi.mock('../../../../generated/services/PowerAppsforMakersService', () => ({ PowerAppsforMakersService: {} }));
vi.mock('../agent-discovery-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../agent-discovery-service')>()),
  listAgentsInEnvironment: mocks.agents,
  addTrackedAgent: mocks.add,
}));
vi.mock('../agent-environments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../agent-environments')>()),
  getCurrentEnvironmentId: mocks.currentId,
}));
vi.mock('../model-assessment-service', () => ({
  saveKitSettings: mocks.saveKit,
  updateTrackedAgent: mocks.updateTracked,
}));

import { listEligibleAgents, syncEligibleAgents } from '../agent-eligibility-service';
import type { AgentEnvironment } from '../agent-environments';
import { ENTITY_SET, type TrackedAgentVM } from '../../contracts/model-assessment';

const KIT_ENV: AgentEnvironment = {
  id: 'kit-env', name: 'Kit', url: 'https://kit.crm.dynamics.com/', organization: 'current', current: true,
};
const OTHER_ENV: AgentEnvironment = {
  id: 'other-env', name: 'Other', url: 'https://other.crm.dynamics.com/',
  organization: 'https://other.crm.dynamics.com/', current: false,
};
const BOT = '11111111-1111-1111-1111-111111111111';

const tracked = (overrides: Partial<TrackedAgentVM>): TrackedAgentVM => ({
  id: 'tracked', name: 'Agent', schema: 'agent', copilotAgentId: BOT, regression: '', sourceStatus: '',
  pass: 0, fail: 0, ...overrides,
} as TrackedAgentVM);

/** Each environment has one MODELCHECK agent with the same bot id; Kit configs are empty. */
function mockEnvironments(failing: string[] = []) {
  mocks.currentId.mockResolvedValue(KIT_ENV.id);
  mocks.agents.mockImplementation(async (organization: string) => {
    if (failing.includes(organization)) throw new Error('Forbidden');
    return [{ botId: BOT, name: 'Agent', schema: 'agent' }];
  });
  mocks.list.mockImplementation(async (_org: string, entitySet: string) =>
    entitySet === 'botcomponents' ? [{ _parentbotid_value: BOT }] : []);
}

describe('listEligibleAgents', () => {
  beforeEach(() => vi.resetAllMocks());

  it('queries evaluation test sets in the environment and keeps only Kit configurations for it', async () => {
    const evaluationAgent = { botId: 'evaluation-agent', name: 'Evaluation agent', schema: 'evaluation' };
    const kitAgent = { botId: 'kit-agent', name: 'Kit agent', schema: 'kit' };
    mocks.agents.mockResolvedValue([
      evaluationAgent,
      kitAgent,
      { botId: 'unmarked-agent', name: 'Unmarked agent', schema: 'unmarked' },
    ]);
    mocks.list.mockResolvedValue([{ _parentbotid_value: evaluationAgent.botId }]);

    const agents = await listEligibleAgents(OTHER_ENV, [
      { id: 'by-id', schema: 'kit', environmentId: 'OTHER-ENV' },
      { id: 'by-url', schema: 'kit', dataverseUrl: 'https://other.crm.dynamics.com' },
      { id: 'kit-only', schema: 'kit' },
      { id: 'elsewhere', schema: 'kit', environmentId: 'kit-env' },
    ]);

    expect(agents).toEqual([
      { ...evaluationAgent, harness: false, copilot: true, kit: false, kitConfigurationIds: [], environment: OTHER_ENV },
      { ...kitAgent, harness: false, copilot: false, kit: true, kitConfigurationIds: ['by-id', 'by-url'], environment: OTHER_ENV },
    ]);
    expect(mocks.agents).toHaveBeenCalledWith(OTHER_ENV.organization);
    expect(mocks.list).toHaveBeenCalledWith(OTHER_ENV.organization, 'botcomponents', {
      select: '_parentbotid_value',
      filter: "componenttype eq 19 and statecode eq 0 and _parentbotcomponentid_value eq null"
        + " and contains(name,'MODELCHECK')",
    });
  });

  it('matches Kit configurations without an environment only in the Kit environment', async () => {
    mocks.agents.mockResolvedValue([{ botId: BOT, name: 'Agent', schema: 'agent' }]);
    mocks.list.mockResolvedValue([]);

    const [agent] = await listEligibleAgents(KIT_ENV, [{ id: 'kit-only', schema: 'agent' }]);

    expect(agent.kitConfigurationIds).toEqual(['kit-only']);
  });
});

describe('syncEligibleAgents', () => {
  beforeEach(() => vi.resetAllMocks());

  it('reads Kit configurations from the Kit environment', async () => {
    mockEnvironments();
    mocks.add.mockResolvedValue({ success: true, id: 'new' });

    await syncEligibleAgents([], OTHER_ENV);

    expect(mocks.list).toHaveBeenCalledWith('current', ENTITY_SET.kitConfiguration, {
      select: 'cat_copilotconfigurationid,cat_agentidentifier,cat_environmentid,cat_dataverseurl',
      filter: 'cat_ispipelineenabled eq true and statecode eq 0',
      orderby: 'createdon desc',
    });
  });

  it('reads only the selected environment', async () => {
    mockEnvironments();
    mocks.add.mockResolvedValue({ success: true, id: 'new' });

    await syncEligibleAgents([], OTHER_ENV);

    expect(mocks.agents).toHaveBeenCalledTimes(1);
    expect(mocks.agents).toHaveBeenCalledWith(OTHER_ENV.organization);
  });

  it('tracks a bot id already tracked in another environment as a new agent', async () => {
    mockEnvironments();
    mocks.add.mockResolvedValue({ success: true, id: 'TRACKED-OTHER' });
    const kitAgent = tracked({
      id: 'kit-agent', environmentId: KIT_ENV.id, environmentUrl: KIT_ENV.url, environmentName: KIT_ENV.name,
    });

    const sync = await syncEligibleAgents([kitAgent], OTHER_ENV);

    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.add).toHaveBeenCalledWith(expect.objectContaining({ botId: BOT }), undefined, OTHER_ENV);
    expect(Object.keys(sync.agents)).toEqual(['tracked-other']);
    expect(sync).toMatchObject({ unavailable: false, changed: true });
  });

  it('reports an environment that cannot be read', async () => {
    mockEnvironments([OTHER_ENV.organization]);
    const otherAgent = tracked({
      id: 'other-agent', environmentId: OTHER_ENV.id, environmentUrl: OTHER_ENV.url, environmentName: OTHER_ENV.name,
    });

    const sync = await syncEligibleAgents([otherAgent], OTHER_ENV);

    expect(sync).toEqual({ agents: {}, unavailable: true, changed: false });
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it('matches an agent tracked without an environment to the Kit environment and backfills it', async () => {
    mockEnvironments();

    const sync = await syncEligibleAgents([tracked({ id: 'legacy' })], KIT_ENV);

    expect(mocks.currentId).not.toHaveBeenCalled();
    expect(mocks.add).not.toHaveBeenCalled();
    expect(mocks.updateTracked).toHaveBeenCalledWith('legacy', {
      cat_environmentid: KIT_ENV.id,
      cat_environmenturl: KIT_ENV.url,
      cat_environmentname: KIT_ENV.name,
    });
    expect(sync.agents.legacy.engines).toEqual({ copilot: true, kit: false, harness: false });
    expect(sync.changed).toBe(true);
  });
});
