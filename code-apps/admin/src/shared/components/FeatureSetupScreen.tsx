/**
 * Feature Setup screen: shows the connection references, cloud flows and
 * environment variables a feature depends on in the current environment, and
 * lets the user set connections, turn flows on or off, and edit values.
 * Laid out like the Agent Debugger setup: collapsible sections, one card each,
 * a row per item. Each section loads and fails independently.
 */

import { useState, type ReactNode } from 'react';
import {
  Badge,
  Breadcrumb,
  BreadcrumbButton,
  BreadcrumbDivider,
  BreadcrumbItem,
  Button,
  Card,
  Dropdown,
  Field,
  FluentProvider,
  Input,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Option,
  Spinner,
  Switch,
  Text,
  Textarea,
  Title2,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
  type BreadcrumbButtonProps,
  type Theme,
} from '@fluentui/react-components';
import {
  Add20Regular,
  ArrowClockwise20Regular,
  BracesVariable20Regular,
  ChevronDown20Regular,
  ChevronRight20Regular,
  CloudFlow20Regular,
  Dismiss16Regular,
  Info16Regular,
  Open16Regular,
  PlayCircle20Regular,
  PlugConnected20Regular,
  Warning16Regular,
} from '@fluentui/react-icons';
import { useIsFetching, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ConnectionReferenceSlot,
  EnvironmentVariableRecord,
  EnvironmentVariableSlot,
  FeatureSetupConfig,
  FlowSlot,
  PortalHosts,
  SetupFlow,
} from '../types/featureSetup';
import {
  fetchAvailableConnections,
  fetchConnectionReferences,
  fetchEnvironmentVariables,
  fetchFlows,
  fetchPortalHosts,
  getEnvironmentId,
  saveEnvironmentVariable,
  setConnection,
  setFlowState,
} from '../services/featureSetupService';
import {
  connectionKey,
  connectorApiName,
  isTruthyEnvironmentValue,
  orderForActivation,
  setupErrorMessage,
  validateEnvironmentVariableValue,
} from '../utils/featureSetupDependencies';

const STALE_TIME_MS = 30_000;
/** Shared by every flow on/off switch, so "Turn on all" can wait for pending switches. */
const FLOW_STATE_MUTATION_KEY = ['feature-setup', 'flow-state'] as const;
/** The dropdown option that creates a connection instead of picking one. */
const NEW_CONNECTION = '__new_connection__';
/** Copilot Studio font stack, applied with the screen's theme. */
const COPILOT_STUDIO_FONT_FAMILY =
  "'Segoe UI Variable', 'Segoe UI Variable Text', 'Segoe UI Variable Display', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif";

type SectionId = 'connections' | 'flows' | 'variables';

const DEFAULT_INFO: Record<SectionId, string> = {
  connections: 'Connections that this feature\'s cloud flows use. Each connection reference needs a connection before its flows can run.',
  flows: 'Cloud flows that run this feature. Set the connections they use before you turn them on.',
  variables: 'Values that this feature\'s cloud flows read from the environment.',
};

const useStyles = makeStyles({
  // Page padding and spacing as on the other admin pages: 24px top, 16-80px sides, 12px between blocks.
  main: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    maxWidth: '1280px',
    margin: '0 auto',
    boxSizing: 'content-box',
    padding: `${tokens.spacingVerticalXXL} clamp(16px, 5.56vw, 80px)`,
  },
  embedded: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  crumbs: { marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})` },
  title: { margin: 0 },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  collapsed: { display: 'none' },
  // Wraps a row-level message onto its own line inside a flex row.
  rowBreak: { flexBasis: '100%' },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
    minHeight: '32px',
  },
  sectionTitle: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS },
  sectionHeading: { margin: 0, fontSize: 'inherit', fontWeight: 'inherit' },
  // Native button for the disclosure pattern, styled as plain text like the section headers elsewhere in the Kit.
  sectionToggle: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: 0,
    border: 'none',
    background: 'none',
    color: tokens.colorNeutralForeground1,
    font: 'inherit',
    cursor: 'pointer',
    userSelect: 'none',
    borderRadius: tokens.borderRadiusMedium,
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  chevron: { fontSize: '16px', color: tokens.colorNeutralForeground2 },
  sectionIcon: { fontSize: '20px', color: tokens.colorBrandForeground1 },
  sectionActions: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS },
  infoIcon: {
    display: 'inline-flex',
    alignItems: 'center',
    color: tokens.colorNeutralForeground3,
    borderRadius: tokens.borderRadiusSmall,
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  card: { padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalL}` },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} 0`,
    flexWrap: 'wrap',
  },
  // Flow rows hold only a name and a switch, so they sit closer together.
  flowRow: { padding: `${tokens.spacingVerticalXXS} 0` },
  compactSwitch: {
    '& .fui-Switch__indicator': { marginTop: tokens.spacingVerticalXS, marginBottom: tokens.spacingVerticalXS },
    '& .fui-Switch__label': { paddingTop: tokens.spacingVerticalXS, paddingBottom: tokens.spacingVerticalXS },
  },
  rowInfo: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, flex: '1 1 250px', minWidth: '200px' },
  rowName: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  muted: { color: tokens.colorNeutralForeground3 },
  rowActions: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  // Every value control starts at the same left edge as the 360px inputs, whatever its own width.
  valueColumn: { minWidth: 'min(360px, 100%)' },
  // Cancels the switch indicator's own start margin so the toggle lines up with the input borders above and below.
  alignedSwitch: { marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})` },
  rowMessage: { marginBottom: tokens.spacingVerticalS },
  dropdown: { width: '360px', maxWidth: '100%' },
  editor: { width: '360px', maxWidth: '100%' },
  // "New connection" leads the list, set apart like the Power Apps connection picker. Fluent's check mark slot is
  // hidden since it is an action, never the selection.
  newOption: {
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: 0,
    '& .fui-Option__checkIcon': { display: 'none' },
  },
  newLabel: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalS },
  optionText: { display: 'flex', flexDirection: 'column' },
  spinner: { display: 'flex', justifyContent: 'center', padding: tokens.spacingVerticalXXL },
  empty: { padding: `${tokens.spacingVerticalM} 0` },
});

function newConnectionUrl(makerPortal: string, environmentId: string, connectorId: string): string {
  return `${makerPortal}/environments/${encodeURIComponent(environmentId)}/connections/available?apiName=${encodeURIComponent(connectorApiName(connectorId))}`;
}

function flowDetailsUrl(powerAutomate: string, environmentId: string, resourceId: string): string {
  return `${powerAutomate}/environments/${encodeURIComponent(environmentId)}/flows/${encodeURIComponent(resourceId)}/details`;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * A breadcrumb link without a border. This Fluent version doesn't default BreadcrumbButton to "subtle" (and its type
 * doesn't list appearance), so it's passed here.
 */
function CrumbButton({ onClick, current, children }: { onClick?: () => void; current?: boolean; children: ReactNode }) {
  const props = { onClick, current, children, appearance: 'subtle' } as unknown as BreadcrumbButtonProps;
  return <BreadcrumbButton {...props} />;
}

// ─── Layout pieces ───────────────────────────────────────────────────────────

function InfoTip({ content, label }: { content: ReactNode; label: string }) {
  const styles = useStyles();
  return (
    <Tooltip content={{ children: content }} relationship="description" withArrow>
      <span className={styles.infoIcon} tabIndex={0} role="img" aria-label={label}>
        <Info16Regular />
      </span>
    </Tooltip>
  );
}

interface SetupSectionProps {
  id: SectionId;
  title: string;
  icon: ReactNode;
  info: string;
  /** Shown on the right of the header while the section is open. */
  action?: ReactNode;
  children: ReactNode;
}

function SetupSection({ id, title, icon, info, action, children }: SetupSectionProps) {
  const styles = useStyles();
  const [open, setOpen] = useState(true);
  const panelId = `feature-setup-${id}`;
  return (
    <section className={styles.section} aria-label={title}>
      <div className={styles.sectionHeader}>
        <span className={styles.sectionTitle}>
          <h2 className={styles.sectionHeading}>
            <button
              type="button"
              className={styles.sectionToggle}
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <ChevronDown20Regular className={styles.chevron} /> : <ChevronRight20Regular className={styles.chevron} />}
              <span className={styles.sectionIcon} aria-hidden>{icon}</span>
              <Text size={400} weight="semibold">{title}</Text>
            </button>
          </h2>
          <InfoTip content={info} label={`About ${title}`} />
        </span>
        {open && action ? <div className={styles.sectionActions}>{action}</div> : null}
      </div>
      {/* The flex layout overrides the hidden attribute's display:none, so a collapsed panel sets it explicitly. */}
      <div id={panelId} hidden={!open} className={open ? styles.section : styles.collapsed}>
        {children}
      </div>
    </section>
  );
}

interface SectionCardProps {
  loading: boolean;
  error: string | null;
  isEmpty: boolean;
  emptyText: string;
  loadingLabel: string;
  children: ReactNode;
}

function SectionCard({ loading, error, isEmpty, emptyText, loadingLabel, children }: SectionCardProps) {
  const styles = useStyles();
  if (error) {
    return (
      <MessageBar intent="error">
        <MessageBarBody>{error}</MessageBarBody>
      </MessageBar>
    );
  }
  return (
    <Card className={styles.card}>
      {loading ? (
        <div className={styles.spinner}><Spinner size="medium" label={loadingLabel} /></div>
      ) : isEmpty ? (
        <Text className={mergeClasses(styles.empty, styles.muted)}>{emptyText}</Text>
      ) : children}
    </Card>
  );
}

function RowInfo({ name, subtitle, extra }: { name: ReactNode; subtitle?: string; extra?: ReactNode }) {
  const styles = useStyles();
  return (
    <div className={styles.rowInfo}>
      <div className={styles.rowName}>
        <Text weight="semibold">{name}</Text>
        {extra}
      </div>
      {subtitle ? <Text size={200} className={styles.muted}>{subtitle}</Text> : null}
    </div>
  );
}

function NotInstalled({ name, what }: { name: string; what: string }) {
  const styles = useStyles();
  return (
    <MessageBar intent="warning" className={styles.rowMessage}>
      <MessageBarBody>
        <MessageBarTitle>Not installed</MessageBarTitle>
        The {name} {what} isn&apos;t in this environment. Install or update the Copilot Studio Kit.
      </MessageBarBody>
    </MessageBar>
  );
}

function RowError({ title, message }: { title: string; message: string }) {
  const styles = useStyles();
  return (
    <MessageBar intent="error" className={styles.rowMessage}>
      <MessageBarBody>
        <MessageBarTitle>{title}</MessageBarTitle>
        {message}
      </MessageBarBody>
    </MessageBar>
  );
}

// ─── Connection references ───────────────────────────────────────────────────

interface ConnectionRowProps {
  slot: ConnectionReferenceSlot;
  environmentId: string | null;
  /** Null until the portal hosts for this environment's cloud are known. */
  portals: PortalHosts | null;
  onChanged: () => Promise<void>;
}

function ConnectionRow({ slot, environmentId, portals, onChanged }: ConnectionRowProps) {
  const styles = useStyles();
  const record = slot.record;
  const connectionsQuery = useQuery({
    queryKey: ['feature-setup', 'connections', slot.connectorId],
    queryFn: () => fetchAvailableConnections(slot.connectorId, environmentId ?? ''),
    enabled: !!record && !!environmentId && !!slot.connectorId,
    staleTime: STALE_TIME_MS,
  });
  const mutation = useMutation({
    mutationFn: (connectionName: string) => setConnection(record?.id ?? '', connectionName),
    onSettled: onChanged,
  });

  if (!record) return <NotInstalled name={slot.displayName} what="connection reference" />;

  const connections = connectionsQuery.data ?? [];
  const storedKey = connectionKey(record.connectionId);
  const current = storedKey ? connections.find((connection) => connection.connectionKey === storedKey) : undefined;
  // Mapped to a connection the signed-in user can't see, typically another user's.
  const hiddenMapping = !!record.connectionId && !current && connectionsQuery.isSuccess;
  const loadingConnections = connectionsQuery.isLoading;

  const handleSelect = (value: string | undefined) => {
    if (!value) return;
    if (value === NEW_CONNECTION) {
      // Opens the maker portal; Refresh reloads the list so the new connection shows up.
      if (environmentId && portals) {
        window.open(newConnectionUrl(portals.makerPortal, environmentId, slot.connectorId), '_blank', 'noopener');
      }
      return;
    }
    if (connectionKey(value) !== storedKey) mutation.mutate(value);
  };

  return (
    <>
      <div className={styles.row}>
        <RowInfo name={slot.displayName} subtitle={slot.logicalName} />
        <div className={styles.rowActions}>
          <Dropdown
            className={styles.dropdown}
            aria-label={`Connection for ${slot.displayName}`}
            placeholder={hiddenMapping ? 'Already set up' : loadingConnections ? 'Loading connections...' : 'Select a connection'}
            value={current?.displayName ?? ''}
            selectedOptions={current ? [current.name] : []}
            disabled={!environmentId || loadingConnections || mutation.isPending}
            onOptionSelect={(_event, data) => handleSelect(data.optionValue)}
          >
            <Option value={NEW_CONNECTION} text="New connection" className={styles.newOption}>
              <span className={styles.newLabel}><Add20Regular />New connection</span>
            </Option>
            {connections.length === 0 ? (
              <Option value="" disabled>{loadingConnections ? 'Loading...' : 'No connections available'}</Option>
            ) : connections.map((connection) => {
              const label = connection.createdTime
                ? `${connection.displayName} (${formatDate(connection.createdTime)})`
                : connection.displayName;
              return (
                <Option key={connection.name} value={connection.name} text={label}>
                  <div className={styles.optionText}>
                    <Text size={200}>{label}</Text>
                    <Text size={100} className={styles.muted}>
                      {[connection.status, connection.createdBy].filter(Boolean).join(', ')}
                    </Text>
                  </div>
                </Option>
              );
            })}
          </Dropdown>
          {mutation.isPending ? <Spinner size="tiny" aria-label="Saving the connection" /> : null}
        </div>
      </div>
      {connectionsQuery.isError ? (
        <RowError title="Couldn't load your connections." message={setupErrorMessage('read your connections', connectionsQuery.error)} />
      ) : null}
      {mutation.isError ? (
        <RowError
          title="Couldn't save the connection."
          message={`${setupErrorMessage('save the connection', mutation.error)} Select a connection again to retry.`}
        />
      ) : null}
    </>
  );
}

// ─── Cloud flows ─────────────────────────────────────────────────────────────

/** Display names of the connection references a flow uses that have no connection yet. */
function missingConnectionsFor(flow: SetupFlow, connectionReferences: ConnectionReferenceSlot[] | null): string[] {
  return flow.dependencies.connectionReferences
    .map((name) => connectionReferences?.find((ref) => ref.logicalName.toLowerCase() === name.toLowerCase()))
    .filter((ref): ref is ConnectionReferenceSlot => !!ref && !ref.record?.connectionId)
    .map((ref) => ref.displayName);
}

interface FlowRowProps {
  slot: FlowSlot;
  connectionReferences: ConnectionReferenceSlot[] | null;
  environmentId: string | null;
  portals: PortalHosts | null;
  onChanged: () => Promise<void>;
  /** True while "Turn on all" runs; the switch is locked. */
  locked: boolean;
  /** True while "Turn on all" is turning on this flow. */
  turningOn: boolean;
  /** Error from "Turn on all" for this flow. */
  bulkError?: string;
}

function FlowRow({ slot, connectionReferences, environmentId, portals, onChanged, locked, turningOn, bulkError }: FlowRowProps) {
  const styles = useStyles();
  const flow = slot.flow;
  const mutation = useMutation({
    mutationKey: FLOW_STATE_MUTATION_KEY,
    mutationFn: (on: boolean) => setFlowState(flow?.id ?? '', on),
    // Returning the refresh keeps the mutation pending until the flows are re-read, which "Turn on all" waits for.
    onSettled: onChanged,
  });

  if (!flow) return <NotInstalled name={slot.name} what="flow" />;

  const missingConnections = missingConnectionsFor(flow, connectionReferences);
  const on = flow.state === 'on';
  const busy = mutation.isPending || turningOn;
  const switchLabel = busy ? (on ? 'Turning off...' : 'Turning on...') : on ? 'On' : 'Off';
  const portalLink = environmentId && portals && flow.resourceId ? (
    <Tooltip content="Open in Power Automate to see its run history" relationship="label" withArrow>
      <Link
        className={styles.infoIcon}
        href={flowDetailsUrl(portals.powerAutomate, environmentId, flow.resourceId)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${flow.name} in Power Automate`}
      >
        <Open16Regular />
      </Link>
    </Tooltip>
  ) : null;

  return (
    <>
      <div className={mergeClasses(styles.row, styles.flowRow)}>
        <RowInfo name={flow.name} extra={portalLink} />
        <div className={styles.rowActions}>
          {flow.state === 'suspended' && !busy ? (
            <Badge appearance="tint" color="warning" icon={<Warning16Regular />}>Suspended</Badge>
          ) : null}
          <Switch
            className={styles.compactSwitch}
            checked={on}
            disabled={busy || locked || (!on && missingConnections.length > 0)}
            aria-label={`${flow.name} on`}
            label={switchLabel}
            onChange={(_event, data) => mutation.mutate(data.checked)}
          />
        </div>
      </div>
      {!on && missingConnections.length > 0 ? (
        <MessageBar intent="warning" className={styles.rowMessage}>
          <MessageBarBody>
            Select a connection for {missingConnections.join(', ')} above before turning on the flow.
          </MessageBarBody>
        </MessageBar>
      ) : null}
      {mutation.isError ? (
        <RowError
          title="Couldn't change the flow."
          message={setupErrorMessage(`turn this flow ${mutation.variables === true ? 'on' : 'off'}`, mutation.error)}
        />
      ) : null}
      {bulkError ? <RowError title="Couldn't turn on the flow." message={bulkError} /> : null}
    </>
  );
}

interface TurnOnAllResult {
  turnedOn: number;
  failed: number;
  skipped: number;
}

/** Turns on every installed flow that is off and has its connections set, child flows first. */
function useTurnOnAll(flows: FlowSlot[] | null, connectionReferences: ConnectionReferenceSlot[] | null, onChanged: () => Promise<void>) {
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<TurnOnAllResult | null>(null);
  const [running, setRunning] = useState(false);

  const offFlows = (flows ?? []).flatMap((slot) => (slot.flow && slot.flow.state !== 'on' ? [slot.flow] : []));
  const ready = offFlows.filter((flow) => missingConnectionsFor(flow, connectionReferences).length === 0);

  const run = async () => {
    setRunning(true);
    setErrors({});
    setResult(null);
    const outcome: TurnOnAllResult = { turnedOn: 0, failed: 0, skipped: offFlows.length - ready.length };
    const failures: Record<string, string> = {};
    for (const flow of orderForActivation(ready)) {
      setCurrentId(flow.id);
      try {
        await setFlowState(flow.id, true);
        outcome.turnedOn += 1;
      } catch (error) {
        outcome.failed += 1;
        failures[flow.id] = setupErrorMessage('turn this flow on', error);
      }
    }
    setCurrentId(null);
    setErrors(failures);
    setResult(outcome);
    setRunning(false);
    await onChanged();
  };

  return { run, running, currentId, errors, result, offCount: offFlows.length, readyCount: ready.length, dismiss: () => setResult(null) };
}

function turnOnAllSummary(result: TurnOnAllResult): { intent: 'success' | 'warning' | 'error'; text: string } {
  const plural = (count: number) => (count === 1 ? 'flow' : 'flows');
  const parts = [`${result.turnedOn} ${plural(result.turnedOn)} turned on.`];
  if (result.failed > 0) parts.push(`${result.failed} ${plural(result.failed)} didn't turn on; see the error under each one.`);
  if (result.skipped > 0) parts.push(`${result.skipped} ${plural(result.skipped)} skipped because a connection isn't set.`);
  const intent = result.failed > 0 ? 'error' : result.skipped > 0 ? 'warning' : 'success';
  return { intent, text: parts.join(' ') };
}

// ─── Environment variables ───────────────────────────────────────────────────

interface ValueEditorProps {
  slot: EnvironmentVariableSlot;
  record: EnvironmentVariableRecord;
  onChanged: () => Promise<void>;
}

function EnvironmentValueEditor({ slot, record, onChanged }: ValueEditorProps) {
  const styles = useStyles();
  const [draft, setDraft] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (value: string) => saveEnvironmentVariable(record, value),
    onSuccess: async () => {
      setDraft(null);
      await onChanged();
    },
  });
  const current = record.value ?? record.defaultValue ?? '';
  const statusIcon = mutation.isPending ? <Spinner size="tiny" aria-label="Saving the value" /> : null;
  // Shown inline on its own line within the row, so keyboard and screen reader users get the details.
  const saveError = mutation.isError ? (
    <div className={styles.rowBreak}>
      <RowError title="Couldn't save the value." message={setupErrorMessage('save this value', mutation.error)} />
    </div>
  ) : null;

  if (record.type === 'secret' || record.type === 'datasource') {
    return <Text className={mergeClasses(styles.muted, styles.valueColumn)}>Set this value in Power Apps.</Text>;
  }

  if (slot.options && slot.options.length > 0) {
    const selected = slot.options.find((option) => option.toLowerCase() === current.toLowerCase());
    return (
      <>
        <div className={mergeClasses(styles.rowActions, styles.valueColumn)}>
          <Dropdown
            className={styles.dropdown}
            aria-label={slot.displayName}
            value={selected ?? current}
            selectedOptions={selected ? [selected] : []}
            disabled={mutation.isPending}
            onOptionSelect={(_event, data) => {
              if (data.optionValue && data.optionValue !== selected) mutation.mutate(data.optionValue);
            }}
          >
            {slot.options.map((option) => (
              <Option key={option} value={option}>{option}</Option>
            ))}
          </Dropdown>
          {statusIcon}
        </div>
        {saveError}
      </>
    );
  }

  if (record.type === 'boolean') {
    const checked = isTruthyEnvironmentValue(current);
    return (
      <>
        <div className={mergeClasses(styles.rowActions, styles.valueColumn)}>
          <Switch
            className={styles.alignedSwitch}
            checked={checked}
            label={mutation.isPending ? 'Saving...' : checked ? 'Yes' : 'No'}
            aria-label={slot.displayName}
            disabled={mutation.isPending}
            onChange={(_event, data) => mutation.mutate(data.checked ? 'yes' : 'no')}
          />
          {statusIcon}
        </div>
        {saveError}
      </>
    );
  }

  const value = draft ?? current;
  const dirty = draft !== null && draft !== current;
  const validation = dirty ? validateEnvironmentVariableValue(record.type, value) : null;
  return (
    <>
      <div className={mergeClasses(styles.rowActions, styles.valueColumn)}>
        <Field
          className={styles.editor}
          validationMessage={validation ?? undefined}
          validationState={validation ? 'error' : 'none'}
        >
          {record.type === 'json' ? (
            <Textarea
              aria-label={slot.displayName}
              value={value}
              resize="vertical"
              disabled={mutation.isPending}
              onChange={(_event, data) => setDraft(data.value)}
            />
          ) : (
            <Input
              aria-label={slot.displayName}
              type={record.type === 'number' ? 'number' : 'text'}
              value={value}
              disabled={mutation.isPending}
              onChange={(_event, data) => setDraft(data.value)}
            />
          )}
        </Field>
        {dirty ? (
          <>
            <Button appearance="primary" disabled={!!validation || mutation.isPending} onClick={() => mutation.mutate(value)}>
              Save
            </Button>
            <Button disabled={mutation.isPending} onClick={() => setDraft(null)}>Cancel</Button>
          </>
        ) : null}
        {statusIcon}
      </div>
      {saveError}
    </>
  );
}

function EnvironmentVariableRow({ slot, onChanged }: { slot: EnvironmentVariableSlot; onChanged: () => Promise<void> }) {
  const styles = useStyles();
  const record = slot.record;
  if (!record) return <NotInstalled name={slot.displayName} what="environment variable" />;
  const usesDefault = record.valueId === null && record.defaultValue !== null;
  return (
    <div className={styles.row}>
      <RowInfo
        name={slot.displayName}
        subtitle={[slot.schemaName, usesDefault ? 'Using the default value' : ''].filter(Boolean).join(' · ')}
      />
      <EnvironmentValueEditor slot={slot} record={record} onChanged={onChanged} />
    </div>
  );
}

// ─── Screen ──────────────────────────────────────────────────────────────────

export interface FeatureSetupScreenProps {
  config: FeatureSetupConfig;
  /** Returns to the feature's main screen. Not used when the setup is embedded. */
  onBack?: () => void;
  /** Shows only the setup sections, without the page frame, breadcrumb and title, for use inside another page such as a tab. */
  embedded?: boolean;
  /** Copilot Studio theme for the screen; the rest of the app keeps its own theme. */
  theme?: Theme;
}

/** Setup screen for a feature's connection references, cloud flows and environment variables. */
export default function FeatureSetupScreen({ theme, ...props }: FeatureSetupScreenProps) {
  if (!theme) return <SetupContent {...props} />;
  return (
    <FluentProvider theme={{ ...theme, fontFamilyBase: COPILOT_STUDIO_FONT_FAMILY }} style={{ background: 'transparent' }}>
      <SetupContent {...props} />
    </FluentProvider>
  );
}

function SetupContent({ config, onBack, embedded = false }: Omit<FeatureSetupScreenProps, 'theme'>) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const environmentQuery = useQuery({ queryKey: ['feature-setup', 'environment'], queryFn: getEnvironmentId, staleTime: STALE_TIME_MS });
  const portalsQuery = useQuery({ queryKey: ['feature-setup', 'portals'], queryFn: fetchPortalHosts, staleTime: STALE_TIME_MS });
  const flowsQuery = useQuery({
    queryKey: ['feature-setup', config.id, 'flows'],
    queryFn: () => fetchFlows(config),
    staleTime: STALE_TIME_MS,
  });
  // Connection references and environment variables also list what the feature's flows use, so they wait for
  // flow discovery; if it fails they fall back to the names the feature declares. The key includes the flows'
  // dependencies so a change in them re-reads these sections.
  const flowSlots = flowsQuery.data ?? null;
  const flowsSettled = !flowsQuery.isPending;
  const dependencySignature = (flowSlots ?? [])
    .map((slot) => [...(slot.flow?.dependencies.connectionReferences ?? []), ...(slot.flow?.dependencies.environmentVariables ?? [])].join(','))
    .join('|');
  const connectionsQuery = useQuery({
    queryKey: ['feature-setup', config.id, 'connection-references', dependencySignature],
    queryFn: () => fetchConnectionReferences(config, flowSlots),
    enabled: flowsSettled,
    staleTime: STALE_TIME_MS,
  });
  const variablesQuery = useQuery({
    queryKey: ['feature-setup', config.id, 'environment-variables', dependencySignature],
    queryFn: () => fetchEnvironmentVariables(config, flowSlots),
    enabled: flowsSettled,
    staleTime: STALE_TIME_MS,
  });

  // Re-reads every section and the connection lists, regardless of how recently they loaded.
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['feature-setup'] });
  const onChanged = () => queryClient.invalidateQueries({ queryKey: ['feature-setup', config.id] });
  const refreshing = useIsFetching({ queryKey: ['feature-setup'] }) > 0;
  const pendingFlowChanges = useIsMutating({ mutationKey: FLOW_STATE_MUTATION_KEY }) > 0;

  const environmentId = environmentQuery.data ?? null;
  const portals = portalsQuery.data ?? null;
  const info: Record<SectionId, string> = {
    connections: config.info?.connectionReferences ?? DEFAULT_INFO.connections,
    flows: config.info?.flows ?? DEFAULT_INFO.flows,
    variables: config.info?.environmentVariables ?? DEFAULT_INFO.variables,
  };

  const connections = {
    loading: connectionsQuery.isPending,
    data: connectionsQuery.data ?? null,
    error: connectionsQuery.isError ? setupErrorMessage('read connection references', connectionsQuery.error) : null,
  };
  const flows = {
    loading: flowsQuery.isPending,
    data: flowSlots,
    error: flowsQuery.isError ? setupErrorMessage('read cloud flows', flowsQuery.error) : null,
  };
  const variables = {
    loading: variablesQuery.isPending,
    data: variablesQuery.data ?? null,
    error: variablesQuery.isError ? setupErrorMessage('read environment variables', variablesQuery.error) : null,
  };
  const hasKnownVariables = (config.environmentVariables?.length ?? 0) > 0;
  const showVariables = variables.loading ? hasKnownVariables : !!variables.error || (variables.data?.length ?? 0) > 0;
  const allFailed = !!flows.error && !!connections.error && (!showVariables || !!variables.error);
  const uiState = flows.loading && connections.loading ? 'loading' : allFailed ? 'error' : 'ready';

  const turnOnAll = useTurnOnAll(flows.data, connections.data, onChanged);
  const summary = turnOnAll.result ? turnOnAllSummary(turnOnAll.result) : null;
  const turnOnAllDisabledReason = !flows.data
    ? null
    : pendingFlowChanges
      ? 'Wait for the flow changes in progress to finish.'
      : turnOnAll.offCount === 0
        ? 'All flows are already on.'
        : turnOnAll.readyCount === 0
          ? 'Select the missing connections before turning on these flows.'
          : null;
  // disabledFocusable keeps the button reachable by keyboard and hover, so the tooltip can say why it's unavailable.
  const turnOnAllButton = (
    <Button
      appearance="subtle"
      icon={<PlayCircle20Regular />}
      disabledFocusable={!flows.data || turnOnAll.running || refreshing || turnOnAllDisabledReason !== null}
      onClick={() => void turnOnAll.run()}
    >
      {turnOnAll.running ? 'Turning on...' : 'Turn on all'}
    </Button>
  );

  const Root = embedded ? 'div' : 'main';

  return (
    <Root className={embedded ? styles.embedded : styles.main} data-screen-id={`${config.id}-setup`} data-ui-state={uiState}>
      {!embedded && (
        <>
          <Breadcrumb aria-label="Breadcrumb" className={styles.crumbs}>
            <BreadcrumbItem><CrumbButton onClick={onBack}>{config.featureName}</CrumbButton></BreadcrumbItem>
            <BreadcrumbDivider />
            <BreadcrumbItem><CrumbButton current>Setup</CrumbButton></BreadcrumbItem>
          </Breadcrumb>
          <Title2 as="h1" className={styles.title}>Setup</Title2>
        </>
      )}

      {environmentQuery.isSuccess && !environmentId ? (
        <MessageBar intent="warning">
          <MessageBarBody>
            The environment couldn&apos;t be identified, so connections can&apos;t be listed and portal links are unavailable.
          </MessageBarBody>
        </MessageBar>
      ) : null}

      <SetupSection
        id="connections"
        title="Connection References"
        icon={<PlugConnected20Regular />}
        info={info.connections}
        action={(
          <Button appearance="subtle" icon={<ArrowClockwise20Regular />} onClick={refresh} disabled={refreshing || turnOnAll.running}>
            Refresh
          </Button>
        )}
      >
        <SectionCard
          loading={connections.loading}
          error={connections.error}
          isEmpty={(connections.data?.length ?? 0) === 0}
          emptyText="This feature doesn't use any connection references."
          loadingLabel="Loading connection references..."
        >
          {connections.data?.map((slot) => (
            <ConnectionRow key={slot.logicalName} slot={slot} environmentId={environmentId} portals={portals} onChanged={onChanged} />
          ))}
        </SectionCard>
      </SetupSection>

      <SetupSection
        id="flows"
        title="Cloud Flows"
        icon={<CloudFlow20Regular />}
        info={info.flows}
        action={turnOnAllDisabledReason ? (
          <Tooltip content={turnOnAllDisabledReason} relationship="description" withArrow>
            {turnOnAllButton}
          </Tooltip>
        ) : turnOnAllButton}
      >
        {summary ? (
          <MessageBar intent={summary.intent}>
            <MessageBarBody>{summary.text}</MessageBarBody>
            <MessageBarActions
              containerAction={(
                <Button appearance="transparent" size="small" icon={<Dismiss16Regular />} aria-label="Dismiss" onClick={turnOnAll.dismiss} />
              )}
            />
          </MessageBar>
        ) : null}
        <SectionCard
          loading={flows.loading}
          error={flows.error}
          isEmpty={(flows.data?.length ?? 0) === 0}
          emptyText="No cloud flows for this feature were found in this environment."
          loadingLabel="Loading cloud flows..."
        >
          {flows.data?.map((slot) => (
            <FlowRow
              key={slot.flow?.id ?? slot.name}
              slot={slot}
              connectionReferences={connections.data}
              environmentId={environmentId}
              portals={portals}
              onChanged={onChanged}
              locked={turnOnAll.running}
              turningOn={!!slot.flow && turnOnAll.currentId === slot.flow.id}
              bulkError={slot.flow ? turnOnAll.errors[slot.flow.id] : undefined}
            />
          ))}
        </SectionCard>
      </SetupSection>

      {showVariables ? (
        <SetupSection id="variables" title="Environment Variables" icon={<BracesVariable20Regular />} info={info.variables}>
          <SectionCard
            loading={variables.loading}
            error={variables.error}
            isEmpty={(variables.data?.length ?? 0) === 0}
            emptyText="This feature doesn't use any environment variables."
            loadingLabel="Loading environment variables..."
          >
            {variables.data?.map((slot) => (
              <EnvironmentVariableRow key={slot.key} slot={slot} onChanged={onChanged} />
            ))}
          </SectionCard>
        </SetupSection>
      ) : null}
    </Root>
  );
}
