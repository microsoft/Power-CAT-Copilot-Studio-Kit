import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Caption1,
  Combobox,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Option,
  OptionGroup,
  MessageBarTitle,
  Spinner,
  Title2,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
  useAnnounce,
  useId,
} from "@fluentui/react-components";
import { Add20Regular, ArrowDownload20Regular, BranchCompare20Regular, Delete20Regular } from "@fluentui/react-icons";
import type { Benchmark, BenchmarkPrompt, PromptStats, ResultsMetric } from "../models/types";
import { BENCHMARK_STATUS_LABEL, DATA_SOURCE_LABEL, FEATURE_NAME } from "../models/types";
import { useAgentLiveDetails, useBenchmark, useBenchmarks, useDeleteBenchmarks } from "../hooks/useResponseTime";
import { useResponseAnalyzerRunner } from "../context/responseAnalyzerRunnerContext";
import { testProgress } from "../utils/testProgress";
import { canCompareRuns } from "../utils/compareRuns";
import { downloadBenchmarkCsv } from "../utils/exportCsv";
import { missingAgentTime, missingCallsPhrase } from "../utils/missingAgentTime";
import { buildMdaUrl } from "../../../../shared/utils/mda-navigation";
import { NARROW_MEDIA } from "../hooks/useMediaQuery";
import { computePromptStats, formatDateTime } from "../utils/responseTimeStats";
import { BackButton, ConfirmDialog, ErrorDetails, PageBreadcrumb, ScreenSection, TestStatusBadge } from "./shared";
import type { UiState } from "./shared";
import { RunsChart } from "./RunsChart";
import { RunsTable } from "./RunsTable";
import { RunnerFlowRunLink } from "./RunnerFlowRunLink";

/** Microsoft Learn: how to set a Copilot Studio agent's Application Insights connection string (agent-level telemetry). */
const APP_INSIGHTS_CONNECTION_DOCS =
  "https://learn.microsoft.com/en-us/microsoft-copilot-studio/advanced-bot-framework-composer-capture-telemetry#connect-your-copilot-studio-agent-to-application-insights";

interface ResultRow extends Omit<PromptStats, "outlierRunIndexes"> {
  id: string;
  text: string;
  prompt: BenchmarkPrompt;
}

const useStyles = makeStyles({
  headerRow: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: tokens.spacingHorizontalL },
  heading: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS, minWidth: 0 },
  titleRow: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: tokens.spacingHorizontalS },
  title: { margin: 0 },
  // Lined up with the title, after the back button.
  sources: { color: tokens.colorNeutralForeground1, paddingLeft: `calc(32px + ${tokens.spacingHorizontalS})` },
  headerActions: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: tokens.spacingHorizontalS },
  history: { minWidth: "230px", maxWidth: "100%", [NARROW_MEDIA]: { minWidth: 0, width: "100%", "& input": { width: "100%", minWidth: 0 } } },
  // On phones the run picker takes its own line; the buttons follow.
  headerActionsNarrow: { [NARROW_MEDIA]: { width: "100%" } },
  // Date and status badge on one line; on a narrow screen the badge wraps under the date.
  runLabel: { display: "inline-flex", alignItems: "center", flexWrap: "wrap", columnGap: tokens.spacingHorizontalS, rowGap: tokens.spacingVerticalXXS, whiteSpace: "nowrap" },
  // The run list is as wide as its widest run (check mark, date, status badge), never wider than the screen.
  historyList: { width: "max-content", maxWidth: "calc(100vw - 32px)", boxSizing: "border-box" },
  srOnly: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
  messageBody: { minWidth: 0, overflowWrap: "anywhere" },
});

function monthLabel(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** A run in the run picker: start time and status badge (screen readers hear "…, Failed"). */
function RunLabel({ startedOn, status }: { startedOn: string; status: Benchmark["status"] }) {
  const styles = useStyles();
  return (
    <span className={styles.runLabel}>
      {formatDateTime(startedOn)}<span className={styles.srOnly}>, </span>
      <TestStatusBadge status={status} size="small" />
    </span>
  );
}

interface ResultsViewProps {
  benchmarkId: string;
  onBack: () => void;
  onSwitchBenchmark: (benchmarkId: string) => void;
  onRunAgain: (agentId: string) => void;
  /** Opens Compare runs for this run. */
  onCompare: () => void;
}

/** Test results: while the test runs, a progress note (progress itself is in the progress dialog); afterwards summary cards and the per-prompt runs grid. */
export function ResultsView({ benchmarkId, onBack, onSwitchBenchmark, onRunAgain, onCompare }: ResultsViewProps) {
  const styles = useStyles();
  const { data: benchmark, isLoading, isError, error: loadError, isFetching, refetch } = useBenchmark(benchmarkId);
  const { data: allBenchmarks } = useBenchmarks();
  // The run stores the agent's name when it started; show the current one if the agent was renamed since.
  const { data: live } = useAgentLiveDetails(benchmark?.environmentUrl ? [{ agentId: benchmark.agentId, environmentUrl: benchmark.environmentUrl }] : []);
  const agentName = (benchmark && live?.names[benchmark.agentId]) || benchmark?.agentName || "";
  const runner = useResponseAnalyzerRunner();
  const { announce } = useAnnounce();
  const lastStatus = useRef(benchmark?.status);
  const headingId = useId("results-title");
  // A running test opens its progress dialog once when it's shown here (not again after Continue in background).
  const progressOpenedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!benchmark || progressOpenedFor.current === benchmark.id) return;
    progressOpenedFor.current = benchmark.id;
    if (benchmark.status === "running") runner.track(benchmark);
  }, [benchmark, runner]);
  // ProgressBar.md: announce completion to screen readers when the polled status leaves "running".
  useEffect(() => {
    const status = benchmark?.status;
    const wasRunning = lastStatus.current === "running";
    if (wasRunning && (status === "completed" || status === "failed" || status === "cancelled")) {
      announce(status === "completed" ? "Run complete. Results are shown." : "The run stopped. Partial results are shown.");
      // The progress note is replaced by the results: move focus to the page title.
      if (document.activeElement === document.body) document.getElementById(headingId)?.focus();
    }
    lastStatus.current = status;
  }, [benchmark?.status, announce, headingId]);

  const rows = useMemo<ResultRow[]>(
    () => (benchmark?.prompts ?? []).map((p) => {
      const { outlierRunIndexes: _ignored, ...stats } = computePromptStats(p.runs);
      void _ignored;
      return { id: String(p.index), text: p.text, prompt: p, ...stats };
    }),
    [benchmark],
  );
  const history = useMemo(
    () => (allBenchmarks ?? []).filter((b) => b.agentId === benchmark?.agentId).sort((a, b) => b.startedOn.localeCompare(a.startedOn)),
    [allBenchmarks, benchmark?.agentId],
  );
  const deleteTests = useDeleteBenchmarks();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);
  // While this run is deleted and the page moves on, its (now missing) results aren't shown.
  const [deleting, setDeleting] = useState(false);
  // What's typed in the run picker while it's open; null = closed, showing the selected run (as Agent Debugger's picker).
  const [runQuery, setRunQuery] = useState<string | null>(null);
  // Microsoft Copilot Harness analyses: the chart and Prompts table show response time or Copilot Credits.
  const [metric, setMetric] = useState<ResultsMetric>("time");

  /** Deletes this run, then shows the agent's newest other run, or goes back to the agents when none is left. */
  const handleDelete = async () => {
    const next = history.find((b) => b.id !== benchmarkId);
    setDeleting(true);
    try {
      await deleteTests.mutateAsync([benchmarkId]);
      setConfirmDelete(false);
      if (next) onSwitchBenchmark(next.id);
      else onBack();
    } catch (error) {
      setDeleting(false);
      setConfirmDelete(false);
      setDeleteError(error instanceof Error ? error : new Error("Try again. If it keeps failing, contact your administrator."));
    }
  };

  if (isLoading || deleting) {
    return (
      <ScreenSection screenId="benchmark-results" uiState="loading" label="Run results">
        <PageBreadcrumb onParent={onBack} />
        <Spinner label={deleting ? "Deleting the run" : "Loading results"} />
      </ScreenSection>
    );
  }
  if (!benchmark) {
    // Read, but not found (deleted, e.g. in another tab): nothing to retry.
    const missing = benchmark === null && !isError;
    return (
      <ScreenSection screenId="benchmark-results" uiState={missing ? "empty" : "error"} label="Run results">
        <PageBreadcrumb onParent={onBack} />
        {missing ? (
          <MessageBar intent="info">
            <MessageBarBody>This run doesn&apos;t exist any more. It may have been deleted.</MessageBarBody>
            <MessageBarActions><Button onClick={onBack}>Back to {FEATURE_NAME}</Button></MessageBarActions>
          </MessageBar>
        ) : (
          <MessageBar intent="error" layout="multiline">
            <MessageBarBody className={styles.messageBody}>
              <MessageBarTitle>Results couldn&apos;t be loaded</MessageBarTitle>
              {loadError?.message}
              <ErrorDetails error={loadError} />
            </MessageBarBody>
            <MessageBarActions><Button disabledFocusable={isFetching} onClick={() => refetch()}>Retry</Button></MessageBarActions>
          </MessageBar>
        )}
      </ScreenSection>
    );
  }

  const running = benchmark.status === "running";
  const harnessCredits = benchmark.harness === "githubCopilot";
  const shownMetric: ResultsMetric = harnessCredits ? metric : "time";
  const completeRuns = benchmark.runs.filter((r) => r.status === "complete").length;
  const runCount = benchmark.runs.length;
  const measured = rows.some((r) => r.n > 0);
  const awaiting = rows.reduce((n, r) => n + r.awaitingAgentTime, 0);
  // The progress note is content: a running test is "ready", not stuck at "loading".
  const uiState: UiState = running || measured || awaiting > 0 ? "ready" : "empty";
  const source = DATA_SOURCE_LABEL[benchmark.dataSource];
  const failedCalls = benchmark.prompts.reduce((n, p) => n + p.runs.filter((r) => r.status === "failed" || r.status === "timeout").length, 0);
  const errorCalls = benchmark.prompts.reduce((n, p) => n + p.runs.filter((r) => r.status === "error").length, 0);
  // Calls that reached the agent but whose agent time couldn't be read, and why (e.g. a wrong agent configuration).
  const missing = missingAgentTime(benchmark);
  const configParams = benchmark.appInsightsConfig ? `pagetype=entityrecord&etn=cat_copilotconfiguration&id=${benchmark.appInsightsConfig.configId}` : null;
  const configUrl = configParams ? buildMdaUrl(configParams) : null;

  // Every run of the agent; this run alone until the list has loaded.
  const runs = history.some((b) => b.id === benchmark.id) ? history : [benchmark, ...history];
  const runText = (b: Benchmark) => `${formatDateTime(b.startedOn)} · ${BENCHMARK_STATUS_LABEL[b.status]}`;
  // Wide enough for the longest run's date and status in the user's locale (the date format varies), so nothing is cut.
  const pickerChars = Math.max(...runs.map((b) => runText(b).length)) + 2;
  const query = runQuery?.trim().toLowerCase() ?? "";
  const historyByMonth = runs.filter((b) => !query || runText(b).toLowerCase().includes(query)).reduce<Record<string, Benchmark[]>>((acc, b) => {
    (acc[monthLabel(b.startedOn)] ??= []).push(b);
    return acc;
  }, {});

  return (
    <ScreenSection screenId="benchmark-results" uiState={uiState} label="Run results">
      <PageBreadcrumb onParent={onBack} />
      <div className={styles.headerRow}>
        <div className={styles.heading}>
          <div className={styles.titleRow}>
            <BackButton label={`Back to ${FEATURE_NAME}`} onClick={onBack} />
            <Title2 as="h1" className={styles.title} id={headingId} tabIndex={-1}>{agentName}</Title2>
          </div>
          {/* Where this run's response times come from and when all its prompts were sent; the start time is in the run picker. */}
          <Caption1 className={styles.sources}>
            Evaluated using {source}{benchmark.completedOn ? `. Completed on ${formatDateTime(benchmark.completedOn)}` : ""}
            {benchmark.flowRunUrl && <RunnerFlowRunLink url={benchmark.flowRunUrl} />}
          </Caption1>
        </div>
        <div className={mergeClasses(styles.headerActions, styles.headerActionsNarrow)}>
          {/* The run's start time and status: the title is the agent's name, so the run's status sits with the run. */}
          {/* Searchable like Agent Debugger's conversation picker: opening it clears the field for a search; closing it
              without picking a run keeps the selected one. */}
          <Combobox inlinePopup className={styles.history} aria-label={`Run started ${formatDateTime(benchmark.startedOn)}, ${BENCHMARK_STATUS_LABEL[benchmark.status]}. Other runs for this agent`}
            placeholder="Search by date or status…"
            input={{ size: pickerChars }}
            // Fluent sizes the list to the input; each option also has a check mark and a status badge, so it's sized
            // to its options instead (at least as wide as the input).
            positioning={{ matchTargetSize: undefined }}
            listbox={{ className: styles.historyList, style: { minWidth: `${pickerChars}ch` } }}
            value={runQuery ?? runText(benchmark)}
            selectedOptions={[benchmark.id]}
            onOpenChange={(_, d) => setRunQuery((q) => (d.open ? q ?? "" : null))}
            onChange={(e) => setRunQuery(e.target.value)}
            onOptionSelect={(_, d) => {
              // Typing clears Fluent's selection (no option value): keep searching; the selected run stays.
              if (!d.optionValue) return;
              setRunQuery(null);
              const picked = runs.find((b) => b.id === d.optionValue);
              if (!picked || picked.id === benchmark.id) return;
              // A running test opens its progress dialog over these results; a finished one replaces them.
              if (picked.status === "running") runner.track(picked);
              else onSwitchBenchmark(picked.id);
            }}>
            {Object.keys(historyByMonth).length === 0
              ? <Option key="none" value="" text="" disabled>No run matches “{runQuery?.trim()}”</Option>
              : Object.entries(historyByMonth).map(([month, items]) => (
                <OptionGroup key={month} label={month}>
                  {items.map((b) => (
                    <Option key={b.id} value={b.id} text={runText(b)}>
                      <RunLabel startedOn={b.startedOn} status={b.status} />
                    </Option>
                  ))}
                </OptionGroup>
              ))}
          </Combobox>
          <Button appearance="secondary" icon={<Add20Regular />} onClick={() => onRunAgain(benchmark.agentId)}>Analyze again</Button>
          <Tooltip content="Delete this run" relationship="label" withArrow>
            <Button appearance="subtle" icon={<Delete20Regular />} onClick={() => setConfirmDelete(true)} />
          </Tooltip>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete run?"
        message={`This permanently deletes the ${agentName} run started ${formatDateTime(benchmark.startedOn)} and all its results. Agent configurations are not changed.`}
        confirmText="Delete"
        busy={deleteTests.isPending}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
      {deleteError && (
        <MessageBar intent="error" layout="multiline">
          <MessageBarBody className={styles.messageBody}>
            <MessageBarTitle>The run couldn&apos;t be deleted</MessageBarTitle>
            {deleteError.message}
            <ErrorDetails error={deleteError} />
          </MessageBarBody>
        </MessageBar>
      )}

      {isError && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody className={styles.messageBody}>
            <MessageBarTitle>Results couldn&apos;t be refreshed</MessageBarTitle>
            Showing the last loaded values. {loadError?.message}
            <ErrorDetails error={loadError} />
          </MessageBarBody>
          <MessageBarActions><Button onClick={() => refetch()}>Retry</Button></MessageBarActions>
        </MessageBar>
      )}

      {running ? (
        // Progress is shown in the progress dialog, like a review in progress in the Agent Review Tool.
        <MessageBar intent="info" layout="multiline">
          <MessageBarBody>
            <MessageBarTitle>Run in progress · {testProgress(benchmark).percent}%</MessageBarTitle>
            The results appear here when all {runCount} runs are done. The run continues in Power Automate, so you can leave this page.
          </MessageBarBody>
          <MessageBarActions><Button onClick={() => runner.track(benchmark)}>View progress</Button></MessageBarActions>
        </MessageBar>
      ) : (
        <>
          {benchmark.status === "cancelled" && (
            <MessageBar intent="info">
              <MessageBarBody>
                <MessageBarTitle>Cancelled after {completeRuns} of {runCount} runs</MessageBarTitle>
                Statistics use the measured runs that finished.
              </MessageBarBody>
            </MessageBar>
          )}
          {benchmark.status === "failed" && (
            <MessageBar intent="error">
              <MessageBarBody>
                <MessageBarTitle>Stopped after {completeRuns} of {runCount} runs</MessageBarTitle>
                {benchmark.lastError ? `${benchmark.lastError} ` : "The runner flow couldn't save a run. "}
                The completed runs are shown below. Fix the cause, then analyze the agent again.
              </MessageBarBody>
            </MessageBar>
          )}
          {failedCalls > 0 && (
            <MessageBar intent="warning">
              <MessageBarBody>
                {failedCalls} of {rows.length * runCount} prompt calls failed or timed out. They are shown as Failed or Timeout and left out of the statistics.
              </MessageBarBody>
            </MessageBar>
          )}
          {errorCalls > 0 && (
            <MessageBar intent="error">
              <MessageBarBody>
                <MessageBarTitle>The agent answered with an error</MessageBarTitle>
                {errorCalls} of {rows.length * runCount} prompt calls got an error reply (for example, a revoked connection used by one of the
                agent&apos;s tools). They are shown as Error and left out of the statistics; hover over Error to see the agent&apos;s error code.
              </MessageBarBody>
            </MessageBar>
          )}

          {missing.count > 0 && (
            <MessageBar intent={missing.appInsightsQueryFailed ? "error" : "warning"} layout="multiline">
              <MessageBarBody className={styles.messageBody}>
                <MessageBarTitle>{missing.appInsightsQueryFailed ? "Agent time couldn't be read from Application Insights" : "Agent time not available"}</MessageBarTitle>
                Agent time could not be calculated for {missingCallsPhrase(missing)}, so {missing.count === 1 ? "it is" : "they are"} shown
                as <strong>n/a</strong> and excluded from the statistics.{" "}
                {missing.appInsightsQueryFailed
                  ? "The Application Insights query failed: the agent configuration's tenant ID, client ID or secret is wrong, or its app registration can't read the Application Insights resource. Correct the configuration, then analyze again."
                  : missing.appInsightsNoData
                    ? (
                      <>
                        No corresponding events were found in Application Insights. Verify that the agent has a valid{" "}
                        <Link inline href={APP_INSIGHTS_CONNECTION_DOCS} target="_blank" rel="noopener noreferrer">
                          Application Insights connection string<span className={styles.srOnly}> (opens in a new tab)</span>
                        </Link>{" "}
                        configured.
                      </>
                    )
                    : missing.reason ? `Reason: ${missing.reason}` : ""}
              </MessageBarBody>
              {missing.appInsightsQueryFailed && configUrl && (
                <MessageBarActions>
                  <Link href={configUrl} target="_blank" rel="noopener noreferrer">Open the agent configuration<span className={styles.srOnly}> (opens in a new tab)</span></Link>
                </MessageBarActions>
              )}
            </MessageBar>
          )}

          {awaiting > 0 && (
            <MessageBar intent="info">
              <MessageBarBody>
                <MessageBarTitle>Waiting for response times</MessageBarTitle>
                {awaiting} prompt call{awaiting === 1 ? "" : "s"} still {awaiting === 1 ? "needs" : "need"} a response time. They&apos;re read{" "}
                {benchmark.dataSource === "appInsights" ? "5–20" : "30–45"} minutes after the last prompt; statistics appear once they arrive.
                {benchmark.dataSource === "appInsights" ? " If any stays n/a, check the Application Insights configuration." : ""}
              </MessageBarBody>
            </MessageBar>
          )}

          {/* Only when nothing explains it already (still waiting, or agent time not available). */}
          {!measured && awaiting === 0 && missing.count === 0 && (
            <MessageBar intent="info">
              <MessageBarBody>No runs have an agent time yet, so there are no statistics.</MessageBarBody>
            </MessageBar>
          )}

          <RunsChart benchmark={benchmark} metric={shownMetric} onMetricChange={harnessCredits ? setMetric : undefined} />

          <RunsTable
            benchmark={benchmark}
            metric={shownMetric}
            actions={
              // Standard secondary buttons, like Analyze again; Compare opens Compare runs as a full-page state of these results.
              <>
                <Button appearance="secondary" icon={<BranchCompare20Regular />} onClick={onCompare}
                  disabledFocusable={!benchmark.prompts.some((p) => canCompareRuns(p.runs))}>Compare</Button>
                <Button appearance="secondary" icon={<ArrowDownload20Regular />} onClick={() => downloadBenchmarkCsv(benchmark)}>Export CSV</Button>
              </>
            }
          />

        </>
      )}
    </ScreenSection>
  );
}
