/**
 * Pure helpers for the feature Setup screen: reading a cloud flow's dependencies
 * from its `clientdata`, merging them with the names a feature already knows,
 * and mapping Dataverse codes to display values. No service imports, so the
 * logic stays unit-testable.
 */

import type {
  DependencyUsage,
  EnvironmentVariableType,
  FlowDependencies,
  FlowState,
  PortalHosts,
} from '../types/featureSetup';

const EMPTY_DEPENDENCIES: FlowDependencies = { connectionReferences: [], environmentVariables: [] };

/** Matches a trailing "(prefix_SchemaName)" in a flow parameter key. */
const SCHEMA_SUFFIX = /\(([A-Za-z0-9]+_[A-Za-z0-9_]+)\)\s*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function addUnique(target: string[], seen: Set<string>, value: string | null): void {
  if (!value) return;
  const key = value.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  target.push(value);
}

/**
 * Reads the connection reference logical names and environment variable schema
 * names a cloud flow uses from its `clientdata` JSON. Names are de-duplicated
 * case-insensitively, keeping the first casing seen. Invalid or missing
 * clientdata returns empty lists.
 */
export function parseFlowDependencies(clientdata: string | null | undefined): FlowDependencies {
  if (!clientdata) return EMPTY_DEPENDENCIES;
  let parsed: unknown;
  try {
    parsed = JSON.parse(clientdata);
  } catch {
    return EMPTY_DEPENDENCIES;
  }
  const properties = isRecord(parsed) && isRecord(parsed.properties) ? parsed.properties : null;
  if (!properties) return EMPTY_DEPENDENCIES;

  const connectionReferences: string[] = [];
  const seenRefs = new Set<string>();
  if (isRecord(properties.connectionReferences)) {
    for (const ref of Object.values(properties.connectionReferences)) {
      if (!isRecord(ref)) continue;
      const nested = isRecord(ref.connection) ? nonEmptyString(ref.connection.connectionReferenceLogicalName) : null;
      addUnique(connectionReferences, seenRefs, nested ?? nonEmptyString(ref.connectionReferenceLogicalName));
    }
  }

  const environmentVariables: string[] = [];
  const seenVars = new Set<string>();
  const definition = isRecord(properties.definition) ? properties.definition : null;
  if (definition && isRecord(definition.parameters)) {
    for (const [key, parameter] of Object.entries(definition.parameters)) {
      if (key.startsWith('$')) continue;
      const metadata = isRecord(parameter) && isRecord(parameter.metadata) ? parameter.metadata : null;
      const fromMetadata = metadata ? nonEmptyString(metadata.schemaName) : null;
      addUnique(environmentVariables, seenVars, fromMetadata ?? SCHEMA_SUFFIX.exec(key)?.[1] ?? null);
    }
  }

  return { connectionReferences, environmentVariables };
}

/**
 * Merges the names a feature already knows with the names found in its flows.
 * Known names come first in their given order; names found only in flows follow,
 * sorted alphabetically. Each entry lists the flows that use it.
 */
export function mergeDependencyNames(
  known: readonly string[],
  flows: readonly { name: string; names: readonly string[] }[],
): DependencyUsage[] {
  const byKey = new Map<string, DependencyUsage>();
  const ordered: DependencyUsage[] = [];
  for (const name of known) {
    const key = name.toLowerCase();
    if (byKey.has(key)) continue;
    const entry = { name, usedBy: [] };
    byKey.set(key, entry);
    ordered.push(entry);
  }

  const discovered: DependencyUsage[] = [];
  for (const flow of flows) {
    for (const name of flow.names) {
      const key = name.toLowerCase();
      let entry = byKey.get(key);
      if (!entry) {
        entry = { name, usedBy: [] };
        byKey.set(key, entry);
        discovered.push(entry);
      }
      if (!entry.usedBy.includes(flow.name)) entry.usedBy.push(flow.name);
    }
  }

  discovered.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return [...ordered, ...discovered];
}

/** Lower-cased trailing 32 hex characters of a connection id or name, or null. */
export function connectionKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const hex = raw.toLowerCase().replace(/[^0-9a-f]/g, '');
  return hex.length >= 32 ? hex.slice(-32) : null;
}

/** Short API name of a connector, for example `shared_commondataserviceforapps`. */
export function connectorApiName(connectorId: string): string {
  return (connectorId.split('/').filter(Boolean).pop() ?? connectorId).toLowerCase();
}

/** Workflow statecode: 1 = on, 2 = suspended, anything else = off. */
export function flowStateFromCode(statecode: unknown): FlowState {
  const code = Number(statecode);
  if (code === 1) return 'on';
  if (code === 2) return 'suspended';
  return 'off';
}

function childFlowDepth(name: string): number {
  const lower = name.toLowerCase();
  if (lower.includes('great-grandchild')) return 3;
  if (lower.includes('grandchild')) return 2;
  if (lower.includes('(child)')) return 1;
  return 0;
}

/**
 * Orders flow names for turning on: the deepest child flows first, so a parent
 * flow is turned on only after the flows it calls. Ties keep their given order.
 */
export function orderForActivation<T extends { name: string }>(flows: readonly T[]): T[] {
  return flows
    .map((flow, index) => ({ flow, index, depth: childFlowDepth(flow.name) }))
    .sort((a, b) => b.depth - a.depth || a.index - b.index)
    .map((entry) => entry.flow);
}

const ENV_VAR_TYPES: Record<number, EnvironmentVariableType> = {
  100000000: 'text',
  100000001: 'number',
  100000002: 'boolean',
  100000003: 'json',
  100000004: 'datasource',
  100000005: 'secret',
};

export function environmentVariableType(code: unknown): EnvironmentVariableType {
  return ENV_VAR_TYPES[Number(code)] ?? 'unknown';
}

/** Portal hosts for the cloud named by the Power Automate Region environment variable. */
export function portalHostsFor(region: string | null | undefined): PortalHosts {
  const normalized = (region ?? '').toLowerCase().replace(/[\s()]/g, '');
  if (normalized === 'gcchigh') {
    return { powerAutomate: 'https://make.high.powerautomate.us', makerPortal: 'https://make.high.powerapps.us' };
  }
  if (normalized === 'gcc') {
    return { powerAutomate: 'https://make.gov.powerautomate.us', makerPortal: 'https://make.gov.powerapps.us' };
  }
  if (normalized === 'dod') {
    return {
      powerAutomate: 'https://make.powerautomate.appsplatform.us',
      makerPortal: 'https://make.apps.appsplatform.us',
    };
  }
  return { powerAutomate: 'https://make.powerautomate.com', makerPortal: 'https://make.powerapps.com' };
}

const PRIVILEGE_ERROR = /privilege|permission|forbidden|0x80040220|0x80048405|\b403\b/i;

/** User-facing message for a failed setup action; privilege errors get a fixed message. */
export function setupErrorMessage(action: string, error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error ?? '');
  if (PRIVILEGE_ERROR.test(detail)) {
    return `You don't have permission to ${action}. Ask an environment admin for access.`;
  }
  return detail ? `Couldn't ${action}. ${detail}` : `Couldn't ${action}.`;
}

/** Validation message for an edited environment variable value, or null when valid. */
export function validateEnvironmentVariableValue(type: EnvironmentVariableType, value: string): string | null {
  if (type === 'number' && (value.trim() === '' || !Number.isFinite(Number(value)))) {
    return 'Enter a number.';
  }
  if (type === 'json') {
    try {
      JSON.parse(value);
    } catch {
      return 'Enter valid JSON.';
    }
  }
  return null;
}

/** Interprets an environment variable boolean value ("yes"/"no", "true"/"false", "1"/"0"). */
export function isTruthyEnvironmentValue(value: string | null | undefined): boolean {
  return ['yes', 'true', '1'].includes((value ?? '').trim().toLowerCase());
}

/** Escapes a value for an OData string literal. */
export function odataString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}
