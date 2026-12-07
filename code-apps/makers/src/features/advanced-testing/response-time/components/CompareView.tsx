import { useState } from "react";
import { Button, Caption1, Card, MessageBar, MessageBarActions, MessageBarBody, MessageBarTitle, Spinner, Title2, makeStyles, tokens } from "@fluentui/react-components";
import { useAgentLiveDetails, useBenchmark } from "../hooks/useResponseTime";
import { canCompareRuns, defaultCompareRuns } from "../utils/compareRuns";
import { computePromptStats, formatDateTime } from "../utils/responseTimeStats";
import type { Benchmark } from "../models/types";
import { FEATURE_NAME } from "../models/types";
import { CompareRunsView } from "./CompareRunsView";
import { BackButton, ErrorDetails, PageBreadcrumb, ScreenSection } from "./shared";
import { NARROW_MEDIA } from "../hooks/useMediaQuery";

const useStyles = makeStyles({
  heading: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS, minWidth: 0 },
  titleRow: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  title: { margin: 0 },
  // Lined up with the title, after the back button (as on the results page).
  subtitle: { color: tokens.colorNeutralForeground3, paddingLeft: `calc(32px + ${tokens.spacingHorizontalS})` },
  card: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, padding: tokens.spacingHorizontalL, [NARROW_MEDIA]: { padding: tokens.spacingHorizontalM } },
  messageBody: { minWidth: 0, overflowWrap: "anywhere" },
});

interface CompareViewProps {
  benchmarkId: string;
  /** Back to this run's results (back arrow and the agent's crumb). */
  onBackToResults: () => void;
  /** Back to the agents (the Response Analyzer crumb). */
  onBackToAgents: () => void;
}

/** The prompt that varies most (highest CV) among those with at least two comparable runs, so Compare opens on it. */
function defaultPrompt(benchmark: Benchmark): number | null {
  const candidates = benchmark.prompts.filter((p) => canCompareRuns(p.runs));
  if (candidates.length === 0) return null;
  return candidates.reduce((best, p) => ((computePromptStats(p.runs).cv ?? -1) > (computePromptStats(best.runs).cv ?? -1) ? p : best)).index;
}

/**
 * Compare runs, a full-page state of a run's results: pick a prompt and up to 3 of its runs and see their execution
 * flows side by side, each with its Agent Debugger link. The breadcrumb leads back to the results and the agents.
 */
export function CompareView({ benchmarkId, onBackToResults, onBackToAgents }: CompareViewProps) {
  const styles = useStyles();
  const { data: benchmark, isLoading, isError, error, isFetching, refetch } = useBenchmark(benchmarkId);
  const { data: live } = useAgentLiveDetails(benchmark?.environmentUrl ? [{ agentId: benchmark.agentId, environmentUrl: benchmark.environmentUrl }] : []);
  const agentName = (benchmark && live?.names[benchmark.agentId]) || benchmark?.agentName || "Results";
  const [chosen, setChosen] = useState<{ promptIndex: number; runs: number[] } | null>(null);
  const breadcrumb = <PageBreadcrumb onParent={onBackToAgents} trail={[{ label: agentName, onClick: onBackToResults }]} current="Compare runs" />;

  if (isLoading) {
    return (
      <ScreenSection screenId="benchmark-compare" uiState="loading" label="Compare runs">
        {breadcrumb}
        <Spinner label="Loading results" />
      </ScreenSection>
    );
  }
  if (!benchmark) {
    // Read, but not found (deleted, e.g. in another tab): nothing to retry.
    const missing = benchmark === null && !isError;
    return (
      <ScreenSection screenId="benchmark-compare" uiState={missing ? "empty" : "error"} label="Compare runs">
        {breadcrumb}
        {missing ? (
          <MessageBar intent="info">
            <MessageBarBody>This run doesn&apos;t exist any more. It may have been deleted.</MessageBarBody>
            <MessageBarActions><Button onClick={onBackToAgents}>Back to {FEATURE_NAME}</Button></MessageBarActions>
          </MessageBar>
        ) : (
          <MessageBar intent="error" layout="multiline">
            <MessageBarBody className={styles.messageBody}>
              <MessageBarTitle>Results couldn&apos;t be loaded</MessageBarTitle>
              {error?.message}
              <ErrorDetails error={error} />
            </MessageBarBody>
            <MessageBarActions><Button disabledFocusable={isFetching} onClick={() => refetch()}>Retry</Button></MessageBarActions>
          </MessageBar>
        )}
      </ScreenSection>
    );
  }

  const promptIndex = chosen?.promptIndex ?? defaultPrompt(benchmark);
  const prompt = promptIndex === null ? undefined : benchmark.prompts.find((p) => p.index === promptIndex);
  const header = (
    <div className={styles.heading}>
      <div className={styles.titleRow}>
        <BackButton label="Back to results" onClick={onBackToResults} />
        <Title2 as="h1" className={styles.title}>Compare runs</Title2>
      </div>
      <Caption1 className={styles.subtitle}>{agentName} · run started {formatDateTime(benchmark.startedOn)}</Caption1>
    </div>
  );

  return (
    <ScreenSection screenId="benchmark-compare" uiState={prompt ? "ready" : "empty"} label="Compare runs">
      {breadcrumb}
      {header}
      {prompt ? (
        <Card className={styles.card}>
          <CompareRunsView benchmark={benchmark} prompt={prompt}
            onPromptChange={(index) => {
              const next = benchmark.prompts.find((p) => p.index === index);
              if (next) setChosen({ promptIndex: index, runs: defaultCompareRuns(next.runs) });
            }}
            selected={chosen?.promptIndex === prompt.index ? chosen.runs : defaultCompareRuns(prompt.runs)}
            onSelect={(runs) => setChosen({ promptIndex: prompt.index, runs })} />
        </Card>
      ) : (
        <MessageBar intent="info">
          <MessageBarBody>No prompt has two runs that reached the agent yet, so there is nothing to compare.</MessageBarBody>
        </MessageBar>
      )}
    </ScreenSection>
  );
}
