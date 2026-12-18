import { beforeEach, describe, expect, it, vi } from 'vitest';

const getEnvironments = vi.hoisted(() => vi.fn());

vi.mock('../../../../../data/services/PowerPlatformforAdminsService', () => ({
  PowerPlatformforAdminsService: { Get_AdminEnvironment: getEnvironments },
}));

import { EnvironmentCatalogService } from '../EnvironmentCatalogService';

const environment = (name: string, displayName: string, sku: string, state: string) => ({
  name,
  properties: {
    displayName,
    environmentSku: sku,
    azureRegionHint: 'westus',
    linkedEnvironmentMetadata: { instanceState: state, instanceUrl: `https://${name}.example.test/` },
  },
});

beforeEach(() => {
  getEnvironments.mockReset();
});

describe('EnvironmentCatalogService.list', () => {
  it('keeps Ready environments, labels Teams environments and sorts by name', async () => {
    getEnvironments.mockResolvedValue({
      success: true,
      data: {
        value: [
          environment('env-b', 'Zulu', 'Production', 'Ready'),
          environment('env-a', 'Alpha', 'NotSpecified', 'Ready'),
          environment('env-c', 'Broken', 'Sandbox', 'NotReady'),
        ],
      },
    });

    await expect(EnvironmentCatalogService.list()).resolves.toEqual([
      { id: 'env-a', name: 'Alpha', type: 'Teams', region: 'westus', url: 'https://env-a.example.test/' },
      { id: 'env-b', name: 'Zulu', type: 'Production', region: 'westus', url: 'https://env-b.example.test/' },
    ]);
    expect(getEnvironments).toHaveBeenCalledWith('2018-10-01');
  });

  it('throws when the connector call fails', async () => {
    getEnvironments.mockResolvedValue({ success: false, error: new Error('Not an admin') });

    await expect(EnvironmentCatalogService.list()).rejects.toThrow('Not an admin');
  });
});
