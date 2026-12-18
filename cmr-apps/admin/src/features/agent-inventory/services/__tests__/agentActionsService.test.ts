import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  listRecords: vi.fn(),
  auditCreate: vi.fn(),
  auditUpdate: vi.fn(),
  detailsGetAll: vi.fn(),
  detailsUpdate: vi.fn(),
  reassign: vi.fn(),
  quarantine: vi.fn(),
  unquarantine: vi.fn(),
}));

vi.mock('@microsoft/cmr-apps/auth', () => ({ getUser: mocks.getUser }));
vi.mock('../../../../data/services/dataverseTable', () => ({ listRecords: mocks.listRecords }));
vi.mock('../../../../data/services/Cat_agentinventoryactionauditsService', () => ({
  Cat_agentinventoryactionauditsService: { create: mocks.auditCreate, update: mocks.auditUpdate },
}));
vi.mock('../../../../data/services/Cat_agentdetailsesService', () => ({
  Cat_agentdetailsesService: { getAll: mocks.detailsGetAll, update: mocks.detailsUpdate },
}));
vi.mock('../../../../data/services/PowerPlatformforAdminsV2Service', () => ({
  PowerPlatformforAdminsV2Service: {
    ReassignCopilotAgent: mocks.reassign,
    SetBotAsQuarantined: mocks.quarantine,
    SetBotAsUnquarantined: mocks.unquarantine,
  },
}));
vi.mock('../syncStatusService', () => ({ escapeODataValue: (value: string) => value.replace(/'/g, "''") }));

import { resetPerformedByCache, runAgentAction } from '../agentActionsService';
import type { AgentInventoryRecord } from '../../contracts/types';

const agent = (agentId: string) => ({ agentId, environmentId: 'env-1' }) as AgentInventoryRecord;
const newOwner = { id: 'aad-2', displayName: 'New Owner', userPrincipalName: 'new@contoso.test' };
const ok = <T>(data?: T) => ({ success: true, data });

function auditFinal(call = 0) {
  return mocks.auditUpdate.mock.calls[call][1] as { cat_executionstatuscode: number; cat_errormessage: string };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetPerformedByCache();
  mocks.getUser.mockResolvedValue({ fullName: 'Admin User', objectId: 'aad-1', tenantId: 'tenant-1' });
  mocks.listRecords.mockResolvedValue(ok([{ domainname: 'admin@contoso.test', internalemailaddress: 'other@contoso.test' }]));
  mocks.auditCreate.mockResolvedValue(ok({}));
  mocks.auditUpdate.mockResolvedValue(ok({}));
  mocks.detailsGetAll.mockResolvedValue(ok([{ cat_agentdetailsid: 'row-1', cat_publisheddate: '2025-01-01' }]));
  mocks.detailsUpdate.mockResolvedValue(ok({}));
});

describe('runAgentAction', () => {
  it('reassigns, records who did it and updates the inventory owner', async () => {
    mocks.reassign.mockResolvedValue({ success: true });

    const result = await runAgentAction({ action: 'Reassign', agents: [agent('bot-1')], user: newOwner });

    expect(result.name).toMatch(/^AgentInventoryAction - /);
    expect(mocks.listRecords).toHaveBeenCalledWith('systemusers', expect.objectContaining({
      filter: 'azureactivedirectoryobjectid eq aad-1',
      top: 1,
    }));
    const audit = mocks.auditCreate.mock.calls[0][0];
    expect(audit).toMatchObject({
      cat_name: result.name,
      cat_actioncode: 0,
      cat_actionperformedbyname: 'Admin User',
      cat_actionperformedbyemail: 'admin@contoso.test',
      cat_agentid: 'bot-1',
      cat_environmentid: 'env-1',
      cat_executionstatuscode: 2,
    });
    expect(JSON.parse(audit.cat_parameters)).toEqual({ Adid: 'aad-2', Email: 'new@contoso.test', Name: 'New Owner' });
    expect(mocks.reassign).toHaveBeenCalledWith('env-1', 'bot-1', '2024-10-01', { NewOwnerAadUserId: 'aad-2' });
    expect(mocks.detailsUpdate).toHaveBeenCalledWith('row-1', {
      cat_agentowner: 'New Owner',
      cat_agentowneremail: 'new@contoso.test',
    });
    expect(mocks.auditUpdate).toHaveBeenCalledWith(audit.cat_agentinventoryactionauditid, {
      cat_errormessage: '',
      cat_executionstatuscode: 3,
    });
  });

  it('quarantines each agent of a bulk action in turn', async () => {
    mocks.quarantine.mockResolvedValue(ok({ isBotQuarantined: true }));

    const result = await runAgentAction({ action: 'Quarantine', agents: [agent('bot-1'), agent('bot-2')] });

    expect(result.name).toMatch(/^AgentInventoryActionBulk - /);
    expect(mocks.auditCreate.mock.calls.map(([row]) => [row.cat_actioncode, row.cat_parameters])).toEqual([[1, ''], [1, '']]);
    expect(mocks.quarantine.mock.calls.map((call) => call[1])).toEqual(['bot-1', 'bot-2']);
    expect(mocks.detailsUpdate).toHaveBeenCalledWith('row-1', { cat_agentstatuscode: 1 });
    expect(auditFinal(1).cat_executionstatuscode).toBe(3);
  });

  it.each([
    ['2025-01-01', 0],
    [undefined, 2],
  ])('unquarantines to published or draft (published date %s)', async (publishedDate, status) => {
    mocks.detailsGetAll.mockResolvedValue(ok([{ cat_agentdetailsid: 'row-1', cat_publisheddate: publishedDate }]));
    mocks.unquarantine.mockResolvedValue(ok({ isBotQuarantined: false }));

    await runAgentAction({ action: 'Unquarantine', agents: [agent('bot-1')] });

    expect(mocks.auditCreate.mock.calls[0][0].cat_actioncode).toBe(2);
    expect(mocks.detailsUpdate).toHaveBeenCalledWith('row-1', { cat_agentstatuscode: status });
  });

  it.each([
    [{ body: { ErrorMessage: 'Body error' }, message: 'Outer' }, 'Body error'],
    [{ message: 'Connector said no' }, 'Connector said no'],
    [{ error: { message: 'Nested error' } }, 'Nested error'],
    [undefined, 'Unable to quarantine the agent'],
  ])('records a connector failure as an error (%j)', async (error, expected) => {
    mocks.quarantine.mockResolvedValue({ success: false, error });

    await runAgentAction({ action: 'Quarantine', agents: [agent('bot-1')] });

    expect(mocks.detailsUpdate).not.toHaveBeenCalled();
    expect(auditFinal()).toEqual({ cat_errormessage: expected, cat_executionstatuscode: 4 });
  });

  it('records an error when the connector succeeds but the agent stays unquarantined', async () => {
    mocks.quarantine.mockResolvedValue(ok({ isBotQuarantined: false }));

    await runAgentAction({ action: 'Quarantine', agents: [agent('bot-1')] });

    expect(mocks.detailsUpdate).not.toHaveBeenCalled();
    expect(auditFinal()).toEqual({
      cat_errormessage: 'The process completed successfully, but the agent was not quarantined.',
      cat_executionstatuscode: 4,
    });
  });

  it('records an error when the action applied but the inventory update failed', async () => {
    mocks.unquarantine.mockResolvedValue(ok({ isBotQuarantined: false }));
    mocks.detailsUpdate.mockResolvedValue({ success: false, error: new Error('Access denied') });

    await runAgentAction({ action: 'Unquarantine', agents: [agent('bot-1')] });

    expect(auditFinal()).toEqual({
      cat_errormessage: 'The action was applied, but the inventory record could not be updated: Access denied',
      cat_executionstatuscode: 4,
    });
  });

  it('skips the connector when the agent is not in the inventory', async () => {
    mocks.detailsGetAll.mockResolvedValue(ok([]));

    await runAgentAction({ action: 'Quarantine', agents: [agent("bot'1")] });

    expect(mocks.detailsGetAll.mock.calls[0][0].filter).toBe("cat_agentid eq 'bot''1' and cat_environmentid eq 'env-1'");
    expect(mocks.quarantine).not.toHaveBeenCalled();
    expect(auditFinal().cat_executionstatuscode).toBe(4);
  });

  it('throws without calling the connector when the audit row cannot be created', async () => {
    mocks.auditCreate.mockResolvedValue({ success: false, error: new Error('No create privilege') });

    await expect(runAgentAction({ action: 'Quarantine', agents: [agent('bot-1')] })).rejects.toThrow('No create privilege');
    expect(mocks.quarantine).not.toHaveBeenCalled();
  });

  it('throws when a final audit update fails so the dialog does not poll a Running row forever', async () => {
    mocks.quarantine.mockResolvedValue(ok({ isBotQuarantined: true }));
    mocks.auditUpdate.mockResolvedValue({ success: false, error: new Error('Locked') });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(runAgentAction({ action: 'Quarantine', agents: [agent('bot-1')] }))
      .rejects.toThrow('The action finished, but its status could not be saved: Locked');
    expect(mocks.quarantine).toHaveBeenCalled();
  });

  it('falls back to the internal email and caches the signed-in user', async () => {
    mocks.listRecords.mockResolvedValue(ok([{ internalemailaddress: 'internal@contoso.test' }]));
    mocks.quarantine.mockResolvedValue(ok({ isBotQuarantined: true }));

    await runAgentAction({ action: 'Quarantine', agents: [agent('bot-1')] });
    await runAgentAction({ action: 'Quarantine', agents: [agent('bot-1')] });

    expect(mocks.auditCreate.mock.calls[1][0].cat_actionperformedbyemail).toBe('internal@contoso.test');
    expect(mocks.listRecords).toHaveBeenCalledTimes(1);
  });
});
