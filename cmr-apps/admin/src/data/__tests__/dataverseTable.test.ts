import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('../services/MicrosoftDataverseService', () => ({
  MicrosoftDataverseService: {
    ListRecordsWithOrganization: calls.list,
    DeleteRecordWithOrganization: calls.remove,
  },
}));

import { Cat_environmentgroupsesService } from '../services/Cat_environmentgroupsesService';
import { paginatedFetchAll } from '../../shared/services/paginatedFetchAll';
import { EnvironmentGroupService } from '../../features/agent-inventory/settings/services/EnvironmentGroupService';

const nextLink = (token: string) =>
  `https://example.test/next?next=${encodeURIComponent(`/api/data/v9.2/cat_environmentgroupses?$skiptoken=${token}`)}`;

beforeEach(() => {
  calls.list.mockReset();
  calls.remove.mockReset();
});

describe('per-table Dataverse wrappers', () => {
  it('reads every page by following the connector next link', async () => {
    calls.list
      .mockResolvedValueOnce({ success: true, data: { value: [{ cat_name: 'A' }], '@odata.nextLink': nextLink('page2') } })
      .mockResolvedValueOnce({ success: true, data: { value: [{ cat_name: 'B' }] } });

    const rows = await paginatedFetchAll(
      (options) => Cat_environmentgroupsesService.getAll(options),
      { select: ['cat_name'], filter: 'statecode eq 0' },
    );

    expect(rows.map((row) => row.cat_name)).toEqual(['A', 'B']);
    expect(calls.list).toHaveBeenCalledTimes(2);
    expect(calls.list.mock.calls[0]).toEqual(expect.arrayContaining(['current', 'cat_environmentgroupses', 'cat_name', 'statecode eq 0']));
    expect(calls.list.mock.calls[0][12]).toBeUndefined();
    expect(calls.list.mock.calls[1][12]).toBe('page2');
  });

  it('turns a failed delete into a thrown error with the Dataverse message', async () => {
    calls.remove.mockResolvedValue({ success: false, error: { message: 'Access denied', status: 403 } });

    const result = await Cat_environmentgroupsesService.delete('group-1');
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(Error);
    expect(calls.remove).toHaveBeenCalledWith('current', 'cat_environmentgroupses', 'group-1');

    await expect(EnvironmentGroupService.delete('group-1')).rejects.toThrow('Access denied');
  });
});
