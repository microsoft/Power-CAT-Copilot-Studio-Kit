/**
 * Data access for the feature Setup screen. Reads and updates cloud flows,
 * connection references and environment variables in the app's own environment
 * through the generated Dataverse and Power Apps for Makers services.
 */

import { getContext } from '@microsoft/power-apps/app';
import { MicrosoftDataverseService } from '../../generated/services/MicrosoftDataverseService';
import { PowerAppsforMakersService } from '../../generated/services/PowerAppsforMakersService';
import type {
  AvailableConnection,
  ConnectionReferenceSlot,
  EnvironmentVariableRecord,
  EnvironmentVariableSlot,
  FeatureSetupConfig,
  FeatureSetupStatus,
  FlowSlot,
  PortalHosts,
  SectionResult,
  SetupFlow,
} from '../types/featureSetup';
import {
  connectionKey,
  connectorApiName,
  environmentVariableType,
  flowStateFromCode,
  mergeDependencyNames,
  odataString,
  parseFlowDependencies,
  portalHostsFor,
  setupErrorMessage,
} from '../utils/featureSetupDependencies';

const ORG = 'current';
const POWER_AUTOMATE_REGION = 'cat_PowerAutomateEndpoint';
const VALUE_RELATION = 'environmentvariabledefinition_environmentvariablevalue';
const VALUE_SELECT = 'environmentvariablevalueid,value,modifiedon';

type Row = Record<string, unknown>;

interface OperationResult {
  success: boolean;
  data?: unknown;
  error?: unknown;
}

function str(row: Row, field: string): string | null {
  const value = row[field];
  return typeof value === 'string' && value !== '' ? value : null;
}

function errorDetail(result: OperationResult): string {
  const source = result.error ?? result.data;
  if (source instanceof Error) return source.message;
  if (typeof source === 'string') return source;
  if (source && typeof source === 'object') {
    const err = source as Record<string, unknown>;
    const inner = (err.error ?? (err.body as Record<string, unknown> | undefined)?.error) as
      | Record<string, unknown>
      | undefined;
    const message = inner?.message ?? err.message;
    if (typeof message === 'string') return message;
    return JSON.stringify(source);
  }
  return 'Unknown error';
}

function ensureSuccess(result: OperationResult): void {
  if (!result.success) throw new Error(errorDetail(result));
}

async function listRows(
  entity: string,
  options: { select?: string; filter?: string; orderby?: string; expand?: string; top?: number },
): Promise<Row[]> {
  const result = await MicrosoftDataverseService.ListRecordsWithOrganization(
    ORG,
    entity,
    undefined,
    undefined,
    undefined,
    undefined,
    options.select,
    options.filter,
    options.orderby,
    options.expand,
    undefined,
    options.top,
  );
  ensureSuccess(result);
  return ((result.data as { value?: Row[] } | undefined)?.value ?? []).filter(Boolean);
}

async function updateRow(entity: string, id: string, item: Record<string, unknown>): Promise<void> {
  ensureSuccess(
    await MicrosoftDataverseService.UpdateRecordWithOrganization('return=minimal', 'application/json', ORG, entity, id, item),
  );
}

async function settle<T>(action: string, load: () => Promise<T>): Promise<SectionResult<T>> {
  try {
    return { data: await load(), error: null };
  } catch (error) {
    console.error(`[FeatureSetup] Failed to ${action}`, error);
    return { data: null, error: setupErrorMessage(action, error) };
  }
}

/** Current Power Platform environment id from the Power Apps host, or null. */
export async function getEnvironmentId(): Promise<string | null> {
  try {
    const context = await getContext();
    const id = (context.app as unknown as Record<string, unknown>).environmentId;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

// ─── Cloud flows ─────────────────────────────────────────────────────────────

/** The feature's cloud flows, plus a "Not installed" slot for each missing required flow. */
export async function fetchFlows(config: FeatureSetupConfig): Promise<FlowSlot[]> {
  const required = config.requiredFlows ?? [];
  const nameClauses = [
    ...config.flowNamePrefixes.map((prefix) => `startswith(name,${odataString(prefix)})`),
    ...required.map((name) => `name eq ${odataString(name)}`),
  ];
  if (nameClauses.length === 0) return [];

  const rows = await listRows('workflows', {
    select: 'workflowid,name,statecode,resourceid,clientdata,componentstate',
    filter: `category eq 5 and type eq 1 and (${nameClauses.join(' or ')})`,
    orderby: 'name asc',
    top: 100,
  });

  const flows: SetupFlow[] = rows
    // componentstate 2 = deleted in an unmanaged layer.
    .filter((row) => Number(row.componentstate) !== 2)
    .map((row) => ({
      id: str(row, 'workflowid') ?? '',
      name: str(row, 'name') ?? '',
      resourceId: str(row, 'resourceid'),
      state: flowStateFromCode(row.statecode),
      dependencies: parseFlowDependencies(str(row, 'clientdata')),
    }));

  const slots: FlowSlot[] = flows.map((flow) => ({ name: flow.name, flow }));
  const installed = new Set(flows.map((flow) => flow.name.toLowerCase()));
  for (const name of required) {
    if (!installed.has(name.toLowerCase())) slots.push({ name, flow: null });
  }
  return slots.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Turns a cloud flow on or off. */
export async function setFlowState(flowId: string, on: boolean): Promise<void> {
  await updateRow('workflows', flowId, { statecode: on ? 1 : 0, statuscode: on ? 2 : 1 });
}

function installedFlows(flows: FlowSlot[] | null): SetupFlow[] {
  return (flows ?? []).flatMap((slot) => (slot.flow ? [slot.flow] : []));
}

// ─── Connection references ───────────────────────────────────────────────────

/** The feature's connection references, known ones first, then those found in its flows. */
export async function fetchConnectionReferences(
  config: FeatureSetupConfig,
  flows: FlowSlot[] | null,
): Promise<ConnectionReferenceSlot[]> {
  const usage = mergeDependencyNames(
    config.connectionReferences.map((ref) => ref.logicalName),
    installedFlows(flows).map((flow) => ({ name: flow.name, names: flow.dependencies.connectionReferences })),
  );
  if (usage.length === 0) return [];

  const rows = await listRows('connectionreferences', {
    select: 'connectionreferenceid,connectionreferencedisplayname,connectionreferencelogicalname,connectorid,connectionid',
    filter: `statecode eq 0 and (${usage
      .map((entry) => `connectionreferencelogicalname eq ${odataString(entry.name)}`)
      .join(' or ')})`,
  });
  const byName = new Map<string, Row>();
  for (const row of rows) {
    const key = str(row, 'connectionreferencelogicalname')?.toLowerCase();
    if (key && !byName.has(key)) byName.set(key, row);
  }

  return usage.map((entry) => {
    const known = config.connectionReferences.find((ref) => ref.logicalName.toLowerCase() === entry.name.toLowerCase());
    const row = byName.get(entry.name.toLowerCase());
    const connectorId = (row && str(row, 'connectorid')) ?? known?.connectorId ?? '';
    const displayName = known?.displayName ?? (row && str(row, 'connectionreferencedisplayname')) ?? entry.name;
    return {
      logicalName: entry.name,
      displayName,
      connectorId,
      usedBy: entry.usedBy,
      record: row
        ? {
            id: str(row, 'connectionreferenceid') ?? '',
            displayName,
            logicalName: str(row, 'connectionreferencelogicalname') ?? entry.name,
            connectorId,
            connectionId: str(row, 'connectionid'),
          }
        : null,
    };
  });
}

interface ApiHubConnection {
  name?: string;
  properties?: {
    displayName?: string;
    apiId?: string;
    statuses?: { status?: string }[];
    createdBy?: { displayName?: string };
    createdTime?: string;
  };
}

/** The signed-in user's connections for a connector in this environment, newest first. */
export async function fetchAvailableConnections(
  connectorId: string,
  environmentId: string,
): Promise<AvailableConnection[]> {
  const apiName = connectorApiName(connectorId);
  const result = await PowerAppsforMakersService.Get_Connections(
    '2016-11-01',
    `environment eq '${environmentId}' and apiId eq '/providers/Microsoft.PowerApps/apis/${apiName}'`,
    1000,
  );
  ensureSuccess(result);
  const rows = (result.data as { value?: ApiHubConnection[] } | undefined)?.value ?? [];
  return rows
    .filter((row) => row.properties?.apiId?.toLowerCase().endsWith(`/apis/${apiName}`))
    .map((row) => ({
      name: row.name ?? '',
      connectionKey: connectionKey(row.name),
      displayName: row.properties?.displayName ?? row.name ?? '',
      status: row.properties?.statuses?.[0]?.status ?? '',
      createdBy: row.properties?.createdBy?.displayName ?? '',
      createdTime: row.properties?.createdTime ?? '',
    }))
    .sort((a, b) => (Date.parse(b.createdTime) || 0) - (Date.parse(a.createdTime) || 0));
}

/**
 * Points a connection reference at a connection. The API Hub connection name is
 * stored unchanged: older connections use a prefixed name, and storing only its
 * trailing id would reference a connection that does not exist.
 */
export async function setConnection(connectionReferenceId: string, connectionName: string): Promise<void> {
  const name = connectionName.split('/').filter(Boolean).pop() ?? '';
  if (!connectionKey(name)) throw new Error('The selected connection has no valid connection id.');
  await updateRow('connectionreferences', connectionReferenceId, { connectionid: name });
}

// ─── Environment variables ───────────────────────────────────────────────────

function latestValue(rows: Row[]): Row | undefined {
  return [...rows].sort((a, b) => (Date.parse(str(b, 'modifiedon') ?? '') || 0) - (Date.parse(str(a, 'modifiedon') ?? '') || 0))[0];
}

async function listValueRows(definitionIds: string[]): Promise<Row[]> {
  if (definitionIds.length === 0) return [];
  return listRows('environmentvariablevalues', {
    select: `${VALUE_SELECT},_environmentvariabledefinitionid_value`,
    filter: definitionIds.map((id) => `_environmentvariabledefinitionid_value eq ${id}`).join(' or '),
  });
}

async function readDefinitions(
  schemaNames: readonly string[],
  displayNames: readonly string[],
): Promise<EnvironmentVariableRecord[]> {
  const clauses = [
    ...schemaNames.map((name) => `schemaname eq ${odataString(name)}`),
    ...displayNames.map((name) => `displayname eq ${odataString(name)}`),
  ];
  if (clauses.length === 0) return [];

  const rows = await listRows('environmentvariabledefinitions', {
    select: 'environmentvariabledefinitionid,schemaname,displayname,description,type,defaultvalue',
    filter: clauses.join(' or '),
    expand: `${VALUE_RELATION}($select=${VALUE_SELECT})`,
  });

  const valuesByDefinition = new Map<string, Row[]>();
  for (const row of rows) {
    const expanded = row[VALUE_RELATION];
    if (Array.isArray(expanded) && expanded.length > 0) {
      valuesByDefinition.set(str(row, 'environmentvariabledefinitionid') ?? '', expanded as Row[]);
    }
  }
  const missing = rows
    .map((row) => str(row, 'environmentvariabledefinitionid'))
    .filter((id): id is string => !!id && !valuesByDefinition.has(id));
  if (missing.length > 0) {
    // Some hosts return no expanded rows, so values are read directly as a fallback.
    for (const value of await listValueRows(missing)) {
      const definitionId = str(value, '_environmentvariabledefinitionid_value') ?? '';
      valuesByDefinition.set(definitionId, [...(valuesByDefinition.get(definitionId) ?? []), value]);
    }
  }

  return rows.map((row) => {
    const definitionId = str(row, 'environmentvariabledefinitionid') ?? '';
    const value = latestValue(valuesByDefinition.get(definitionId) ?? []);
    return {
      definitionId,
      schemaName: str(row, 'schemaname') ?? '',
      displayName: str(row, 'displayname') ?? '',
      description: str(row, 'description') ?? '',
      type: environmentVariableType(row.type),
      defaultValue: typeof row.defaultvalue === 'string' ? row.defaultvalue : null,
      valueId: value ? str(value, 'environmentvariablevalueid') : null,
      value: value && typeof value.value === 'string' ? value.value : null,
    };
  });
}

/** The feature's environment variables, known ones first, then those found in its flows. */
export async function fetchEnvironmentVariables(
  config: FeatureSetupConfig,
  flows: FlowSlot[] | null,
): Promise<EnvironmentVariableSlot[]> {
  const known = config.environmentVariables ?? [];
  const usage = mergeDependencyNames(
    known.flatMap((variable) => (variable.schemaName ? [variable.schemaName] : [])),
    installedFlows(flows).map((flow) => ({ name: flow.name, names: flow.dependencies.environmentVariables })),
  );
  // Display names are matched too, in case a schema name differs in this environment.
  const records = await readDefinitions(
    usage.map((entry) => entry.name),
    known.map((variable) => variable.displayName),
  );

  const bySchema = (name: string) => records.find((record) => record.schemaName.toLowerCase() === name.toLowerCase());
  const byDisplay = (name: string) => records.find((record) => record.displayName.toLowerCase() === name.toLowerCase());
  const usedBy = (schemaName: string | undefined) =>
    usage.find((entry) => entry.name.toLowerCase() === schemaName?.toLowerCase())?.usedBy ?? [];

  const listed = new Set<string>();
  const slots: EnvironmentVariableSlot[] = known.map((variable) => {
    const record = (variable.schemaName && bySchema(variable.schemaName)) || byDisplay(variable.displayName) || null;
    const schemaName = record?.schemaName || variable.schemaName;
    for (const name of [variable.schemaName, schemaName]) if (name) listed.add(name.toLowerCase());
    return {
      key: (variable.schemaName ?? variable.displayName).toLowerCase(),
      schemaName,
      displayName: variable.displayName,
      options: variable.options,
      usedBy: usedBy(schemaName),
      record,
    };
  });
  for (const entry of usage) {
    if (listed.has(entry.name.toLowerCase())) continue;
    const record = bySchema(entry.name) ?? null;
    slots.push({
      key: entry.name.toLowerCase(),
      schemaName: entry.name,
      displayName: record?.displayName || entry.name,
      usedBy: entry.usedBy,
      record,
    });
  }
  return slots;
}

async function findValueId(definitionId: string): Promise<string | null> {
  const latest = latestValue(await listValueRows([definitionId]));
  return latest ? str(latest, 'environmentvariablevalueid') : null;
}

/** Saves an environment variable's current value, creating the value row when none exists. */
export async function saveEnvironmentVariable(record: EnvironmentVariableRecord, value: string): Promise<void> {
  const valueId = record.valueId ?? (await findValueId(record.definitionId));
  if (valueId) {
    await updateRow('environmentvariablevalues', valueId, { value });
    return;
  }
  ensureSuccess(
    await MicrosoftDataverseService.CreateRecordWithOrganization('return=minimal', 'application/json', ORG, 'environmentvariablevalues', {
      schemaname: record.schemaName,
      value,
      'EnvironmentVariableDefinitionId@odata.bind': `/environmentvariabledefinitions(${record.definitionId})`,
    }),
  );
}

// ─── Status ──────────────────────────────────────────────────────────────────

async function readPortalHosts(environmentVariables: EnvironmentVariableSlot[] | null): Promise<PortalHosts> {
  const fromSection = environmentVariables?.find((slot) => slot.schemaName?.toLowerCase() === POWER_AUTOMATE_REGION.toLowerCase());
  if (fromSection) return portalHostsFor(fromSection.record?.value ?? fromSection.record?.defaultValue);
  try {
    const [record] = await readDefinitions([POWER_AUTOMATE_REGION], []);
    return portalHostsFor(record?.value ?? record?.defaultValue);
  } catch {
    return portalHostsFor(null);
  }
}

/** Loads every Setup section; a failing section reports its own error without hiding the others. */
export async function fetchFeatureSetupStatus(config: FeatureSetupConfig): Promise<FeatureSetupStatus> {
  const [environmentId, flows] = await Promise.all([
    getEnvironmentId(),
    settle('read cloud flows', () => fetchFlows(config)),
  ]);
  const [connectionReferences, environmentVariables] = await Promise.all([
    settle('read connection references', () => fetchConnectionReferences(config, flows.data)),
    settle('read environment variables', () => fetchEnvironmentVariables(config, flows.data)),
  ]);
  const portals = await readPortalHosts(environmentVariables.data);
  return { environmentId, portals, flows, connectionReferences, environmentVariables };
}
