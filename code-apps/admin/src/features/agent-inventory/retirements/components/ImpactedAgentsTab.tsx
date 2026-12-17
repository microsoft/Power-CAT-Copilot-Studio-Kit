import { useMemo, useState } from 'react';
import {
  Badge,
  Body1Strong,
  Button,
  Caption1,
  Checkbox,
  Dropdown,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Option,
  Tooltip,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import { ArrowRight12Regular, CheckboxChecked20Regular, Mail20Regular, PersonWarning16Regular } from '@fluentui/react-icons';
import { BasicDataGrid } from '../../components/shared/BasicDataGrid';
import { AgentStatusChip } from '../../components/AgentStatusChip';
import type { BasicDataGridColumn } from '../../components/shared/BasicDataGrid';
import ExportButton, { type ExportColumn } from '../../components/shared/ExportButton';
import { useAgentInventorySurfaceStyles } from '../../styles/surfaceStyles';
import type { ImpactRow } from '../contracts/types';
import { environmentLabel, formatCredits, formatDateOnly, notifyBlockReason, timingLabel } from '../services/retirementLogic';

const useStyles = makeStyles({
  stack: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    minWidth: 0,
    width: '100%',
    alignItems: 'flex-start',
  },
  nameLink: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'start' },
  /** One line, cut with "…" so long emails or names never spill into the next column. */
  ellipsis: {
    display: 'block',
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  secondary: { color: tokens.colorNeutralForeground3 },
  agentMetadata: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    minWidth: 0,
  },
  environmentName: { flex: '1 1 0', minWidth: 0 },
  /** Centres the checkbox on the row and removes Fluent's indicator margin so it lines up with the agent name. */
  selectCell: { display: 'flex', alignItems: 'center' },
  selectCheckbox: { padding: 0 },
  selectIndicator: { margin: 0 },
  ownerUnknown: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorPaletteMarigoldForeground2,
    fontWeight: tokens.fontWeightSemibold,
  },
  noUsage: { color: tokens.colorNeutralForeground3, fontStyle: 'italic' },
  transition: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    flexWrap: 'wrap',
  },
  filters: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
  },
  dropdown: { minWidth: '150px' },
  environmentTypeDropdown: { minWidth: '190px' },
  environmentDropdown: { width: '220px', minWidth: '200px', maxWidth: '100%' },
  guidance: {
    width: '100%',
    boxSizing: 'border-box',
    minHeight: '36px',
    alignItems: 'center',
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground2,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    borderRadius: tokens.borderRadiusMedium,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
  },
  guidanceBody: {
    display: 'block',
  },
  grid: {
    '& .fui-DataGridHeaderCell': { minHeight: '40px', whiteSpace: 'normal' },
  },
  selectionBar: {
    width: '100%',
    boxSizing: 'border-box',
    minHeight: '56px',
    alignItems: 'center',
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    borderLeftColor: tokens.colorBrandStroke1,
    borderLeftWidth: '3px',
    borderRadius: tokens.borderRadiusMedium,
  },
  selectionIcon: { color: tokens.colorBrandForeground1 },
  selectionSummary: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  selectionTitle: { marginRight: 0 },
  selectionActions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
    '@media (max-width: 640px)': {
      gridColumn: '1 / -1',
      justifyContent: 'flex-start',
    },
  },
});

export type ImpactFilter = 'active' | 'urgent' | 'unknown' | 'exception' | 'closed' | 'resolved' | 'all';

export const IMPACT_FILTERS: { value: ImpactFilter; label: string }[] = [
  { value: 'all', label: 'All impacts' },
  { value: 'active', label: 'Active impacts' },
  { value: 'exception', label: 'Check exception' },
  { value: 'closed', label: 'Closed (past retirement date)' },
  { value: 'unknown', label: 'Owner unknown' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'urgent', label: 'Urgent' },
];

function matchesFilter(row: ImpactRow, filter: ImpactFilter): boolean {
  const active = row.impactStatus !== 'Resolved' && !row.closed;
  switch (filter) {
    case 'active': return active;
    case 'urgent': return active && row.timing === 'urgent';
    case 'unknown': return active && row.ownerUnknown;
    case 'exception': return active && row.exception;
    case 'closed': return row.impactStatus !== 'Resolved' && row.closed;
    case 'resolved': return row.impactStatus === 'Resolved';
    default: return true;
  }
}

const ALL = '__all__';

/** Relative column widths; the grid scales them to the available space. */
const COL = { agent: 230, owner: 200, model: 210, migration: 110, usage: 115, status: 145 } as const;

function statusColor(row: ImpactRow) {
  if (row.displayStatus === 'Notified') return 'success' as const;
  if (row.displayStatus === 'Queued') return 'informative' as const;
  if (row.displayStatus === 'Closed' || row.displayStatus === 'Resolved') return 'subtle' as const;
  return 'brand' as const;
}

interface ImpactedAgentsTabProps {
  rows: ImpactRow[];
  filter: ImpactFilter;
  onFilterChange: (filter: ImpactFilter) => void;
  onOpen: (row: ImpactRow) => void;
  onReviewNotifications: (rows: ImpactRow[]) => void;
  /** Set while previewing another date: sending is turned off and this is shown as the reason. */
  notifyDisabledReason?: string;
}

export function ImpactedAgentsTab({ rows, filter, onFilterChange, onOpen, onReviewNotifications, notifyDisabledReason }: ImpactedAgentsTabProps) {
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const [harness, setHarness] = useState<string>(ALL);
  const [environment, setEnvironment] = useState<string>(ALL);
  const [environmentType, setEnvironmentType] = useState<string>(ALL);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const harnesses = useMemo(() => [...new Set(rows.map((row) => row.harness))].sort(), [rows]);
  const environmentTypes = useMemo(
    () => [...new Set(rows.map((row) => row.environmentType).filter((type): type is string => Boolean(type)))]
      .sort((a, b) => a.localeCompare(b)),
    [rows],
  );
  const environments = useMemo(() => {
    const labels = new Map<string, string>();
    for (const row of rows) {
      if (environmentType !== ALL && row.environmentType !== environmentType) continue;
      if (!labels.has(row.environment) || row.environmentType) labels.set(row.environment, environmentLabel(row));
    }
    return [...labels].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, environmentType]);

  const filtered = useMemo(() => rows.filter((row) =>
    matchesFilter(row, filter)
    && (harness === ALL || row.harness === harness)
    && (environmentType === ALL || row.environmentType === environmentType)
    && (environment === ALL || row.environment === environment)), [rows, filter, harness, environmentType, environment]);

  const selectedRows = useMemo(() => rows.filter((row) => selected.has(row.id)), [rows, selected]);
  const selectedReady = selectedRows.filter((row) => row.eligible).length;
  const readyRows = filtered.filter((row) => row.eligible);
  const needsReview = filtered.filter((row) => !row.closed && (row.ownerUnknown || row.exception)).length;

  const toggle = (id: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  };

  const columns = useMemo<BasicDataGridColumn<ImpactRow>[]>(() => [
    {
      key: 'select',
      truncate: false, // multi-line cell: the grid otherwise clips to one 20px line
      label: 'Select',
      width: '40px',
      renderHeader: (matchingRows) => {
        const selectable = matchingRows.filter((row) => row.eligible);
        const selectedCount = selectable.filter((row) => selected.has(row.id)).length;
        return (
          <Checkbox
            className={styles.selectCheckbox}
            indicator={{ className: styles.selectIndicator }}
            checked={selectedCount === 0 ? false : selectedCount === selectable.length ? true : 'mixed'}
            disabled={selectable.length === 0}
            aria-label="Select all eligible agents matching filters and search"
            title="Select all eligible agents matching filters and search, across all pages"
            onChange={(_e, data) => setSelected((current) => {
              const next = new Set(current);
              for (const row of selectable) {
                if (data.checked) next.add(row.id); else next.delete(row.id);
              }
              return next;
            })}
          />
        );
      },
      render: (row) => {
        const blocked = notifyBlockReason(row);
        const box = (
          <Checkbox
            className={styles.selectCheckbox}
            indicator={{ className: styles.selectIndicator }}
            checked={selected.has(row.id)}
            disabled={Boolean(blocked)}
            onChange={(_e, data) => toggle(row.id, Boolean(data.checked))}
            aria-label={blocked ? `${row.agentName}: ${blocked}` : `Select ${row.agentName}`}
          />
        );
        return (
          <div className={styles.selectCell}>
            {blocked
              ? <Tooltip content={blocked} relationship="description"><span>{box}</span></Tooltip>
              : box}
          </div>
        );
      },
    },
    {
      key: 'agentName',
      truncate: false,
      label: 'Agent / environment',
      width: `${COL.agent}px`,
      sortable: true,
      searchValue: (row) => `${row.agentName} ${environmentLabel(row)}`,
      render: (row) => (
        <div className={styles.stack}>
          <Link as="button" className={styles.nameLink} title={row.agentName} onClick={() => onOpen(row)}>{row.agentName}</Link>
          <div className={styles.agentMetadata}>
            <Caption1 className={mergeClasses(styles.secondary, styles.ellipsis, styles.environmentName)} title={environmentLabel(row)}>
              {environmentLabel(row)}
            </Caption1>
            {row.agentState && <AgentStatusChip status={row.agentState} />}
          </div>
        </div>
      ),
    },
    {
      key: 'owner',
      truncate: false,
      label: 'Owner',
      width: `${COL.owner}px`,
      sortable: true,
      searchValue: (row) => `${row.owner ?? ''} ${row.ownerEmail ?? ''}`,
      sortValue: (row) => (row.ownerUnknown ? '' : row.owner ?? row.ownerEmail ?? ''),
      render: (row) => (row.ownerUnknown
        ? (
          <div className={styles.stack}>
            <span className={styles.ownerUnknown}>
              <PersonWarning16Regular aria-hidden="true" />
              Owner unknown
            </span>
            <Caption1 className={mergeClasses(styles.secondary, styles.ellipsis)}>
              {row.owner ? `${row.owner} · no email` : 'No owner in the inventory'}
            </Caption1>
          </div>
        )
        : (
          <div className={styles.stack}>
            <span className={styles.ellipsis} title={row.owner ?? row.ownerEmail}>{row.owner ?? row.ownerEmail}</span>
            {row.ownerEmail && row.owner && (
              <Caption1 className={mergeClasses(styles.secondary, styles.ellipsis)} title={row.ownerEmail}>{row.ownerEmail}</Caption1>
            )}
          </div>
        )),
    },
    {
      key: 'currentModel',
      truncate: false,
      label: 'Model transition / harness',
      width: `${COL.model}px`,
      sortable: true,
      searchValue: (row) => `${row.currentModel} ${row.replacementModel} ${row.harness} ${row.sourceId ?? ''}`,
      render: (row) => (
        <div className={styles.stack}>
          <span className={styles.transition}>
            {row.currentModel}
            <ArrowRight12Regular aria-label="to" />
            <strong>{row.replacementModel}</strong>
          </span>
          <Caption1 className={mergeClasses(styles.secondary, styles.ellipsis)}>
            {row.harness}{row.sourceId ? ` · ${row.sourceId}` : ''}
          </Caption1>
        </div>
      ),
    },
    {
      key: 'migrationDate',
      truncate: false,
      label: 'Retirement date',
      width: `${COL.migration}px`,
      sortable: true,
      sortValue: (row) => row.migrationDate ?? '9999-12-31',
      searchValue: (row) => formatDateOnly(row.migrationDate),
      render: (row) => (
        <div className={styles.stack}>
          <span>{formatDateOnly(row.migrationDate)}</span>
          {row.timing === 'urgent' && (
            <Badge appearance="tint" size="small" color="danger">{timingLabel(row.timing, row.daysLeft)}</Badge>
          )}
          {row.timing === 'past' && (
            <Badge appearance="tint" size="small" color="subtle">{timingLabel(row.timing, row.daysLeft)}</Badge>
          )}
        </div>
      ),
    },
    {
      key: 'usageCredits',
      truncate: false,
      label: 'Credits used',
      renderHeader: () => (
        <Tooltip content="Total billed and non-billed Copilot credits used." relationship="description">
          <Body1Strong>Credits used</Body1Strong>
        </Tooltip>
      ),
      width: `${COL.usage}px`,
      sortable: true,
      sortValue: (row) => row.usageCredits ?? -1,
      render: (row) => (
        <div className={styles.stack}>
          <span className={row.usageCredits === undefined ? styles.noUsage : undefined}>{formatCredits(row.usageCredits)}</span>
          <Caption1 className={styles.secondary}>
            {row.lastUsedOn ? `Last used: ${formatDateOnly(row.lastUsedOn)}` : 'Last used unavailable'}
          </Caption1>
        </div>
      ),
    },
    {
      key: 'displayStatus',
      truncate: false,
      label: 'Notification status',
      width: `${COL.status}px`,
      sortable: true,
      render: (row) => (
        <div className={styles.stack}>
          <Badge appearance="tint" size="medium" color={statusColor(row)}>{row.displayStatus}</Badge>
          <Caption1 className={styles.secondary}>
            {row.eligible ? 'Ready to notify' : row.gate || (row.displayStatus === 'Notified' ? 'Notice sent' : row.displayStatus === 'Queued' ? 'Email queued' : '')}
          </Caption1>
        </div>
      ),
    },
  ], [styles, selected, onOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportColumns: ExportColumn[] = [
    { key: 'agentName', header: 'Agent', width: 32 },
    { key: 'environment', header: 'Environment', width: 28 },
    { key: 'environmentType', header: 'Environment type', width: 16 },
    { key: 'owner', header: 'Owner', width: 24 },
    { key: 'ownerEmail', header: 'Owner email', width: 30 },
    { key: 'currentModel', header: 'Current model', width: 20 },
    { key: 'replacementModel', header: 'Replacement model', width: 20 },
    { key: 'harness', header: 'Harness', width: 16 },
    { key: 'sourceId', header: 'Source', width: 14 },
    { key: 'migrationDate', header: 'Retirement date', width: 14 },
    { key: 'daysLeft', header: 'Days left', width: 10 },
    { key: 'usageCredits', header: 'Credits used', width: 14 },
    { key: 'lastUsedOn', header: 'Last used', width: 14 },
    { key: 'displayStatus', header: 'Status', width: 14 },
    { key: 'gate', header: 'Gate', width: 18 },
  ];

  return (
    <>
      {selectedRows.length === 0 && (
        <MessageBar className={styles.guidance} intent="info" role="note">
          <MessageBarBody className={styles.guidanceBody}>
            <MessageBarTitle>Notify agent owners:</MessageBarTitle>
            <span>
              Select agents, or use the header checkbox for all eligible search and filter matches across pages.
            </span>
          </MessageBarBody>
        </MessageBar>
      )}
      {selectedRows.length > 0 && (
        <MessageBar
          className={styles.selectionBar}
          intent="info"
          role="status"
          icon={<CheckboxChecked20Regular className={styles.selectionIcon} />}
        >
          <MessageBarBody className={styles.selectionSummary}>
            <MessageBarTitle className={styles.selectionTitle}>{selectedRows.length} agent impacts selected</MessageBarTitle>
            <Caption1 className={styles.secondary}>
              {selectedReady} eligible to notify
            </Caption1>
            {selectedRows.length > selectedReady && (
              <Badge appearance="tint" color="warning" size="small">
                {selectedRows.length - selectedReady} excluded from sending
              </Badge>
            )}
          </MessageBarBody>
          <MessageBarActions className={styles.selectionActions}>
            <Button
              appearance="primary"
              icon={<Mail20Regular />}
              disabled={Boolean(notifyDisabledReason)}
              title={notifyDisabledReason}
              onClick={() => onReviewNotifications(selectedRows)}
            >
              Review notifications
            </Button>
            <Button appearance="subtle" onClick={() => setSelected(new Set())}>Clear selection</Button>
          </MessageBarActions>
        </MessageBar>
      )}
      <BasicDataGrid
        title={`Impacted agents (${filtered.length.toLocaleString()})`}
        subtitle={`${readyRows.length.toLocaleString()} ready to notify · ${needsReview.toLocaleString()} need owner or exception review`}
        columns={columns}
        records={filtered}
        getRecordId={(row) => row.id}
        pageSize={25}
        searchPlaceholder="Search agent, owner, model or environment"
        emptyMessage="No impacted agents for this filter. Confirm retirements in the catalog, then run a scan."
        searchEmptyMessage="No impacted agents match your search."
        headerLayout="search-actions"
        cardClassName={surface.card}
        gridWrapperClassName={styles.grid}
        minimumGridWidth="920px"
        actions={(
          <div className={styles.filters}>
            <Dropdown
              className={styles.dropdown}
              aria-label="Impact status"
              value={IMPACT_FILTERS.find((f) => f.value === filter)?.label}
              selectedOptions={[filter]}
              onOptionSelect={(_, data) => onFilterChange((data.optionValue as ImpactFilter) ?? 'active')}
            >
              {IMPACT_FILTERS.map((f) => <Option key={f.value} value={f.value}>{f.label}</Option>)}
            </Dropdown>
            <Dropdown
              className={styles.dropdown}
              aria-label="Harness"
              value={harness === ALL ? 'All harnesses' : harness}
              selectedOptions={[harness]}
              onOptionSelect={(_, data) => setHarness(data.optionValue ?? ALL)}
            >
              <Option value={ALL}>All harnesses</Option>
              {harnesses.map((h) => <Option key={h} value={h}>{h}</Option>)}
            </Dropdown>
            <Dropdown
              className={mergeClasses(styles.dropdown, styles.environmentTypeDropdown)}
              aria-label="Environment type"
              value={environmentType === ALL ? 'All environment types' : environmentType}
              selectedOptions={[environmentType]}
              onOptionSelect={(_, data) => {
                setEnvironmentType(data.optionValue ?? ALL);
                setEnvironment(ALL);
              }}
            >
              <Option value={ALL}>All environment types</Option>
              {environmentTypes.map((t) => <Option key={t} value={t}>{t}</Option>)}
            </Dropdown>
            <Dropdown
              className={mergeClasses(styles.dropdown, styles.environmentDropdown)}
              aria-label="Environment"
              value={environment === ALL ? 'All environments' : environments.find((e) => e.value === environment)?.label ?? environment}
              selectedOptions={[environment]}
              onOptionSelect={(_, data) => setEnvironment(data.optionValue ?? ALL)}
            >
              <Option value={ALL}>All environments</Option>
              {environments.map((e) => <Option key={e.value} value={e.value}>{e.label}</Option>)}
            </Dropdown>
            <ExportButton
              data={filtered as unknown as Record<string, unknown>[]}
              columns={exportColumns}
              filename="model-retirement-impacted-agents"
              disabled={filtered.length === 0}
              label="Export"
            />
          </div>
        )}
      />
    </>
  );
}