import { beforeEach, describe, expect, it, vi } from 'vitest';

const list = vi.hoisted(() => vi.fn());

vi.mock('../../../data/services/MicrosoftDataverseService', () => ({
  MicrosoftDataverseService: { ListRecordsWithOrganization: list },
}));

beforeEach(() => {
  list.mockReset();
  vi.resetModules();
});

describe('getEnvironmentId', () => {
  it('reads the environment ID from the current organization once', async () => {
    list.mockResolvedValue({ success: true, data: { Detail: { EnvironmentId: 'env-1' } } });
    const { getEnvironmentId } = await import('../featureSetupService');

    await expect(getEnvironmentId()).resolves.toBe('env-1');
    await expect(getEnvironmentId()).resolves.toBe('env-1');
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(
      'current',
      "RetrieveCurrentOrganization(AccessType=Microsoft.Dynamics.CRM.EndpointAccessType'Default')",
    );
  });

  it('returns null on failure and tries again next time', async () => {
    list
      .mockResolvedValueOnce({ success: false, error: new Error('Denied') })
      .mockRejectedValueOnce(new Error('Network'))
      .mockResolvedValueOnce({ success: true, data: { Detail: { EnvironmentId: 'env-2' } } });
    const { getEnvironmentId } = await import('../featureSetupService');

    await expect(getEnvironmentId()).resolves.toBeNull();
    await expect(getEnvironmentId()).resolves.toBeNull();
    await expect(getEnvironmentId()).resolves.toBe('env-2');
  });
});
