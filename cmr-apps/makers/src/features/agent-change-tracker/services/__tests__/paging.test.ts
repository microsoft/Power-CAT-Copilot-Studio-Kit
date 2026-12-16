import { beforeEach, describe, expect, it, vi } from 'vitest';

const listRecords = vi.fn();
const updateRecord = vi.fn();
const deleteRecord = vi.fn();

vi.mock('../../../../data/services/MicrosoftDataverseService', () => ({
  MicrosoftDataverseService: {
    ListRecordsWithOrganization: (...args: unknown[]) => listRecords(...args),
    UpdateRecordWithOrganization: (...args: unknown[]) => updateRecord(...args),
    DeleteRecordWithOrganization: (...args: unknown[]) => deleteRecord(...args),
  },
}));

vi.mock('@microsoft/cmr-apps/app', () => ({
  getContext: async () => ({ app: { environmentId: 'central-env' } }),
}));

vi.mock('../connection-mode', () => ({ shouldUseLocalStore: async () => false }));

const { listChangeLog, removeTrackingConfig } = await import('../change-tracker-service');

const HISTORY_ENTITY = 'cat_agentchangehistoryelastics';
const STATE_ENTITY = 'cat_agenttrackedstates';
const TOP_ARG = 11;
const SKIPTOKEN_ARG = 12;

/** The connector nests the real `$skiptoken` inside its `next` parameter. */
function connectorNextLink(entity: string, token: string): string {
  const inner = encodeURIComponent(`${entity}?$skiptoken=${token}`);
  return `https://connector.example/nextLink?organization=current&next=${inner}`;
}

function page(value: unknown[], nextLink?: string) {
  return { success: true, data: nextLink ? { value, '@odata.nextLink': nextLink } : { value } };
}

beforeEach(() => {
  listRecords.mockReset();
  updateRecord.mockReset();
  deleteRecord.mockReset();
  updateRecord.mockResolvedValue({ success: true, data: {} });
  deleteRecord.mockResolvedValue({ success: true });
});

describe('listChangeLog paging', () => {
  it('follows the nested connector link to older history without sending $top', async () => {
    listRecords.mockImplementation(async (_org: string, entity: string, ...rest: unknown[]) => {
      if (entity !== HISTORY_ENTITY) return page([]);
      return rest[SKIPTOKEN_ARG - 2] === 'page2'
        ? page([{ cat_agentchangehistoryelasticid: 'older', cat_changedon: '2026-01-01T00:00:00Z' }])
        : page(
            [{ cat_agentchangehistoryelasticid: 'newer', cat_changedon: '2026-02-01T00:00:00Z' }],
            connectorNextLink(HISTORY_ENTITY, 'page2'),
          );
    });
    const onOlderEntries = vi.fn();
    const onComplete = vi.fn();

    await listChangeLog('agent-1', undefined, undefined, undefined, 'config-1', onOlderEntries, onComplete);
    await vi.waitFor(() => expect(onComplete).toHaveBeenCalled());

    const historyCalls = listRecords.mock.calls.filter((call) => call[1] === HISTORY_ENTITY);
    expect(historyCalls.map((call) => call[SKIPTOKEN_ARG])).toEqual([undefined, 'page2']);
    expect(historyCalls.every((call) => call[TOP_ARG] === undefined)).toBe(true);
    expect(onOlderEntries).toHaveBeenCalled();
  });
});

describe('removeTrackingConfig cleanup paging', () => {
  const config = { id: 'config-1', agentId: 'agent-1', agentName: 'Agent', environmentId: 'central-env' };

  it.each([
    ['an unreadable', () => 'https://connector.example/nextLink?organization=current&next=nothing-here'],
    ['a repeated', () => connectorNextLink(STATE_ENTITY, 'same')],
  ])('deletes nothing when Dataverse returns %s next-page link', async (_label, nextLink) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    listRecords.mockImplementation(async (_org: string, entity: string) => {
      if (entity === STATE_ENTITY) return page([{ cat_agenttrackedstateid: 'state-1' }], nextLink());
      if (entity === 'cat_agenttrackingconfigurations') return page([{ cat_agenttrackingconfigurationid: 'config-1' }]);
      return page([]);
    });

    await expect(removeTrackingConfig(config)).resolves.toBe(true);
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());

    expect(String(warn.mock.calls[0][2])).toMatch(/invalid or repeated next-page link/);
    expect(deleteRecord).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('reads every page of related rows before deleting them', async () => {
    listRecords.mockImplementation(async (_org: string, entity: string, ...rest: unknown[]) => {
      if (entity === STATE_ENTITY) {
        return rest[SKIPTOKEN_ARG - 2] === 'page2'
          ? page([{ cat_agenttrackedstateid: 'state-2' }])
          : page([{ cat_agenttrackedstateid: 'state-1' }], connectorNextLink(STATE_ENTITY, 'page2'));
      }
      if (entity === 'cat_agenttrackingconfigurations') return page([{ cat_agenttrackingconfigurationid: 'config-1' }]);
      return page([]);
    });

    await removeTrackingConfig(config);
    await vi.waitFor(() =>
      expect(deleteRecord.mock.calls.some((call) => call[1] === 'cat_agenttrackingconfigurations')).toBe(true),
    );

    const stateDeletes = deleteRecord.mock.calls.filter((call) => call[1] === STATE_ENTITY).map((call) => call[2]);
    expect(stateDeletes).toEqual(['state-1', 'state-2']);
    const stateLists = listRecords.mock.calls.filter((call) => call[1] === STATE_ENTITY);
    expect(stateLists.every((call) => call[TOP_ARG] === undefined)).toBe(true);
  });
});
