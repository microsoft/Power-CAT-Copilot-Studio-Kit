import { beforeEach, describe, expect, it, vi } from 'vitest';

const listRecords = vi.fn();
const createRecord = vi.fn();
const updateRecord = vi.fn();
const deleteRecord = vi.fn();

vi.mock('../../../../generated/services/MicrosoftDataverseService', () => ({
  MicrosoftDataverseService: {
    ListRecordsWithOrganization: (...args: unknown[]) => listRecords(...args),
    CreateRecordWithOrganization: (...args: unknown[]) => createRecord(...args),
    UpdateRecordWithOrganization: (...args: unknown[]) => updateRecord(...args),
    DeleteRecordWithOrganization: (...args: unknown[]) => deleteRecord(...args),
  },
}));

vi.mock('@microsoft/power-apps/app', () => ({
  getContext: async () => ({ app: { environmentId: 'central-env' }, user: {} }),
}));

vi.mock('../connection-mode', () => ({ shouldUseLocalStore: async () => false }));

const { isSameOrg, webApplicationUrl } = await import('../tracking-org');
const { addTrackingConfig, checkSourceCentralEnvironment } = await import('../change-tracker-service');

const CENTRAL_URL = 'https://central.crm.dynamics.com';
const SOURCE_URL = 'https://source.crm.dynamics.com';
const CONFIG_ENTITY = 'cat_agenttrackingconfigurations';

function ok(value: unknown[]) {
  return { success: true, data: { value } };
}

function currentOrganization() {
  return {
    success: true,
    data: { Detail: { Endpoints: { Keys: ['WebApplication'], Values: [`${CENTRAL_URL}/`] } } },
  };
}

describe('environment URL helpers', () => {
  it('matches the same organization across Web API hosts, case and trailing paths', () => {
    expect(isSameOrg('https://Org.api.crm.dynamics.com/', 'https://org.crm.dynamics.com')).toBe(true);
    expect(isSameOrg('https://org.crm.dynamics.com', 'https://other.crm.dynamics.com')).toBe(false);
    expect(isSameOrg('', '')).toBe(false);
  });

  it('reads the WebApplication endpoint from RetrieveCurrentOrganization', () => {
    expect(webApplicationUrl(currentOrganization().data)).toBe(CENTRAL_URL);
    expect(webApplicationUrl({})).toBe('');
  });
});

describe('checkSourceCentralEnvironment', () => {
  let centralVariable: { defaultvalue?: string; values: string[] } | undefined;
  let valueLookupFails = false;

  beforeEach(() => {
    listRecords.mockReset();
    centralVariable = undefined;
    valueLookupFails = false;
    listRecords.mockImplementation(async (org: string, entity: string, ...rest: unknown[]) => {
      if (org === 'current' && entity.startsWith('RetrieveCurrentOrganization')) return currentOrganization();
      if (entity === 'environmentvariabledefinitions') {
        return ok(
          centralVariable && rest[5] === "schemaname eq 'cat_AgentChangeTrackerBaseEnvironmentURL'"
            ? [
                {
                  environmentvariabledefinitionid: 'definition-1',
                  defaultvalue: centralVariable.defaultvalue,
                  environmentvariabledefinition_environmentvariablevalue: centralVariable.values.map(
                    (value) => ({ value }),
                  ),
                },
              ]
            : [],
        );
      }
      if (entity === 'environmentvariablevalues' && valueLookupFails) return { success: false };
      return ok([]);
    });
  });

  it('reports unknown when the current value cannot be read', async () => {
    centralVariable = { defaultvalue: `${CENTRAL_URL}/`, values: [] };
    valueLookupFails = true;
    await expect(checkSourceCentralEnvironment(SOURCE_URL)).resolves.toEqual({ status: 'unknown' });
  });

  it('reports a mismatch when the source sends its changes to another environment', async () => {
    centralVariable = { values: ['https://elsewhere.crm.dynamics.com/'] };
    await expect(checkSourceCentralEnvironment(SOURCE_URL)).resolves.toEqual({
      status: 'mismatch',
      centralUrl: CENTRAL_URL,
      configuredUrl: 'https://elsewhere.crm.dynamics.com',
    });
  });

  it('reports a missing value when the variable has no current or default value', async () => {
    await expect(checkSourceCentralEnvironment(SOURCE_URL)).resolves.toEqual({
      status: 'missing',
      centralUrl: CENTRAL_URL,
    });
  });

  it('accepts a default value that points to this environment', async () => {
    centralVariable = { defaultvalue: 'https://central.api.crm.dynamics.com/', values: [] };
    await expect(checkSourceCentralEnvironment(SOURCE_URL)).resolves.toEqual({ status: 'ok' });
  });

  it('skips the variable lookup for an agent in this environment', async () => {
    await expect(checkSourceCentralEnvironment(`${CENTRAL_URL}/`)).resolves.toEqual({ status: 'ok' });
    expect(listRecords.mock.calls.some((call) => call[1] === 'environmentvariabledefinitions')).toBe(false);
  });
});

describe('addTrackingConfig', () => {
  beforeEach(() => {
    listRecords.mockReset();
    createRecord.mockReset();
    updateRecord.mockReset();
    createRecord.mockResolvedValue({ success: true, data: {} });
    updateRecord.mockResolvedValue({ success: true, data: {} });
    listRecords.mockImplementation(async (_org: string, entity: string, ...rest: unknown[]) => {
      const filter = rest[5];
      if (entity === CONFIG_ENTITY && typeof filter === 'string' && filter.startsWith('cat_agentid')) {
        return ok([
          {
            cat_agenttrackingconfigurationid: 'existing-config',
            cat_agentid: 'agent-1',
            cat_name: 'Old name',
            cat_sourceenvironmentid: '{SOURCE-ENV}',
            cat_sourceenvironmenturl: SOURCE_URL,
            cat_statuscode: 335350001,
          },
        ]);
      }
      if (entity === 'bots') return ok([{ botid: 'agent-1', name: 'Agent' }]);
      return ok([]);
    });
  });

  it('updates the configuration the source environment already holds for the agent', async () => {
    await addTrackingConfig({
      agentId: 'agent-1',
      agentName: 'Agent',
      environmentId: 'source-env',
      environmentUrl: SOURCE_URL,
    });

    const configCreates = createRecord.mock.calls.filter((call) => call[3] === CONFIG_ENTITY);
    expect(configCreates).toHaveLength(1);
    expect(configCreates[0][2]).toBe('current');
    expect(configCreates[0][4]).toMatchObject({ cat_agenttrackingconfigurationid: 'existing-config' });

    const sourceUpdates = updateRecord.mock.calls.filter(
      (call) => call[2] === SOURCE_URL && call[3] === CONFIG_ENTITY,
    );
    expect(sourceUpdates.map((call) => call[4])).toEqual(['existing-config', 'existing-config']);
    expect(sourceUpdates[0][5]).toMatchObject({ cat_name: 'Agent', cat_statuscode: 335350000 });
    expect(sourceUpdates[0][5]).not.toHaveProperty('cat_agenttrackingconfigurationid');
    expect(sourceUpdates[1][5]).toEqual({ cat_statuscode: 335350001 });
  });

  it('leaves existing records untouched when the central configuration cannot be created', async () => {
    deleteRecord.mockReset();
    createRecord.mockResolvedValue({ success: false, error: { message: 'Duplicate record' } });

    await expect(
      addTrackingConfig({
        agentId: 'agent-1',
        agentName: 'Agent',
        environmentId: 'source-env',
        environmentUrl: SOURCE_URL,
      }),
    ).rejects.toThrow();

    expect(deleteRecord).not.toHaveBeenCalled();
    expect(updateRecord).not.toHaveBeenCalled();
  });
});
