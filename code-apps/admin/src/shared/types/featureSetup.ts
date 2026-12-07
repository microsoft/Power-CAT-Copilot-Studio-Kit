/**
 * Types for the shared feature Setup screen: a feature declares the cloud flows,
 * connection references and environment variables it depends on, and the screen
 * shows their live state in the current environment.
 */

/** A connection reference the feature knows it needs, shown even when no flow is found. */
export interface KnownConnectionReference {
  logicalName: string;
  displayName: string;
  /** Connector path or short API name, for example `shared_commondataserviceforapps`. */
  connectorId: string;
}

/** An environment variable the feature knows it needs. Matched by schema name, else by display name. */
export interface KnownEnvironmentVariable {
  schemaName?: string;
  displayName: string;
  /** Allowed values; renders a dropdown instead of a free-text editor. */
  options?: readonly string[];
}

export interface FeatureSetupConfig {
  /** Stable feature id, used in query keys and the screen id. */
  id: string;
  featureName: string;
  /** Cloud flows whose names start with any of these prefixes belong to the feature. */
  flowNamePrefixes: readonly string[];
  /** Flows the feature cannot work without; listed as "Not installed" when missing. */
  requiredFlows?: readonly string[];
  connectionReferences: readonly KnownConnectionReference[];
  environmentVariables?: readonly KnownEnvironmentVariable[];
  /** Tooltip text for each section header. */
  info?: {
    connectionReferences?: string;
    flows?: string;
    environmentVariables?: string;
  };
}

/** Connection references and environment variables a flow uses, read from its definition. */
export interface FlowDependencies {
  connectionReferences: string[];
  environmentVariables: string[];
}

export type FlowState = 'on' | 'off' | 'suspended';

export interface SetupFlow {
  id: string;
  name: string;
  /** Flow id used by the Power Automate portal. */
  resourceId: string | null;
  state: FlowState;
  dependencies: FlowDependencies;
}

/** One row in the Cloud flows section. `flow` is null when a required flow is not installed. */
export interface FlowSlot {
  name: string;
  flow: SetupFlow | null;
}

/** A dependency name together with the flows that use it. */
export interface DependencyUsage {
  name: string;
  usedBy: string[];
}

export interface ConnectionReferenceRecord {
  id: string;
  displayName: string;
  logicalName: string;
  connectorId: string;
  connectionId: string | null;
}

/** One row in the Connection references section. `record` is null when not installed. */
export interface ConnectionReferenceSlot {
  logicalName: string;
  displayName: string;
  connectorId: string;
  usedBy: string[];
  record: ConnectionReferenceRecord | null;
}

export interface AvailableConnection {
  /** API Hub connection name; stored unchanged on the connection reference. */
  name: string;
  /** Trailing 32 hex characters, used to match the stored connection id. */
  connectionKey: string | null;
  displayName: string;
  status: string;
  createdBy: string;
  createdTime: string;
}

export type EnvironmentVariableType =
  | 'text'
  | 'number'
  | 'boolean'
  | 'json'
  | 'datasource'
  | 'secret'
  | 'unknown';

export interface EnvironmentVariableRecord {
  definitionId: string;
  schemaName: string;
  displayName: string;
  description: string;
  type: EnvironmentVariableType;
  defaultValue: string | null;
  /** Current value row; null when only the default value applies. */
  valueId: string | null;
  value: string | null;
}

/** One row in the Environment variables section. `record` is null when not installed. */
export interface EnvironmentVariableSlot {
  key: string;
  schemaName?: string;
  displayName: string;
  options?: readonly string[];
  usedBy: string[];
  record: EnvironmentVariableRecord | null;
}

export interface PortalHosts {
  powerAutomate: string;
  makerPortal: string;
}

/** Each section loads on its own; a failed section carries its own error. */
export type SectionResult<T> = { data: T; error: null } | { data: null; error: string };

export interface FeatureSetupStatus {
  environmentId: string | null;
  portals: PortalHosts;
  flows: SectionResult<FlowSlot[]>;
  connectionReferences: SectionResult<ConnectionReferenceSlot[]>;
  environmentVariables: SectionResult<EnvironmentVariableSlot[]>;
}
