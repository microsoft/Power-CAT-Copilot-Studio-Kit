import { beforeEach, describe, expect, it, vi } from 'vitest';

const getStatus = vi.hoisted(() => vi.fn());

vi.mock('../../../../data/services/PowerPlatformforAdminsV2Service', () => ({
  PowerPlatformforAdminsV2Service: { GetBotQuarantineStatus: getStatus },
}));

import { getAgentQuarantineStatus } from '../agentQuarantineStatusService';

beforeEach(() => {
  getStatus.mockReset();
});

describe('getAgentQuarantineStatus', () => {
  it.each([
    [{ success: true, data: { isBotQuarantined: true } }, { state: 'quarantined', raw: 'quarantine' }],
    [{ success: true, data: { isBotQuarantined: false } }, { state: 'active', raw: 'unquarantine' }],
    [{ success: false, error: new Error('Forbidden') }, { state: 'unavailable', raw: 'notapplicable' }],
  ])('maps the connector result like the flow did', async (result, expected) => {
    getStatus.mockResolvedValue(result);

    await expect(getAgentQuarantineStatus({ agentId: 'bot-1', environmentId: 'env-1' })).resolves.toEqual(expected);
    expect(getStatus).toHaveBeenCalledWith('env-1', 'bot-1', '2024-10-01');
  });

  it('treats a thrown connector call as not applicable', async () => {
    getStatus.mockRejectedValue(new Error('Network'));

    await expect(getAgentQuarantineStatus({ agentId: 'bot-1', environmentId: 'env-1' }))
      .resolves.toEqual({ state: 'unavailable', raw: 'notapplicable' });
  });
});
