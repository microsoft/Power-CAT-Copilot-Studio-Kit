import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Caption1,
  Checkbox,
  Dropdown,
  Link,
  Option,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { ArrowRight12Regular, Mail20Regular, PersonWarning16Regular } from '@fluentui/react-icons';
import { BasicDataGrid } from '../../components/shared/BasicDataGrid';
import type { BasicDataGridColumn } from '../../components/shared/BasicDataGrid';
import ExportButton, { type ExportColumn } from '../../components/shared/ExportButton';
import { useAgentInventorySurfaceStyles } from '../../styles/surfaceStyles';
import type { ImpactRow } from '../contracts/types';
import { formatCredits, formatDateOnly, notifyBlockReason, timingLabel } from '../services/retirementLogic';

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
  selectionBar: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    flexWrap: 'wrap',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    backgroundColor: tokens.colorBrandBackground2,
    borderRadius: tokens.borderRadiusMedium,
  },
});

export type ImpactFilter = 'active' | 'urgent' | 'unknown' | 'exception' | 'closed' | 'resolved' | 'all';

export const IMPACT_FILTERS: { value: ImpactFilter; label: string }[] = [
  { value: 'active', label: 'Active impacts' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'unknown', label: 'Owner unknown' },
  { value: 'exception', label: 'Check exception' },
  { value: 'closed', label: 'Closed (past migration)' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'All impacts' },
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

/** Column widths in px. Cells are capped to these (minus padding) so long text ends in "…" instead of spilling. */
const COL = { agent: 240, owner: 250, model: 250, migration: 150, usage: 150, status: 160 } as const;
const cap = (width: number) => ({ maxWidth: `${width - 16}px` });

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
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const harnesses = useMemo(() => [...new Set(rows.map((row) => row.harness))].sort(), [rows]);
  const environments = useMemo(
    () => [...new Set(rows.map((row) => row.environment))].sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  const filtered = useMemo(() => rows.filter((row) =>
    matchesFilter(row, filter)
    && (harness === ALL || row.harness === harness)
    && (environment === ALL || row.environment === environment)), [rows, filter, harness, environment]);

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
      width: '64px',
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
      searchValue: (row) => `${row.agentName} ${row.environment}`,
      render: (row) => (
        <div className={styles.stack} style={cap(COL.agent)}>
          <Link as="button" className={styles.nameLink} title={row.agentName} onClick={() => onOpen(row)}>{row.agentName}</Link>
          <Caption1 className={mergeClasses(styles.secondary, styles.ellipsis)} title={row.environment}>
            {row.environment}{row.agentState ? ` · ${row.agentState}` : ''}
          </Caption1>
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
          <div className={styles.stack} style={cap(COL.owner)}>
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
          <div className={styles.stack} style={cap(COL.owner)}>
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
        <div className={styles.stack} style={cap(COL.model)}>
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
      label: 'Migration',
      width: `${COL.migration}px`,
      sortable: true,
      sortValue: (row) => row.migrationDate ?? '9999-12-31',
      searchValue: (row) => formatDateOnly(row.migrationDate),
      render: (row) => (
        <div className={styles.stack} style={cap(COL.migration)}>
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
      label: 'Usage',
      width: `${COL.usage}px`,
      sortable: true,
      sortValue: (row) => row.usageCredits ?? -1,
      render: (row) => (
        <div className={styles.stack} style={cap(COL.usage)}>
          <span className={row.usageCredits === undefined ? styles.noUsage : undefined}>{formatCredits(row.usageCredits)}</span>
          <Caption1 className={styles.secondary}>
            {row.lastUsedOn ? `Last used ${formatDateOnly(row.lastUsedOn)}` : 'Not used recently'}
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
        <div className={styles.stack} style={cap(COL.status)}>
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
    { key: 'owner', header: 'Owner', width: 24 },
    { key: 'ownerEmail', header: 'Owner email', width: 30 },
    { key: 'currentModel', header: 'Current model', width: 20 },
    { key: 'replacementModel', header: 'Replacement model', width: 20 },
    { key: 'harness', header: 'Harness', width: 16 },
    { key: 'sourceId', header: 'Source', width: 14 },
    { key: 'migrationDate', header: 'Migration date', width: 14 },
    { key: 'daysLeft', header: 'Days left', width: 10 },
    { key: 'usageCredits', header: 'Usage credits', width: 14 },
    { key: 'lastUsedOn', header: 'Last used', width: 14 },
    { key: 'displayStatus', header: 'Status', width: 14 },
    { key: 'gate', header: 'Gate', width: 18 },
  ];

  return (
    <>
      {selected.size > 0 && (
        <div className={styles.selectionBar} role="status">
          <strong>{selected.size} selected</strong>
          <span>{selectedReady} ready to notify · {selected.size - selectedReady} excluded from sending</span>
          <Button
            size="small"
            appearance="primary"
            icon={<Mail20Regular />}
            disabled={Boolean(notifyDisabledReason)}
            title={notifyDisabledReason}
            onClick={() => onReviewNotifications(selectedRows)}
          >
            Review notifications
          </Button>
          <Button size="small" appearance="subtle" onClick={() => setSelected(new Set())}>Clear selection</Button>
        </div>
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
        minimumGridWidth="1290px"
        actions={(
          <div className={styles.filters}>
            <Dropdown
              className={styles.dropdown}
              aria-label="Impact filter"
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
              className={styles.dropdown}
              aria-label="Environment"
              value={environment === ALL ? 'All environments' : environment}
              selectedOptions={[environment]}
              onOptionSelect={(_, data) => setEnvironment(data.optionValue ?? ALL)}
            >
              <Option value={ALL}>All environments</Option>
              {environments.map((e) => <Option key={e} value={e}>{e}</Option>)}
            </Dropdown>
            <Button
              appearance="subtle"
              disabled={readyRows.length === 0}
              onClick={() => setSelected(new Set(readyRows.map((row) => row.id)))}
            >
              Select ready to notify ({readyRows.length})
            </Button>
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