import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listAgentEnvironments } from '../agent-environments';

const mocks = vi.hoisted(() => ({
  organizations: vi.fn(),
  list: vi.fn(),
  environments: vi.fn(),
}));

vi.mock('@microsoft/power-apps/app', () => ({
  getContext: async () => ({ app: { environmentId: 'kit-env' } }),
}));
vi.mock('../../../../generated/services/MicrosoftDataverseService', () => ({
  MicrosoftDataverseService: { GetOrganizations: mocks.organizations, ListRecordsWithOrganization: mocks.list },
}));
vi.mock('../../../../generated/services/PowerAppsforMakersService', () => ({
  PowerAppsforMakersService: { Get_Environments: mocks.environments },
}));

const environment = (name: string, url: string) => ({
  name, properties: { displayName: name, linkedEnvironmentMetadata: { instanceUrl: url } },
});

describe('listAgentEnvironments', () => {
  beforeEach(() => vi.resetAllMocks());

  it('reads the environment ID of organizations the capped environment list misses', async () => {
    mocks.organizations.mockResolvedValue({ data: { value: [
      { Url: 'https://kit.crm.dynamics.com/', FriendlyName: 'Kit' },
      { Url: 'https://late.crm.dynamics.com/', FriendlyName: 'Late' },
      { Url: 'https://locked.crm.dynamics.com/', FriendlyName: 'Locked' },
    ] } });
    mocks.environments.mockResolvedValue({ data: { value: [environment('kit-env', 'https://kit.crm.dynamics.com')] } });
    mocks.list.mockImplementation(async (organization: string) => organization.includes('late')
      ? { success: true, data: { Detail: { EnvironmentId: 'late-env' } } }
      : { success: false });

    const environments = await listAgentEnvironments();

    expect(environments.map(({ id, name, organization, current }) => ({ id, name, organization, current }))).toEqual([
      { id: 'kit-env', name: 'Kit', organization: 'current', current: true },
      { id: 'late-env', name: 'Late', organization: 'https://late.crm.dynamics.com/', current: false },
    ]);
    expect(mocks.list.mock.calls.map((call) => call[0]))
      .toEqual(['https://late.crm.dynamics.com/', 'https://locked.crm.dynamics.com/']);
    expect(mocks.list.mock.calls[0][1]).toContain('RetrieveCurrentOrganization');
  });
});
