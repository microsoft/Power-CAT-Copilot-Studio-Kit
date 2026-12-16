import { Fragment } from 'react';
import {
  Body1,
  Caption1,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import {
  ACTIVITY_DEFINITIONS,
  creditDrivingTotal,
  formatActivityDelta,
  mayStillBeIngesting,
  perTestCase,
  type ActivityDefinition,
  type ActivityCounts,
} from '../contracts/activities';
import type { EvaluationRunVM } from '../contracts/model-assessment';
import type { ActivityComparisonData } from '../hooks/useRunActivities';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0 },
  tableWrap: { overflowX: 'auto', minWidth: 0 },
  table: { minWidth: '560px' },
  group: {
    backgroundColor: tokens.colorNeutralBackground3,
    fontWeight: tokens.fontWeightSemibold,
  },
  total: { fontWeight: tokens.fontWeightSemibold },
  cell: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS },
  value: { display: 'flex', alignItems: 'baseline', gap: tokens.spacingHorizontalS },
  up: { color: tokens.colorPaletteRedForeground1 },
  down: { color: tokens.colorPaletteGreenForeground1 },
  muted: { color: tokens.colorNeutralForeground3 },
  label: { display: 'flex', flexDirection: 'column' },
});

export interface ActivityComparisonProps {
  runs: EvaluationRunVM[];
  modelFor: (run: EvaluationRunVM) => string;
  /** Runs with Copilot Studio evaluation results (the ones activities are read for). */
  evaluationRunIds: Set<string>;
  /** Test cases each run scored, to check the conversations found. */
  testCasesByRun: Map<string, number>;
  harness?: boolean;
  /** The agent's schema name is known (needed to find its telemetry). */
  hasAgent: boolean;
  data?: ActivityComparisonData;
  isLoading: boolean;
  error?: unknown;
  now?: number;
}

const GROUPS = [...new Set(ACTIVITY_DEFINITIONS.map((d) => d.group))];

function Notice({ intent, title, children }: { intent: 'info' | 'warning' | 'error'; title?: string; children: string }) {
  return (
    <MessageBar intent={intent} layout="multiline">
      <MessageBarBody>
        {title && <MessageBarTitle>{title}</MessageBarTitle>}
        {children}
      </MessageBarBody>
    </MessageBar>
  );
}

export function ActivityComparison({
  runs,
  modelFor,
  evaluationRunIds,
  testCasesByRun,
  harness = false,
  hasAgent,
  data,
  isLoading,
  error,
  now,
}: ActivityComparisonProps) {
  const styles = useStyles();
  if (harness) {
    return (
      <Notice intent="info">
        Activity counts are shown for standard agents. Microsoft Copilot harness agents report Copilot Credits
        instead; see the Summary tab.
      </Notice>
    );
  }
  const evaluationRuns = runs.filter((run) => evaluationRunIds.has(run.id.toLowerCase()));
  if (evaluationRuns.length === 0) {
    return (
      <Notice intent="info">
        Activity counts are available for Copilot Studio evaluation runs. Copilot Agent Kit test runs are not included.
      </Notice>
    );
  }
  if (!hasAgent) {
    return <Notice intent="warning">The agent's schema name is unknown, so its telemetry can't be found.</Notice>;
  }
  if (isLoading) return <Spinner size="small" label="Reading activities from Application Insights..." />;
  if (error) {
    return (
      <Notice intent="error" title="Activities couldn't be loaded">
        {error instanceof Error ? error.message : 'Application Insights couldn\'t be queried.'}
      </Notice>
    );
  }
  if (!data) return null;
  if (!data.configuration) {
    return (
      <Notice intent="warning" title="Application Insights isn't set up for this agent">
        Activity counts are read from the agent's Application Insights telemetry. Add an agent configuration for
        this agent with its App Insights details in Copilot Studio Kit, and connect the agent to the same
        Application Insights resource in Copilot Studio.
      </Notice>
    );
  }

  const countsFor = (run: EvaluationRunVM): ActivityCounts | undefined => data.byRun.get(run.id)?.activities?.counts;
  const baseline = evaluationRuns.map(countsFor).find(Boolean);

  const renderCell = (run: EvaluationRunVM, value: (c: ActivityCounts) => number, showAverage: boolean, isBaseline: boolean) => {
    if (!evaluationRunIds.has(run.id.toLowerCase())) return <Caption1 className={styles.muted}>Kit tests</Caption1>;
    const counts = countsFor(run);
    if (!counts) return <Caption1 className={styles.muted}>-</Caption1>;
    const amount = value(counts);
    const delta = baseline && !isBaseline ? formatActivityDelta(amount, value(baseline)) : undefined;
    return (
      <div className={styles.cell}>
        <span className={styles.value}>
          <Body1>{amount}</Body1>
          {delta && delta !== '0' && (
            <Caption1 className={delta.startsWith('+') ? styles.up : styles.down}>{delta}</Caption1>
          )}
        </span>
        {showAverage && <Caption1 className={styles.muted}>{perTestCase(amount, counts.testCases)} per test case</Caption1>}
      </div>
    );
  };
  const firstEvaluationId = evaluationRuns.find((run) => countsFor(run))?.id;
  const row = (key: string, label: string, value: (c: ActivityCounts) => number, description?: string, average = true, total = false) => (
    <TableRow key={key} className={total ? styles.total : undefined}>
      <TableCell>
        <div className={styles.label}>
          {description ? (
            <Tooltip content={description} relationship="description" withArrow>
              <span tabIndex={0}>{label}</span>
            </Tooltip>
          ) : label}
        </div>
      </TableCell>
      {runs.map((run) => (
        <TableCell key={run.id}>{renderCell(run, value, average, run.id === firstEvaluationId)}</TableCell>
      ))}
    </TableRow>
  );

  const notes = evaluationRuns.flatMap((run): { intent: 'error' | 'warning' | 'info'; text: string }[] => {
    const outcome = data.byRun.get(run.id);
    const model = modelFor(run);
    if (outcome?.error) return [{ intent: 'error', text: `${model}: ${outcome.error}` }];
    const counts = outcome?.activities?.counts;
    if (!counts) return [];
    const result: { intent: 'warning' | 'info'; text: string }[] = [];
    if (counts.testCases === 0) {
      result.push({
        intent: 'warning',
        text: mayStillBeIngesting(run, now ?? data.readAt)
          ? `${model}: no telemetry yet. Application Insights can take a few minutes to receive it; try again shortly.`
          : `${model}: no evaluation telemetry was found. Check that the agent sends telemetry to this Application Insights resource.`,
      });
    } else {
      const expected = testCasesByRun.get(run.id.toLowerCase());
      if (expected && expected !== counts.testCases) {
        result.push({
          intent: 'info',
          text: `${model}: ${counts.testCases} conversations were found for ${expected} test cases. Evaluations run in Copilot Studio at the same time are included.`,
        });
      }
      if (mayStillBeIngesting(run, now ?? data.readAt)) {
        result.push({ intent: 'info', text: `${model}: the run finished recently, so some telemetry may still be arriving.` });
      }
    }
    if (outcome?.activities?.truncated) {
      result.push({ intent: 'warning', text: `${model}: the run has more telemetry than can be read at once, so counts may be low.` });
    }
    return result;
  });

  const grouped = (group: ActivityDefinition['group']) => ACTIVITY_DEFINITIONS.filter((d) => d.group === group);

  return (
    <div className={styles.root}>
      <Caption1 className={styles.muted}>
        {`Counted from Application Insights (agent configuration "${data.configuration.name}") for the run's Copilot Studio evaluation conversations. Differences are against the earliest run.`}
      </Caption1>
      {notes.map((note, index) => (
        <MessageBar key={index} intent={note.intent} layout="multiline">
          <MessageBarBody>{note.text}</MessageBarBody>
        </MessageBar>
      ))}
      <div className={styles.tableWrap}>
        <Table className={styles.table} aria-label="Activities by run" size="small">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Activity</TableHeaderCell>
              {runs.map((run) => <TableHeaderCell key={run.id}>{modelFor(run)}</TableHeaderCell>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {row('creditDrivers', 'Credit-driving actions', creditDrivingTotal,
              'Topics, tool calls, generative answers, agent flow calls and prompt tool calls.', true, true)}
            {GROUPS.map((group) => (
              <Fragment key={group}>
                <TableRow>
                  <TableCell className={styles.group} colSpan={runs.length + 1}>{group}</TableCell>
                </TableRow>
                {grouped(group).map((d) => row(d.key, d.label, (c) => c[d.key], d.description, d.key !== 'testCases'))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
