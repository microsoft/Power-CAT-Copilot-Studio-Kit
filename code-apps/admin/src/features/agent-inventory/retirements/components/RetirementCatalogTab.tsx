import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Link,
  MessageBar,
  MessageBarBody,
  Option,
  Textarea,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { Checkmark16Regular, Dismiss16Regular, Open12Regular } from '@fluentui/react-icons';
import { BasicDataGrid } from '../../components/shared/BasicDataGrid';
import type { BasicDataGridColumn } from '../../components/shared/BasicDataGrid';
import ExportButton, { type ExportColumn } from '../../components/shared/ExportButton';
import { useAgentInventorySurfaceStyles } from '../../styles/surfaceStyles';
import type { CatalogRow } from '../contracts/types';
import { useConfirmRetirement, useDismissRetirement } from '../hooks/useModelRetirements';
import { formatDateOnly, timingLabel } from '../services/retirementLogic';

const useStyles = makeStyles({
  stack: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    minWidth: 0,
    width: '100%',
    overflowWrap: 'anywhere',
    alignItems: 'flex-start',
  },
  secondary: { color: tokens.colorNeutralForeground3 },
  pending: { color: tokens.colorPaletteMarigoldForeground2 },
  actionsCell: { display: 'flex', gap: tokens.spacingHorizontalXS, flexWrap: 'wrap', width: '100%', minWidth: 0 },
  source: { minWidth: 0, overflowWrap: 'anywhere' },
  grid: {
    '& .fui-DataGridHeaderCell': { minHeight: '40px', whiteSpace: 'normal' },
  },
  filters: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  dropdown: { minWidth: '170px' },
  footnote: { color: tokens.colorNeutralForeground3, marginTop: tokens.spacingVerticalS },
});

type CatalogFilter = 'all' | 'review' | 'confirmed' | 'past' | 'dismissed';

const FILTERS: { value: CatalogFilter; label: string }[] = [
  { value: 'all', label: 'All entries' },
  { value: 'review', label: 'Needs review' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'past', label: 'Past retirement date' },
  { value: 'dismissed', label: 'Dismissed' },
];

function statusColor(row: CatalogRow) {
  switch (row.status) {
    case 'Confirmed': return 'success' as const;
    case 'Review required': return 'warning' as const;
    case 'Proposed': return 'brand' as const;
    case 'Dismissed': return 'subtle' as const;
    default: return 'informative' as const;
  }
}

interface RetirementCatalogTabProps {
  rows: CatalogRow[];
}

export function RetirementCatalogTab({ rows }: RetirementCatalogTabProps) {
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const [filter, setFilter] = useState<CatalogFilter>('all');
  const [dismissTarget, setDismissTarget] = useState<CatalogRow | null>(null);
  const [dismissReason, setDismissReason] = useState('');
  const confirmMutation = useConfirmRetirement();
  const dismissMutation = useDismissRetirement();

  const filtered = useMemo(() => rows.filter((row) => {
    switch (filter) {
      case 'review': return row.status === 'Proposed' || row.status === 'Review required';
      case 'confirmed': return row.status === 'Confirmed';
      case 'past': return row.timing === 'past' && row.status !== 'Dismissed';
      case 'dismissed': return row.status === 'Dismissed';
      default: return row.status !== 'Dismissed';
    }
  }), [rows, filter]);

  const busyId = confirmMutation.isPending ? confirmMutation.variables?.id : undefined;
  const mutationError = confirmMutation.error ?? dismissMutation.error;

  const columns = useMemo<BasicDataGridColumn<CatalogRow>[]>(() => [
    {
      key: 'retiringModel',
      truncate: false,
      label: 'Retiring model',
      width: '175px',
      sortable: true,
      render: (row) => (
        <div className={styles.stack}>
          <strong>{row.retiringModel}</strong>
          <Caption1 className={styles.secondary}>
            Catalog version {row.catalogVersion}{row.changeCount > 0 ? ` · Updated ${row.changeCount} ${row.changeCount === 1 ? 'change' : 'changes'}` : ''}
          </Caption1>
        </div>
      ),
    },
    {
      key: 'modelType',
      label: 'Model type',
      width: '110px',
      sortable: true,
    },
    {
      key: 'harness',
      label: 'Harness',
      width: '105px',
      sortable: true,
    },
    {
      key: 'replacementModel',
      truncate: false,
      label: 'Planned replacement',
      width: '170px',
      sortable: true,
      searchValue: (row) => `${row.replacementModel ?? ''} ${row.pendingReplacementModel ?? ''}`,
      render: (row) => (
        <div className={styles.stack}>
          <span>{row.replacementModel ?? 'Not specified'}</span>
          {row.pendingReplacementModel && row.pendingReplacementModel !== row.replacementModel && (
            <Caption1 className={styles.pending}>Post now says: {row.pendingReplacementModel}</Caption1>
          )}
        </div>
      ),
    },
    {
      key: 'migrationDate',
      truncate: false,
      label: 'Retirement date',
      width: '125px',
      sortable: true,
      sortValue: (row) => row.migrationDate ?? '9999-12-31',
      searchValue: (row) => formatDateOnly(row.migrationDate),
      render: (row) => (
        <div className={styles.stack}>
          <span>{formatDateOnly(row.migrationDate)}</span>
          {row.pendingMigrationDate && row.pendingMigrationDate !== row.migrationDate && (
            <Caption1 className={styles.pending}>Post now says: {formatDateOnly(row.pendingMigrationDate)}</Caption1>
          )}
          {row.status !== 'Dismissed' && (row.timing === 'past' || row.timing === 'urgent') && (
            <Badge appearance="tint" size="small" color={row.timing === 'past' ? 'subtle' : 'warning'}>
              {row.timing === 'past' ? 'Past' : timingLabel(row.timing, row.daysLeft)}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      truncate: false,
      label: 'Status',
      width: '145px',
      sortable: true,
      render: (row) => (
        <div className={styles.stack}>
          <Badge appearance="tint" size="small" color={statusColor(row)}>{row.status}</Badge>
          {row.status === 'Confirmed' && row.confirmedByAi && <Caption1 className={styles.secondary}>Confirmed by AI</Caption1>}
          {row.manualCheckRequired && <Caption1 className={styles.secondary}>Manual check needed</Caption1>}
          {row.status === 'Confirmed' && (
            <Caption1 className={styles.secondary}>
              {row.activeImpactCount} impacted {row.activeImpactCount === 1 ? 'agent' : 'agents'}
            </Caption1>
          )}
        </div>
      ),
    },
    {
      key: 'sourceId',
      truncate: false,
      label: 'Source',
      width: '110px',
      sortable: true,
      render: (row) => (row.sourceUrl
        ? (
          <Tooltip content={row.sourceTitle ?? row.sourceId ?? 'Message Center post'} relationship="description">
            <Link className={styles.source} href={row.sourceUrl} target="_blank" rel="noopener noreferrer">
              {row.sourceId ?? 'Source'} <Open12Regular aria-hidden="true" />
            </Link>
          </Tooltip>
        )
        : <span className={styles.source}>{row.sourceId ?? '—'}</span>),
    },
    {
      key: 'actions',
      truncate: false,
      label: 'Actions',
      width: '180px',
      render: (row) => ((row.status === 'Proposed' || row.status === 'Review required')
        ? (
          <div className={styles.actionsCell}>
            <Button
              size="small"
              appearance="primary"
              icon={<Checkmark16Regular />}
              disabled={busyId === row.id}
              onClick={() => confirmMutation.mutate(row)}
              aria-label={`Confirm retirement of ${row.retiringModel}`}
            >
              Confirm
            </Button>
            <Button
              size="small"
              icon={<Dismiss16Regular />}
              onClick={() => { setDismissTarget(row); setDismissReason(''); }}
              aria-label={`Dismiss retirement of ${row.retiringModel}`}
            >
              Dismiss
            </Button>
          </div>
        )
        : null),
    },
  ], [styles, busyId, confirmMutation]);

  const exportColumns: ExportColumn[] = [
    { key: 'retiringModel', header: 'Retiring model', width: 24 },
    { key: 'modelType', header: 'Model type', width: 14 },
    { key: 'harness', header: 'Harness', width: 16 },
    { key: 'replacementModel', header: 'Planned replacement', width: 22 },
    { key: 'migrationDate', header: 'Retirement date', width: 14 },
    { key: 'status', header: 'Status', width: 16 },
    { key: 'activeImpactCount', header: 'Impacted agents', width: 14 },
    { key: 'catalogVersion', header: 'Catalog version', width: 12 },
    { key: 'sourceId', header: 'Source', width: 14 },
    { key: 'sourceUrl', header: 'Source URL', width: 40 },
  ];

  return (
    <>
      {mutationError && (
        <MessageBar intent="error">
          <MessageBarBody>{mutationError instanceof Error ? mutationError.message : 'The change could not be saved.'}</MessageBarBody>
        </MessageBar>
      )}
      <BasicDataGrid
        title={`Retirement catalog (${filtered.length.toLocaleString()})`}
        subtitle="Built from Microsoft Message Center posts. Agent models are matched by model and harness; tool and prompt models need a manual check."
        columns={columns}
        records={filtered}
        getRecordId={(row) => row.id}
        pageSize={25}
        searchPlaceholder="Search model, replacement or source"
        emptyMessage="No catalog entries yet. Retirement posts appear here after the Message Center sync runs."
        searchEmptyMessage="No catalog entries match your search."
        headerLayout="search-actions"
        cardClassName={surface.card}
        gridWrapperClassName={styles.grid}
        minimumGridWidth="920px"
        actions={(
          <div className={styles.filters}>
            <Dropdown
              className={styles.dropdown}
              aria-label="Catalog filter"
              value={FILTERS.find((f) => f.value === filter)?.label}
              selectedOptions={[filter]}
              onOptionSelect={(_, data) => setFilter((data.optionValue as CatalogFilter) ?? 'all')}
            >
              {FILTERS.map((f) => <Option key={f.value} value={f.value}>{f.label}</Option>)}
            </Dropdown>
            <ExportButton
              data={filtered as unknown as Record<string, unknown>[]}
              columns={exportColumns}
              filename="model-retirement-catalog"
              disabled={filtered.length === 0}
              label="Export"
            />
          </div>
        )}
      />

      <Dialog open={dismissTarget !== null} onOpenChange={(_, data) => { if (!data.open) setDismissTarget(null); }}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Dismiss {dismissTarget?.retiringModel}?</DialogTitle>
            <DialogContent>
              <Field label="Reason" hint="Kept with the catalog entry for audit. Dismissed entries are not matched to agents.">
                <Textarea
                  value={dismissReason}
                  onChange={(_, data) => setDismissReason(data.value)}
                  placeholder="For example: not a model retirement, or not relevant to this tenant"
                  resize="vertical"
                />
              </Field>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setDismissTarget(null)}>Cancel</Button>
              <Button
                appearance="primary"
                disabled={dismissMutation.isPending}
                onClick={() => {
                  if (!dismissTarget) return;
                  dismissMutation.mutate(
                    { entry: dismissTarget, reason: dismissReason },
                    { onSuccess: () => setDismissTarget(null) },
                  );
                }}
              >
                Dismiss
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
