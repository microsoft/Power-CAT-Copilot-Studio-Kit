import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../generated/services/MicrosoftDataverseService', () => ({
  MicrosoftDataverseService: {
    ListRecordsWithOrganization: vi.fn(),
    CreateRecordWithOrganization: vi.fn(),
    UpdateRecordWithOrganization: vi.fn(),
  },
}));

import { MicrosoftDataverseService } from '../../../../generated/services/MicrosoftDataverseService';
import { ModelRetirementService } from '../services/ModelRetirementService';

const list = vi.mocked(MicrosoftDataverseService.ListRecordsWithOrganization);
const create = vi.mocked(MicrosoftDataverseService.CreateRecordWithOrganization);
const update = vi.mocked(MicrosoftDataverseService.UpdateRecordWithOrganization);

beforeEach(() => {
  vi.resetAllMocks();
});

describe('ModelRetirementService connector access', () => {
  it('reads the catalog through the current-environment connector and follows next links', async () => {
    list.mockResolvedValueOnce({
      success: true,
      data: {
        value: [{ cat_modelretirementid: 'first', cat_name: 'First' }],
        '@odata.nextLink': 'https://example.test/api/data/v9.2/cat_modelretirements?$skiptoken=next%2Bpage',
      },
    }).mockResolvedValueOnce({
      success: true,
      data: { value: [{ cat_modelretirementid: 'second', cat_name: 'Second' }] },
    });

    expect((await ModelRetirementService.listCatalog()).map((row) => row.id)).toEqual(['first', 'second']);
    expect(list.mock.calls[0]?.slice(0, 2)).toEqual(['current', 'cat_modelretirements']);
    expect(list.mock.calls[0]?.[6]).toBeUndefined();
    expect(list.mock.calls[1]?.[12]).toBe('next+page');
  });

  it('reads impacts and preserves SDK continuation tokens', async () => {
    list.mockResolvedValueOnce({
      success: true,
      data: { value: [{ cat_modelretirementimpactid: 'impact' }] },
      skipToken: 'sdk-token',
    }).mockResolvedValueOnce({ success: true, data: { value: [] } });

    expect((await ModelRetirementService.listImpacts())[0]?.id).toBe('impact');
    expect(list.mock.calls[0]?.[1]).toBe('cat_modelretirementimpacts');
    expect(list.mock.calls[1]?.[12]).toBe('sdk-token');
  });

  it('passes ordering and limits for notification and scan history', async () => {
    list.mockResolvedValue({ success: true, data: { value: [] } });

    await ModelRetirementService.listNotifications(25);
    await ModelRetirementService.listRecentScans(5);

    expect(list.mock.calls.map((call) => [call[1], call[8], call[11]])).toEqual([
      ['cat_modelretirementnotifications', 'createdon desc', 25],
      ['cat_modelretirementscans', 'createdon desc', 5],
    ]);
  });

  it('starts scans and records notifications through connector writes', async () => {
    create.mockResolvedValue({ success: true, data: undefined });
    update.mockResolvedValue({ success: true, data: {} });

    await ModelRetirementService.startScan();
    expect(create).toHaveBeenCalledWith(
      'return=minimal', 'application/json', 'current', 'cat_modelretirementscans',
      expect.objectContaining({ cat_triggercode: expect.any(Number) }),
    );

    await expect(ModelRetirementService.recordNotifications([{
      recipient: 'owner@example.test',
      subject: 'Model retirement',
      body: 'Review the impact.',
      dedupeKey: 'notice-1',
      templateVersion: 'v1',
      impactIds: ['impact'],
    }])).resolves.toBe(1);

    expect(create).toHaveBeenLastCalledWith(
      'return=minimal', 'application/json', 'current', 'cat_modelretirementnotifications',
      expect.objectContaining({ 'cat_Impact@odata.bind': '/cat_modelretirementimpacts(impact)' }),
    );
    expect(update).toHaveBeenCalledWith(
      'return=minimal', 'application/json', 'current', 'cat_modelretirementimpacts', 'impact',
      expect.objectContaining({ cat_notificationstatuscode: expect.any(Number) }),
    );
  });

  it('confirms and dismisses catalog entries using connector updates', async () => {
    list.mockResolvedValue({
      success: true,
      data: { value: [{ cat_modelretirementid: 'retirement', cat_catalogversion: 2, cat_pendingreplacementmodel: 'New model' }] },
    });
    update.mockResolvedValue({ success: true, data: {} });
    const [entry] = await ModelRetirementService.listCatalog();

    await ModelRetirementService.confirm(entry);
    expect(update).toHaveBeenCalledWith(
      'return=minimal', 'application/json', 'current', 'cat_modelretirements', 'retirement',
      expect.objectContaining({ cat_catalogversion: 3, cat_replacementmodel: 'New model' }),
    );
    await ModelRetirementService.dismiss(entry, 'Not applicable');
    expect(update).toHaveBeenLastCalledWith(
      'return=minimal', 'application/json', 'current', 'cat_modelretirements', 'retirement',
      expect.objectContaining({ cat_dismissreason: 'Not applicable' }),
    );
  });

  it('rejects connector failures and malformed responses rather than returning an empty list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    list.mockResolvedValueOnce({ success: false, data: {}, error: new Error('Access denied') });
    await expect(ModelRetirementService.listCatalog()).rejects.toThrow('Access denied');

    list.mockResolvedValueOnce({ success: true, data: {} });
    await expect(ModelRetirementService.listCatalog()).rejects.toThrow('invalid cat_modelretirements response');

    list.mockResolvedValueOnce({ success: true, data: { value: [null] } });
    await expect(ModelRetirementService.listCatalog()).rejects.toThrow('invalid cat_modelretirements response');
    vi.restoreAllMocks();
  });
});
