import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Body1,
  Button,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Spinner,
  Subtitle2,
  Title2,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { ArrowClockwise20Regular, Dismiss20Regular, Settings20Regular, ShieldTask20Regular } from '@fluentui/react-icons';
import { PageLoader } from '../../../shared/components/PageLoader';
import { InventoryMetricCard } from '../../agent-inventory/components/InventoryMetricCard';
import { BasicDataGrid, type BasicDataGridColumn } from '../../agent-inventory/components/shared/BasicDataGrid';
import { FluentDonutChart, FluentHorizontalBarChart, FluentLineChart } from '../../agent-inventory/components/shared/charts';
import { useAgentInventorySurfaceStyles } from '../../agent-inventory/styles/surfaceStyles';
import { RiskBadge, StatusBadge } from '../components/CaseBadges';
import { useCompliancePageStyles } from '../components/pageStyles';
import type { ComplianceCase } from '../contracts/types';
import {
  useComplianceCases,
  useComplianceScan,
  useInitializeRules,
  usePolicies,
  useRefreshCompliance,
  useThresholds,
  useTotalAgents,
} from '../hooks/useCompliance';
import {
  computeKpis,
  errorText,
  latestActiveCases,
  monthlyNewCases,
  remainingDays,
  remainingDaysLabel,
  riskBuckets,
  statusBuckets,
  type CaseView,
} from '../services/complianceLogic';

const useStyles = makeStyles({
  charts: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
    gap: tokens.spacingHorizontalL,
  },
  chartBody: { minHeight: '240px', display: 'flex', alignItems: 'stretch' },
  chartEmpty: { minHeight: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center' },
});

const STATUS_COLORS = ['#9373C0', '#637CEF', '#2AA0A4', '#CA5010', '#13A10E', '#D13438'];
const MONTH_FORMAT: Intl.DateTimeFormatOptions = { month: 'short', year: 'numeric' };

export default function ComplianceDashboardScreen() {
  const page = useCompliancePageStyles();
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const navigate = useNavigate();
  const cases = useComplianceCases();
  const totalAgents = useTotalAgents();
  const scan = useComplianceScan();
  const refresh = useRefreshCompliance();
  const [refreshing, setRefreshing] = useState(false);
  const [scanStarted, setScanStarted] = useState(false);
  useEnsureDefaultRules();

  const today = useMemo(() => new Date(), []);
  const records = useMemo(() => cases.data ?? [], [cases.data]);
  const kpis = useMemo(() => computeKpis(records, today), [records, today]);
  const byStatus = useMemo(() => statusBuckets(records), [records]);
  const byRisk = useMemo(() => riskBuckets(records), [records]);
  const byMonth = useMemo(() => monthlyNewCases(records, today), [records, today]);
  const latest = useMemo(() => latestActiveCases(records), [records]);

  const openView = (view: CaseView) => navigate(`/compliance-hub/cases?view=${view}`);
  const openCase = (item: ComplianceCase) => navigate(`/compliance-hub/cases/${encodeURIComponent(item.id)}`);

  const columns = useMemo<BasicDataGridColumn<ComplianceCase>[]>(() => [
    {
      key: 'case',
      label: 'Case ID',
      width: '140px',
      focusMode: 'none',
      render: (item) => (
        <Link className={page.nameButton} onClick={() => openCase(item)}>{item.caseNumber || 'Open case'}</Link>
      ),
    },
    { key: 'agent', label: 'Agent', width: '260px', render: (item) => <span className={page.ellipsis} title={item.agentName}>{item.agentName}</span> },
    { key: 'risk', label: 'Risk', width: '110px', render: (item) => <RiskBadge level={item.riskLevel} /> },
    { key: 'status', label: 'Status', width: '130px', render: (item) => <StatusBadge status={item.status} /> },
    { key: 'violations', label: 'Violations', width: '260px', render: (item) => <span className={page.ellipsis} title={item.violations}>{item.violations ?? '—'}</span> },
    {
      key: 'remaining',
      label: 'Days remaining',
      width: '140px',
      alignment: 'end',
      sortValue: (item) => remainingDays(item, today) ?? Number.MAX_SAFE_INTEGER,
      render: (item) => remainingDaysLabel(item, today),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [page, today]);

  if (cases.isLoading) return <PageLoader ariaLabel="Loading the Compliance Hub" />;

  const scanBusy = scan.running || scan.start.isPending;
  const hasCases = records.length > 0;

  return (
    <div className={page.root}>
      <header className={page.header}>
        <div className={page.headerCopy}>
          <h1 className={page.heading}><Title2 as="span">Agent Compliance Hub</Title2></h1>
          <Body1>Establish compliance processes to govern your tenant&apos;s Copilot Studio agent development.</Body1>
        </div>
        <div className={page.headerActions}>
          <Tooltip
            content={scanBusy ? 'A compliance scan is running. The page refreshes when it completes.' : 'Check all agents against the threshold rules now.'}
            relationship="description"
          >
            <Button
              appearance="primary"
              icon={scanBusy ? <Spinner size="tiny" /> : <ShieldTask20Regular />}
              disabledFocusable={scanBusy}
              onClick={() => scan.start.mutate(undefined, { onSuccess: () => setScanStarted(true) })}
            >
              {scanBusy ? 'Scanning' : 'Scan compliance'}
            </Button>
          </Tooltip>
          <Tooltip content="Refresh compliance data" relationship="label">
            <Button
              appearance="outline"
              icon={refreshing ? <Spinner size="tiny" /> : <ArrowClockwise20Regular />}
              disabledFocusable={refreshing}
              onClick={() => {
                setRefreshing(true);
                void refresh().finally(() => setRefreshing(false));
              }}
            />
          </Tooltip>
          <Tooltip content="Compliance Hub settings" relationship="label">
            <Button appearance="outline" icon={<Settings20Regular />} onClick={() => navigate('/compliance-hub/settings')} />
          </Tooltip>
        </div>
      </header>

      {cases.isError && (
        <MessageBar intent="error">
          <MessageBarBody>Compliance cases couldn&apos;t be loaded. {errorText(cases.error)}</MessageBarBody>
          <MessageBarActions>
            <Button onClick={() => void cases.refetch()}>Retry</Button>
          </MessageBarActions>
        </MessageBar>
      )}
      {scan.start.isError && (
        <MessageBar intent="error">
          <MessageBarBody>The compliance scan couldn&apos;t be started. {errorText(scan.start.error)}</MessageBarBody>
          <MessageBarActions
            containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => scan.start.reset()} />}
          />
        </MessageBar>
      )}
      {scanStarted && (
        <MessageBar intent="success">
          <MessageBarBody>Successfully started compliance scan, this may take a few minutes.</MessageBarBody>
          <MessageBarActions
            containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => setScanStarted(false)} />}
          />
        </MessageBar>
      )}

      <section className={page.metrics} aria-label="Compliance metrics">
        <InventoryMetricCard
          kind="metric"
          label="Total agents"
          accentColor="#637CEF"
          value={totalAgents.data == null ? '—' : totalAgents.data.toLocaleString()}
          supporting="From Agent Inventory"
          onActivate={() => navigate('/agent-inventory/agents')}
          actionLabel="View agents in Agent Inventory"
        />
        <InventoryMetricCard
          kind="metric"
          label="Open cases"
          accentColor="#2AA0A4"
          value={kpis.openCases.toLocaleString()}
          supporting="Active compliance cases"
          onActivate={() => openView('active')}
          actionLabel="View open cases"
        />
        <InventoryMetricCard
          kind="metric"
          label="SLA breaches"
          accentColor="#D13438"
          value={kpis.slaBreaches.toLocaleString()}
          supporting="Active cases past the review deadline"
          onActivate={() => openView('sla-breach')}
          actionLabel="View SLA breaches"
        />
        <InventoryMetricCard
          kind="metric"
          label="High risk"
          accentColor="#CA5010"
          value={kpis.highRisk.toLocaleString()}
          supporting="Active high-risk cases"
          onActivate={() => openView('high-risk')}
          actionLabel="View high-risk cases"
        />
        <InventoryMetricCard
          kind="metric"
          label="Missing owner"
          accentColor="#9373C0"
          value={kpis.missingOwner.toLocaleString()}
          supporting="Active cases for orphaned agents"
          onActivate={() => openView('missing-owner')}
          actionLabel="View cases with a missing owner"
        />
      </section>

      <section className={styles.charts} aria-label="Compliance charts">
        <div className={mergeClasses(surface.section, page.section)}>
          <h2 className={page.sectionTitle}><Subtitle2>Cases by status</Subtitle2></h2>
          {hasCases ? (
            <div className={styles.chartBody}>
              <FluentHorizontalBarChart items={byStatus.map((bucket, index) => ({ ...bucket, color: STATUS_COLORS[index] }))} />
            </div>
          ) : <ChartEmpty />}
        </div>
        <div className={mergeClasses(surface.section, page.section)}>
          <h2 className={page.sectionTitle}><Subtitle2>Active cases by risk</Subtitle2></h2>
          {byRisk.some((bucket) => bucket.value > 0) ? (
            <div className={styles.chartBody}>
              <FluentDonutChart
                chartTitle="Active cases by risk"
                items={byRisk.map((bucket) => ({ legend: bucket.label, data: bucket.value }))}
                centerValue={kpis.openCases.toLocaleString()}
                centerLabel="active"
              />
            </div>
          ) : <ChartEmpty />}
        </div>
        <div className={mergeClasses(surface.section, page.section)}>
          <h2 className={page.sectionTitle}><Subtitle2>New cases by month</Subtitle2></h2>
          {hasCases ? (
            <div className={styles.chartBody}>
              <FluentLineChart
                chartTitle="New cases by month"
                yAxisTitle="New cases"
                series={[{
                  legend: 'New cases',
                  color: '#637CEF',
                  data: byMonth.map((bucket) => ({
                    x: bucket.month,
                    y: bucket.value,
                    xAxisCalloutData: bucket.month.toLocaleDateString(undefined, MONTH_FORMAT),
                  })),
                }]}
                tickValues={byMonth.map((bucket) => bucket.month)}
                customDateTimeFormatter={(date) => date.toLocaleDateString(undefined, { month: 'short' })}
              />
            </div>
          ) : <ChartEmpty />}
        </div>
      </section>

      <BasicDataGrid
        title="Latest active cases"
        subtitle={`The ${latest.length.toLocaleString()} most recent active cases`}
        columns={columns}
        records={latest}
        getRecordId={(item) => item.id}
        showSearch={false}
        showPagination={false}
        emptyMessage="No active compliance cases. Run a compliance scan to check your agents."
        cardClassName={surface.card}
        minimumGridWidth="1040px"
        actions={<Link onClick={() => navigate('/compliance-hub/cases')}>View all cases</Link>}
      />
    </div>
  );
}

function ChartEmpty() {
  const styles = useStyles();
  const page = useCompliancePageStyles();
  return (
    <div className={styles.chartEmpty}>
      <Body1 className={page.secondary}>No data yet</Body1>
    </div>
  );
}

/**
 * Loads the default threshold rules and action policies when either table is empty,
 * as the Compliance Hub did when it was first opened.
 */
function useEnsureDefaultRules() {
  const thresholds = useThresholds();
  const policies = usePolicies();
  const initialize = useInitializeRules();
  const attempted = useRef(false);

  useEffect(() => {
    if (attempted.current || !thresholds.isSuccess || !policies.isSuccess) return;
    if (thresholds.data.length > 0 && policies.data.length > 0) return;
    attempted.current = true;
    initialize.mutate();
  }, [thresholds.isSuccess, thresholds.data, policies.isSuccess, policies.data, initialize]);
}
