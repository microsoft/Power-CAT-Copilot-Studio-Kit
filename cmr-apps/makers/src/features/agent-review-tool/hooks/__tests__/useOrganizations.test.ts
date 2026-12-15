import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getEnvironments } = vi.hoisted(() => ({
  getEnvironments: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => options,
}));

vi.mock('../../../../data/services/PowerAppsforMakersService', () => ({
  PowerAppsforMakersService: {
    Get_Environments: getEnvironments,
  },
}));

import { useOrganizations } from '../useOrganizations';

type Option = { Url?: string; FriendlyName?: string; EnvironmentId?: string };
const useQueryFn = () => (useOrganizations() as unknown as { queryFn: () => Promise<Option[]> }).queryFn();

describe('useOrganizations', () => {
  beforeEach(() => {
    getEnvironments.mockReset();
  });

  it('builds sorted options from Power Platform environments that have Dataverse', async () => {
    getEnvironments.mockResolvedValue({
      success: true,
      data: {
        value: [
          {
            name: 'env-b',
            properties: {
              displayName: 'ZAVA production',
              linkedEnvironmentMetadata: { instanceUrl: 'https://zava-prod.crm.dynamics.com/' },
            },
          },
          { name: 'env-no-dataverse', properties: { displayName: 'No Dataverse' } },
          {
            name: 'env-a',
            properties: {
              displayName: 'ZAVA development',
              linkedEnvironmentMetadata: { instanceUrl: 'https://zava-dev.crm.dynamics.com/' },
            },
          },
        ],
      },
    });

    await expect(useQueryFn()).resolves.toEqual([
      { Url: 'https://zava-dev.crm.dynamics.com', FriendlyName: 'ZAVA development', EnvironmentId: 'env-a' },
      { Url: 'https://zava-prod.crm.dynamics.com', FriendlyName: 'ZAVA production', EnvironmentId: 'env-b' },
    ]);
    expect(getEnvironments).toHaveBeenCalledWith('2022-11-01', 250);
  });

  it('throws when the environment list cannot be read, so the selector can say so', async () => {
    getEnvironments.mockResolvedValue({ success: false, error: { status: 403, message: 'Connector blocked' } });

    await expect(useQueryFn()).rejects.toThrow('Connector blocked');
  });
});