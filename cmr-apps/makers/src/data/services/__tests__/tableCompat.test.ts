import { beforeEach, describe, expect, it, vi } from 'vitest';

const { listRecords } = vi.hoisted(() => ({ listRecords: vi.fn() }));

vi.mock('../../../../generated/services/MicrosoftDataverseService', () => ({
  MicrosoftDataverseService: { ListRecordsWithOrganization: listRecords },
}));

import { createTableService, DataverseRequestError } from '../tableCompat';

interface Row {
  id: string;
  score?: number | string | null;
}

function makeTable() {
  return {
    CreateRecord: vi.fn().mockResolvedValue({ success: true, data: {} }),
    UpdateRecord: vi.fn().mockResolvedValue({ success: true, data: {} }),
    DeleteRecord: vi.fn().mockResolvedValue({ success: true, data: undefined }),
  };
}

describe('createTableService', () => {
  beforeEach(() => listRecords.mockReset());

  it('joins select and orderBy and returns the rows from value', async () => {
    listRecords.mockResolvedValue({ success: true, data: { value: [{ id: 'a' }, { id: 'b' }] } });
    const service = createTableService<Row, Row, 'id'>('rows', makeTable());

    const result = await service.getAll({ select: ['id', 'score'], orderBy: ['score desc', 'id'], filter: 'x', top: 5 });

    expect(result.data).toEqual([{ id: 'a' }, { id: 'b' }]);
    const args = listRecords.mock.calls[0];
    expect(args[0]).toBe('current');
    expect(args[1]).toBe('rows');
    expect(args[6]).toBe('id,score');
    expect(args[7]).toBe('x');
    expect(args[8]).toBe('score desc,id');
    expect(args[11]).toBe(5);
  });

  it('turns a plain error object into an Error that keeps the status', async () => {
    listRecords.mockResolvedValue({ success: false, data: undefined, error: { message: 'Forbidden', status: 403 } });
    const service = createTableService<Row, Row, 'id'>('rows', makeTable());

    const result = await service.getAll();

    expect(result.error).toBeInstanceOf(DataverseRequestError);
    expect(result.error?.message).toBe('Forbidden');
    expect((result.error as DataverseRequestError).status).toBe(403);
  });

  it('throws when a delete fails', async () => {
    const table = makeTable();
    table.DeleteRecord.mockResolvedValue({ success: false, error: { message: 'Not found', status: 404 } });
    const service = createTableService<Row, Row, 'id'>('rows', table);

    await expect(service.delete('a')).rejects.toThrow('Not found');
  });

  it('writes numeric text as numbers and empty text as null for number columns', async () => {
    const table = makeTable();
    const service = createTableService<Row, Row, 'id'>('rows', table, { numericColumns: ['score'] });

    await service.create({ score: '85' });
    await service.update('a', { score: ' ' });

    expect(table.CreateRecord).toHaveBeenCalledWith({ score: 85 });
    expect(table.UpdateRecord).toHaveBeenCalledWith('a', { score: null });
  });
});
