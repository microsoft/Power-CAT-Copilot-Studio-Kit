import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Checkbox,
  Dropdown,
  Field,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Option,
  Tab,
  TabList,
  Title2,
  Toolbar,
  ToolbarButton,
  ToolbarDivider,
  Tooltip,
  makeStyles,
  tokens,
  useRestoreFocusTarget,
} from '@fluentui/react-components';
import { ArrowClockwise20Regular, Checkmark20Regular, Dismiss20Regular } from '@fluentui/react-icons';
import { PageLoader } from '../../../shared/components/PageLoader';
import { BasicDataGrid, type BasicDataGridColumn } from '../../agent-inventory/components/shared/BasicDataGrid';
import { useAgentInventorySurfaceStyles } from '../../agent-inventory/styles/surfaceStyles';
import { RiskBadge, StatusBadge } from '../components/CaseBadges';
import { ComplianceBreadcrumb } from '../components/ComplianceBreadcrumb';
import { DecisionDialog } from '../components/DecisionDialog';
import { useCompliancePageStyles } from '../components/pageStyles';
import type { BulkDecisionResult, CaseStatus, ComplianceCase } from '../contracts/types';
import { useBulkApprove, useComplianceCases, useRefreshCompliance } from '../hooks/useCompliance';
import {
  APPROVAL_STATUSES,
  CASE_VIEWS,
  COMPLETED_STATUSES,
  errorText,
  formatDate,
  isCaseView,
  matchesView,
  partitionForDecision,
  remainingDays,
  remainingDaysLabel,
  summarizeBulk,
  type BulkSummary,
  type CaseView,
} from '../services/complianceLogic';

type CasesTab = 'all' | 'approvals' | 'completed';
const ALL_STATUSES = 'all';
const MIN_BULK_SELECTION = 2;

const useStyles = makeStyles({
  filters: { display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: tokens.spacingHorizontalM },
  dropdown: { minWidth: '220px' },
  selectCell: { display: 'flex', alignItems: 'center' },
  selectCheckbox: { padding: 0 },
  selectIndicator: { margin: 0 },
  selectionToolbar: { flexWrap: 'wrap', gap: tokens.spacingHorizontalXS },
  selectionSummary: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spacingHorizontalS, paddingInline: tokens.spacingHorizontalS },
  resultList: { margin: 0, paddingInlineStart: tokens.spacingHorizontalXL },
});

function readTab(value: string | null): CasesTab {
  return value === 'approvals' || value === 'completed' ? value : 'all';
}

export default function CasesScreen() {
  const page = useCompliancePageStyles();
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const cases = useComplianceCases();
  const refresh = useRefreshCompliance();
  const bulkApprove = useBulkApprove();

  const tab = readTab(searchParams.get('tab'));
  const viewParam = searchParams.get('view');
  const view: CaseView = isCaseView(viewParam) ? viewParam : 'active';
  const statusParam = searchParams.get('status');
  const approvalStatus = APPROVAL_STATUSES.find((status) => status === statusParam) ?? ALL_STATUSES;

  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [decisionOpen, setDecisionOpen] = useState(false);
  const restoreFocusTarget = useRestoreFocusTarget();
  const [bulkResult, setBulkResult] = useState<{ summary: BulkSummary; skipped: number } | null>(null);
  const today = useMemo(() => new Date(), []);
  const records = useMemo(() => cases.data ?? [], [cases.data]);

  const filtered = useMemo(() => {
    switch (tab) {
      case 'all': return records.filter((item) => matchesView(item, view, today));
      case 'approvals': return records.filter((item) =>
        item.isActive
        && (approvalStatus === ALL_STATUSES ? APPROVAL_STATUSES.includes(item.status) : item.status === approvalStatus));
      case 'completed': return records.filter((item) => COMPLETED_STATUSES.includes(item.status));
    }
  }, [records, tab, view, approvalStatus, today]);

  const selectable = tab !== 'completed';
  const selectedCases = useMemo(() => records.filter((item) => selected.has(item.id)), [records, selected]);
  const { eligible, skipped } = useMemo(() => partitionForDecision(selectedCases), [selectedCases]);

  const updateParams = (changes: Record<string, string | undefined>) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined) next.delete(key); else next.set(key, value);
      }
      return next;
    });
  };

  const toggle = (id: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  };

  const columns = useMemo<BasicDataGridColumn<ComplianceCase>[]>(() => {
    const base: BasicDataGridColumn<ComplianceCase>[] = [
      {
        key: 'caseNumber',
        label: 'Case ID',
        width: '130px',
        sortable: true,
        focusMode: 'none',
        searchValue: (item) => item.caseNumber,
        render: (item) => (
          <Link className={page.nameButton} onClick={() => navigate(`/compliance-hub/cases/${encodeURIComponent(item.id)}`)}>
            {item.caseNumber || 'Open case'}
          </Link>
        ),
      },
      {
        key: 'agentName',
        label: 'Agent',
        width: '240px',
        sortable: true,
        searchValue: (item) => `${item.agentName} ${item.agent?.environmentName ?? ''}`,
        render: (item) => <span className={page.ellipsis} title={item.agentName}>{item.agentName}</span>,
      },
      {
        key: 'riskLevel',
        label: 'Risk',
        width: '110px',
        sortable: true,
        sortValue: (item) => ({ High: 0, Medium: 1, Low: 2 } as Record<string, number>)[item.riskLevel] ?? 3,
        render: (item) => <RiskBadge level={item.riskLevel} />,
      },
      {
        key: 'status',
        label: 'Status',
        width: '130px',
        sortable: true,
        searchValue: (item) => item.status,
        render: (item) => <StatusBadge status={item.status} />,
      },
      {
        key: 'violations',
        label: 'Violations',
        width: '240px',
        searchValue: (item) => item.violations ?? '',
        render: (item) => <span className={page.ellipsis} title={item.violations}>{item.violations ?? '—'}</span>,
      },
      {
        key: 'remaining',
        label: 'Days remaining',
        width: '140px',
        alignment: 'end',
        sortable: true,
        sortValue: (item) => remainingDays(item, today) ?? Number.MAX_SAFE_INTEGER,
        render: (item) => remainingDaysLabel(item, today),
      },
      {
        key: 'expiryDate',
        label: 'Expiry date',
        width: '120px',
        sortable: true,
        sortValue: (item) => item.expiryDate ?? '9999-12-31',
        render: (item) => formatDate(item.expiryDate),
      },
    ];
    if (!selectable) return base;
    return [
      {
        key: 'select',
        truncate: false,
        focusMode: 'none',
        label: 'Select',
        width: '40px',
        renderHeader: (matching) => {
          const count = matching.filter((item) => selected.has(item.id)).length;
          return (
            <Checkbox
              className={styles.selectCheckbox}
              indicator={{ className: styles.selectIndicator }}
              checked={count === 0 ? false : count === matching.length ? true : 'mixed'}
              disabled={matching.length === 0}
              aria-label="Select all cases matching the view and search"
              onChange={(_event, data) => setSelected((current) => {
                const next = new Set(current);
                for (const item of matching) {
                  if (data.checked) next.add(item.id); else next.delete(item.id);
                }
                return next;
              })}
            />
          );
        },
        render: (item) => (
          <div className={styles.selectCell}>
            <Checkbox
              className={styles.selectCheckbox}
              indicator={{ className: styles.selectIndicator }}
              checked={selected.has(item.id)}
              onChange={(_event, data) => toggle(item.id, Boolean(data.checked))}
              aria-label={`Select case ${item.caseNumber}`}
            />
          </div>
        ),
      },
      ...base,
    ];
  }, [page, styles, selected, selectable, today]); // eslint-disable-line react-hooks/exhaustive-deps

  if (cases.isLoading) return <PageLoader ariaLabel="Loading compliance cases" />;

  const approveDisabledReason = selectedCases.length < MIN_BULK_SELECTION
    ? `Select at least ${MIN_BULK_SELECTION} cases`
    : eligible.length === 0
      ? 'None of the selected cases can be approved'
      : undefined;

  const handleApprove = (comments: string) => {
    bulkApprove.mutate({ items: eligible, comments }, {
      onSuccess: (results) => {
        setBulkResult({ summary: summarizeBulk(results), skipped: skipped.length });
        setDecisionOpen(false);
      },
      onError: () => setDecisionOpen(false),
    });
  };

  const gridTitle = tab === 'all'
    ? CASE_VIEWS.find((entry) => entry.value === view)?.label ?? 'Cases'
    : tab === 'approvals' ? 'Approvals' : 'Completed cases';

  const selectionToolbar = selectable ? (
    <Toolbar aria-label="Case actions" className={styles.selectionToolbar}>
      <Tooltip content={approveDisabledReason ?? 'Approve the eligible selected cases'} relationship="description">
        <ToolbarButton
          {...restoreFocusTarget}
          appearance="primary"
          icon={<Checkmark20Regular />}
          disabledFocusable={Boolean(approveDisabledReason) || bulkApprove.isPending}
          onClick={() => setDecisionOpen(true)}
        >
          Approve selected
        </ToolbarButton>
      </Tooltip>
      {selectedCases.length > 0 && (
        <>
          <ToolbarDivider />
          <div className={styles.selectionSummary} role="status">
            <Body1Strong>{selectedCases.length} selected</Body1Strong>
            <Caption1 className={page.secondary}>{eligible.length} can be approved</Caption1>
            {skipped.length > 0 && (
              <Badge appearance="tint" color="warning" shape="rounded">{skipped.length} will be skipped</Badge>
            )}
          </div>
          <ToolbarButton icon={<Dismiss20Regular />} onClick={() => setSelected(new Set())}>Clear selection</ToolbarButton>
        </>
      )}
    </Toolbar>
  ) : null;

  return (
    <div className={page.root}>
      <ComplianceBreadcrumb items={[{ label: 'Compliance Hub', onClick: () => navigate('/compliance-hub') }, { label: 'Cases' }]} />
      <header className={page.header}>
        <div className={page.headerCopy}>
          <h1 className={page.heading}><Title2 as="span">Compliance cases</Title2></h1>
          <Body1>Review compliance cases, approve agents, and follow up on SLA breaches.</Body1>
        </div>
        <div className={page.headerActions}>
          <Tooltip content="Refresh compliance cases" relationship="label">
            <Button appearance="outline" icon={<ArrowClockwise20Regular />} onClick={() => void refresh()} />
          </Tooltip>
        </div>
      </header>

      <TabList
        selectedValue={tab}
        onTabSelect={(_event, data) => {
          setSelected(new Set());
          updateParams({ tab: data.value === 'all' ? undefined : String(data.value), status: undefined, view: undefined });
        }}
      >
        <Tab value="all">All cases</Tab>
        <Tab value="approvals">Approvals</Tab>
        <Tab value="completed">Completed</Tab>
      </TabList>

      <div className={styles.filters}>
        {tab === 'all' && (
          <Field label="View">
            <Dropdown
              className={styles.dropdown}
              value={CASE_VIEWS.find((entry) => entry.value === view)?.label}
              selectedOptions={[view]}
              onOptionSelect={(_event, data) => updateParams({ view: data.optionValue === 'active' ? undefined : data.optionValue })}
            >
              {CASE_VIEWS.map((entry) => <Option key={entry.value} value={entry.value}>{entry.label}</Option>)}
            </Dropdown>
          </Field>
        )}
        {tab === 'approvals' && (
          <Field label="Status">
            <Dropdown
              className={styles.dropdown}
              value={approvalStatus === ALL_STATUSES ? 'All approval statuses' : approvalStatus}
              selectedOptions={[approvalStatus]}
              onOptionSelect={(_event, data) => updateParams({ status: data.optionValue === ALL_STATUSES ? undefined : data.optionValue })}
            >
              <Option value={ALL_STATUSES}>All approval statuses</Option>
              {APPROVAL_STATUSES.map((status: CaseStatus) => <Option key={status} value={status}>{status}</Option>)}
            </Dropdown>
          </Field>
        )}
      </div>

      {cases.isError && (
        <MessageBar intent="error">
          <MessageBarBody>Compliance cases couldn&apos;t be loaded. {errorText(cases.error)}</MessageBarBody>
          <MessageBarActions>
            <Button onClick={() => void cases.refetch()}>Retry</Button>
          </MessageBarActions>
        </MessageBar>
      )}
      {bulkApprove.isError && (
        <MessageBar intent="error">
          <MessageBarBody>The cases couldn&apos;t be approved. {errorText(bulkApprove.error)}</MessageBarBody>
          <MessageBarActions
            containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => bulkApprove.reset()} />}
          />
        </MessageBar>
      )}
      {bulkResult && <BulkResultBar result={bulkResult} onDismiss={() => setBulkResult(null)} />}

      <BasicDataGrid
        title={`${gridTitle} (${filtered.length.toLocaleString()})`}
        columns={columns}
        records={filtered}
        getRecordId={(item) => item.id}
        pageSize={25}
        searchPlaceholder="Search case, agent, status or violation"
        emptyMessage="No cases in this view."
        searchEmptyMessage="No cases match your search."
        headerLayout="search-actions"
        actions={selectionToolbar}
        cardClassName={surface.card}
        minimumGridWidth={`${columns.reduce((total, column) => total + Number.parseFloat(column.width), 0)}px`}
      />

      <DecisionDialog
        open={decisionOpen}
        decision="approve"
        title="Approve selected cases"
        confirmLabel={`Approve ${eligible.length} ${eligible.length === 1 ? 'case' : 'cases'}`}
        summary={skipped.length > 0
          ? `${eligible.length} selected ${eligible.length === 1 ? 'case' : 'cases'} will be approved. ${skipped.length} can't be approved and will be skipped.`
          : `${eligible.length} selected ${eligible.length === 1 ? 'case' : 'cases'} will be approved.`}
        busy={bulkApprove.isPending}
        onConfirm={handleApprove}
        onDismiss={() => setDecisionOpen(false)}
      />
    </div>
  );
}

function BulkResultBar({ result, onDismiss }: { result: { summary: BulkSummary; skipped: number }; onDismiss: () => void }) {
  const styles = useStyles();
  const { summary, skipped } = result;
  const intent = summary.failed.length > 0 ? (summary.succeeded > 0 ? 'warning' : 'error') : summary.warnings.length > 0 ? 'warning' : 'success';
  const details: { label: string; items: BulkDecisionResult[] }[] = [
    { label: 'Failed', items: summary.failed },
    { label: 'Approved, but the approval request is still open', items: summary.warnings },
  ];
  return (
    <MessageBar intent={intent} layout="multiline">
      <MessageBarBody>
        <MessageBarTitle>
          {summary.succeeded} {summary.succeeded === 1 ? 'case' : 'cases'} approved
          {summary.failed.length > 0 ? `, ${summary.failed.length} failed` : ''}
          {skipped > 0 ? `, ${skipped} skipped` : ''}
        </MessageBarTitle>
        {details.filter((detail) => detail.items.length > 0).map((detail) => (
          <div key={detail.label}>
            {detail.label}:
            <ul className={styles.resultList}>
              {detail.items.map((item) => (
                <li key={item.caseId}>{item.caseNumber}: {item.error ?? item.approvalWarning}</li>
              ))}
            </ul>
          </div>
        ))}
      </MessageBarBody>
      <MessageBarActions
        containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={onDismiss} />}
      />
    </MessageBar>
  );
}
