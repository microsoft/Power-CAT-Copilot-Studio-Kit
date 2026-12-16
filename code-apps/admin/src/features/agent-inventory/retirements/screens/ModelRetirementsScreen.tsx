import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Body1,
  Button,
  Caption1,
  Input,
  MessageBar,
  MessageBarBody,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Spinner,
  Tab,
  TabList,
  Title2,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  ArrowSync20Regular,
  CalendarLtr20Regular,
  Clock20Regular,
  Dismiss16Regular,
  People20Regular,
} from '@fluentui/react-icons';
import { PageLoader } from '../../../../shared/components/PageLoader';
import { useFeatureTelemetry } from '../../../../shared/hooks/useFeatureTelemetry';
import { AgentInventoryBreadcrumb } from '../../components/AgentInventoryBreadcrumb';
import { InventoryMetricCard } from '../../components/InventoryMetricCard';
import { useAgentInventorySurfaceStyles } from '../../styles/surfaceStyles';
import { ImpactDetailsDrawer } from '../components/ImpactDetailsDrawer';
import { ImpactedAgentsTab, type ImpactFilter } from '../components/ImpactedAgentsTab';
import { ReviewNotificationsDialog } from '../components/ReviewNotificationsDialog';
import { NotificationHistoryTab } from '../components/NotificationHistoryTab';
import { RetirementCatalogTab } from '../components/RetirementCatalogTab';
import type { ImpactRow } from '../contracts/types';
import { useModelRetirements, useRetirementNotifications, useStartRetirementScan } from '../hooks/useModelRetirements';
import { URGENT_DAYS } from '../retirementConfig';
import { formatDateOnly, fromIsoDate, toIsoDate } from '../services/retirementLogic';

const useStyles = makeStyles({
  root: {
    width: '100%',
    maxWidth: '1440px',
    boxSizing: 'border-box',
    marginLeft: 'auto',
    marginRight: 'auto',
    paddingTop: tokens.spacingVerticalXL,
    paddingBottom: tokens.spacingVerticalXXL,
    paddingInlineStart: 'clamp(16px, 5.56vw, 80px)',
    paddingInlineEnd: 'clamp(16px, 5.56vw, 80px)',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalL,
    flexWrap: 'wrap',
  },
  headerCopy: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  titleRow: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  heading: { margin: 0 },
  headerActions: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM },
  context: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: tokens.spacingHorizontalXXL,
    rowGap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    minHeight: '44px',
    boxSizing: 'border-box',
  },
  contextItem: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS },
  preview: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, marginInlineStart: 'auto' },
  previewSurface: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, width: '260px' },
  previewButtons: { display: 'flex', gap: tokens.spacingHorizontalS },
  dateInput: { width: '100%' },
  contextIcon: { color: tokens.colorNeutralForeground3, display: 'flex' },
  contextLabel: { display: 'flex', flexDirection: 'column' },
  secondary: { color: tokens.colorNeutralForeground3 },
  metrics: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
    gap: tokens.spacingHorizontalL,
  },
  notes: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalL,
    color: tokens.colorNeutralForeground3,
  },
  tabPanel: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  footer: { color: tokens.colorNeutralForeground3 },
});

type TabValue = 'impacted' | 'catalog' | 'notifications';

export default function ModelRetirementsScreen() {
  useFeatureTelemetry('agent-inventory-model-retirements', 'Model retirements');
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabValue>('impacted');
  const today = toIsoDate(new Date());
  const [asOfDate, setAsOfDate] = useState(today);
  const [impactFilter, setImpactFilter] = useState<ImpactFilter>('active');
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [reviewRows, setReviewRows] = useState<ImpactRow[] | null>(null);
  const data = useModelRetirements(asOfDate);
  const notificationsQuery = useRetirementNotifications();
  const scanMutation = useStartRetirementScan();
  const [refreshing, setRefreshing] = useState(false);

  /** "Before migration": the day 7 days before the nearest upcoming migration in the catalog. */
  const beforeMigrationDate = useMemo(() => {
    const dates = data.catalogRows
      .filter((row) => row.status === 'Confirmed' && row.modelType === 'Agent model' && row.migrationDate && row.migrationDate >= today)
      .map((row) => row.migrationDate as string)
      .sort();
    const pastDates = data.catalogRows
      .filter((row) => row.status === 'Confirmed' && row.migrationDate)
      .map((row) => row.migrationDate as string)
      .sort();
    const target = dates[0] ?? pastDates[pastDates.length - 1];
    if (!target) return undefined;
    const date = fromIsoDate(target);
    date.setDate(date.getDate() - URGENT_DAYS);
    return toIsoDate(date);
  }, [data.catalogRows, today]);

  if (data.isLoading) return <PageLoader ariaLabel="Loading model retirements" />;

  const { summary, impactRows, catalogRows, latestScan, scanRunning } = data;
  const openRow = openRowId ? impactRows.find((row) => row.id === openRowId) : undefined;
  const scanBusy = scanRunning || scanMutation.isPending;
  const previewing = asOfDate !== today;
  // Eligibility is computed for the preview date, so sending is only allowed for today.
  const notifyDisabledReason = previewing
    ? 'Notifications are turned off while previewing another date. Select Today to send.'
    : undefined;

  const lastScanText = scanRunning
    ? 'Scan in progress…'
    : latestScan?.completedOn
      ? new Date(latestScan.completedOn).toLocaleString()
      : 'Not scanned yet';

  const nextDays = Math.max(0, summary.nextMigrationDaysLeft ?? 0);
  const nextText = summary.nextMigrationDate
    ? `${formatDateOnly(summary.nextMigrationDate)} (${nextDays} ${nextDays === 1 ? 'day' : 'days'})`
    : '';
  const urgentSupporting = !summary.nextMigrationDate
    ? 'No upcoming matched migrations'
    : summary.urgentImpacts === 0
      ? `None within ${URGENT_DAYS} days · next ${nextText}`
      : `Next migration ${nextText}`;

  return (
    <div className={styles.root}>
      <AgentInventoryBreadcrumb
        size="small"
        items={[
          { label: 'Agent Inventory', onClick: () => navigate('/agent-inventory') },
          { label: 'Model retirements' },
        ]}
      />

      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <div className={styles.titleRow}>
            <h1 className={styles.heading}>
              <Title2 as="span">Model retirements</Title2>
            </h1>
            <Badge appearance="tint" color="brand" shape="rounded">PREVIEW</Badge>
          </div>
          <Body1>
            Review retirement impact, notify agent owners, and hand off replacement testing to Model Assessment.
          </Body1>
        </div>
        <div className={styles.headerActions}>
          <Tooltip
            content={scanBusy
              ? 'A scan is running. The page refreshes when it completes.'
              : 'Match confirmed retirements against the agent inventory now.'}
            relationship="description"
          >
            <Button
              appearance="primary"
              icon={scanBusy ? <Spinner size="tiny" /> : <ArrowSync20Regular />}
              disabledFocusable={scanBusy}
              onClick={() => scanMutation.mutate()}
            >
              {scanBusy ? 'Scanning…' : 'Scan now'}
            </Button>
          </Tooltip>
          <Tooltip content="Reload retirement data" relationship="label">
            <Button
              appearance="outline"
              icon={refreshing ? <Spinner size="tiny" /> : <ArrowClockwise20Regular />}
              aria-label="Reload retirement data"
              disabledFocusable={refreshing}
              onClick={() => {
                setRefreshing(true);
                void data.refetch().finally(() => setRefreshing(false));
              }}
            />
          </Tooltip>
        </div>
      </header>

      {data.isError && (
        <MessageBar intent="error">
          <MessageBarBody>
            Model retirement data could not be loaded. Check that the Model Retirement tables are installed in this environment.
            {data.error instanceof Error && data.error.message ? ` Details: ${data.error.message}` : ''}
          </MessageBarBody>
        </MessageBar>
      )}
      {scanMutation.isError && (
        <MessageBar intent="error">
          <MessageBarBody>The scan could not be started. {scanMutation.error instanceof Error ? scanMutation.error.message : ''}</MessageBarBody>
        </MessageBar>
      )}
      {latestScan?.status === 'Failed' && !scanRunning && (
        <MessageBar intent="warning">
          <MessageBarBody>The last scan failed. Run it again, or check the Model Retirement | Scan flow run history.</MessageBarBody>
        </MessageBar>
      )}

      <div className={mergeClasses(surface.section, styles.context)}>
        <div className={styles.contextItem}>
          <span className={styles.contextIcon} aria-hidden="true"><People20Regular /></span>
          <div className={styles.contextLabel}>
            <Caption1 className={styles.secondary}>Inventory scope</Caption1>
            <Body1>{data.inventoryCount.toLocaleString()} agents</Body1>
          </div>
        </div>
        <div className={styles.contextItem}>
          <span className={styles.contextIcon} aria-hidden="true"><Clock20Regular /></span>
          <div className={styles.contextLabel}>
            <Caption1 className={styles.secondary}>Last scan</Caption1>
            <Body1 aria-live="polite">{lastScanText}</Body1>
          </div>
        </div>
        {summary.needsReview > 0 && (
          <Button appearance="transparent" size="small" onClick={() => setTab('catalog')}>
            {summary.needsReview} catalog {summary.needsReview === 1 ? 'entry needs' : 'entries need'} review
          </Button>
        )}
        <div className={styles.preview}>
          <Popover positioning="below-end" trapFocus>
            <PopoverTrigger disableButtonEnhancement>
              <Button
                size="small"
                appearance={previewing ? 'primary' : 'subtle'}
                icon={<CalendarLtr20Regular />}
                aria-label={previewing ? `Previewing ${formatDateOnly(asOfDate)}. Change preview date` : 'Preview another date'}
              >
                {previewing ? `Previewing ${formatDateOnly(asOfDate)}` : 'Preview a date'}
              </Button>
            </PopoverTrigger>
            <PopoverSurface aria-label="Preview date">
              <div className={styles.previewSurface}>
                <Caption1 className={styles.secondary}>
                  See urgency and closed impacts as they would look on another day. Data and scans are not changed.
                </Caption1>
                <Input
                  className={styles.dateInput}
                  type="date"
                  value={asOfDate}
                  aria-label="Preview date"
                  onChange={(_e, d) => { if (d.value) setAsOfDate(d.value); }}
                />
                <div className={styles.previewButtons}>
                  <Button size="small" onClick={() => setAsOfDate(today)} disabled={!previewing}>Today</Button>
                  <Tooltip
                    content={beforeMigrationDate
                      ? `${formatDateOnly(beforeMigrationDate)}: ${URGENT_DAYS} days before the next migration`
                      : 'No confirmed migrations'}
                    relationship="description"
                  >
                    <Button
                      size="small"
                      disabledFocusable={!beforeMigrationDate}
                      onClick={() => { if (beforeMigrationDate) setAsOfDate(beforeMigrationDate); }}
                    >
                      {URGENT_DAYS} days before migration
                    </Button>
                  </Tooltip>
                </div>
              </div>
            </PopoverSurface>
          </Popover>
          {previewing && (
            <Tooltip content="Back to today" relationship="label">
              <Button size="small" appearance="subtle" icon={<Dismiss16Regular />} onClick={() => setAsOfDate(today)} />
            </Tooltip>
          )}
        </div>
      </div>

      {previewing && (
        <MessageBar intent="info">
          <MessageBarBody>
            Previewing impacts as of {formatDateOnly(asOfDate)}. Urgency, closed impacts and the cards use this date; data and scans are not changed. Sending notifications is turned off while previewing.
          </MessageBarBody>
        </MessageBar>
      )}

      <section className={styles.metrics} aria-label="Model retirement metrics">
        <InventoryMetricCard
          kind="metric"
          label="Impacted agents"
          accentColor="#637CEF"
          value={summary.impactedAgents.toLocaleString()}
          supporting={`${summary.impactedModels} ${summary.impactedModels === 1 ? 'model' : 'models'} · ${summary.impactedEnvironments} ${summary.impactedEnvironments === 1 ? 'environment' : 'environments'}`}
          tooltip="Published agents using a retiring model. Default-model agents and Microsoft 365 Copilot are not counted."
          onActivate={() => { setTab('impacted'); setImpactFilter('active'); }}
          actionLabel="Show impacted agents"
        />
        <InventoryMetricCard
          kind="metric"
          label="Urgent"
          accentColor="#E3008C"
          value={summary.urgentImpacts.toLocaleString()}
          supporting={urgentSupporting}
          tooltip={`Agents with a model migration in ${URGENT_DAYS} days or fewer. Select to review urgent impacts.`}
          onActivate={() => { setTab('impacted'); setImpactFilter('urgent'); }}
          actionLabel="Show urgent impacts"
        />
        <InventoryMetricCard
          kind="metric"
          label="Owner unknown"
          accentColor="#9373C0"
          value={summary.ownerUnknown.toLocaleString()}
          supporting="Owner assignment needed"
          tooltip="Impacted agents without a resolvable owner. Assign an owner before sending notifications."
          onActivate={() => { setTab('impacted'); setImpactFilter('unknown'); }}
          actionLabel="Show owner unknown impacts"
        />
        <InventoryMetricCard
          kind="metric"
          label="Manual checks"
          accentColor="#2AA0A4"
          value={summary.manualChecks.toLocaleString()}
          supporting="Tool and prompt retirements"
          tooltip="Announcements requiring an operator review because tool and prompt models are outside MVP matching scope."
          onActivate={() => setTab('catalog')}
          actionLabel="Show the retirement catalog"
        />
      </section>

      {summary.exceptionChecks > 0 && (
        <div className={styles.notes}>
          <Button appearance="transparent" size="small" onClick={() => { setTab('impacted'); setImpactFilter('exception'); }}>
            {summary.exceptionChecks} {summary.exceptionChecks === 1 ? 'impact needs' : 'impacts need'} an exception check
          </Button>
        </div>
      )}

      <TabList
        selectedValue={tab}
        onTabSelect={(_, tabData) => setTab(tabData.value as TabValue)}
        aria-label="Model retirement views"
      >
        <Tab value="impacted">Impacted agents ({summary.activeImpacts})</Tab>
        <Tab value="catalog">Retirement catalog ({catalogRows.length})</Tab>
        <Tab value="notifications">Notification history ({(notificationsQuery.data ?? []).length})</Tab>
      </TabList>

      <div className={styles.tabPanel} role="tabpanel" aria-label={tab}>
        {tab === 'impacted' && (
          <ImpactedAgentsTab
            rows={impactRows}
            filter={impactFilter}
            onFilterChange={setImpactFilter}
            onOpen={(row) => setOpenRowId(row.id)}
            onReviewNotifications={(rows) => { if (!previewing) setReviewRows(rows); }}
            notifyDisabledReason={notifyDisabledReason}
          />
        )}
        {tab === 'catalog' && <RetirementCatalogTab rows={catalogRows} />}
        {tab === 'notifications' && <NotificationHistoryTab />}
      </div>

      <ImpactDetailsDrawer
        row={openRow}
        notifications={notificationsQuery.data ?? []}
        onClose={() => setOpenRowId(null)}
        onReviewNotification={(row) => { if (!previewing) setReviewRows([row]); }}
        notifyDisabledReason={notifyDisabledReason}
      />
      <ReviewNotificationsDialog
        open={reviewRows !== null}
        rows={reviewRows ?? []}
        onClose={() => setReviewRows(null)}
        onSent={() => setOpenRowId(null)}
      />

      <Caption1 className={styles.footer}>
        Detect → find impacted agents → notify owner → <strong>owner tests in Model Assessment</strong> → owner publishes.
        Model Retirements orchestrates the handoff; it never runs Model Assessment or changes an agent's model.
      </Caption1>
    </div>
  );
}
