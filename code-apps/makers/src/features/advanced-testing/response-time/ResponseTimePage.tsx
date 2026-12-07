/**
 * Advanced Testing › Response Analyzer (/advanced-testing/response-analyzer).
 * A test sends the same prompts to an agent in a number of runs (Settings: Runs per test, 9 by default), 1 minute apart,
 * and reports per-prompt mean, SD and coefficient of variation of the agent's response time (all runs, Run000 included).
 *
 * The page uses Model Assessment's theme, background and page frame so both Advanced Testing pages look the same.
 */
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { AriaLiveAnnouncer, FluentProvider, makeStyles, tokens } from "@fluentui/react-components";
import { responseAnalyzerTheme } from "./theme";
import { copilotStudioReviewLightTheme } from "../../agent-review-tool/agents-experience/components/copilotStudioReviewTheme";
import { useFeatureTelemetry } from "../../../shared/hooks/useFeatureTelemetry";
import { USES_SAMPLE_DATA } from "./services";
import { AgentsView } from "./components/AgentsView";
import { CompareView } from "./components/CompareView";
import { NewTestView } from "./components/NewTestView";
import { ResultsView } from "./components/ResultsView";
import { SampleDataBanner } from "./components/shared";
import { FEATURE_NAME } from "./models/types";
import { NARROW_MEDIA } from "./hooks/useMediaQuery";
import type { Benchmark } from "./models/types";
import { OPEN_TEST_STATE, useResponseAnalyzerRunner } from "./context/responseAnalyzerRunnerContext";

type View =
  | { kind: "list" }
  | { kind: "new"; agentId?: string }
  | { kind: "results"; benchmarkId: string }
  // Compare runs: a full-page state of the results, with a breadcrumb back to them.
  | { kind: "compare"; benchmarkId: string };

// Same values as ModelAssessmentPage (provider + page).
const useStyles = makeStyles({
  provider: { width: "100%", minHeight: "100vh" },
  page: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100vh",
    maxWidth: "1280px",
    width: "100%",
    marginLeft: "auto",
    marginRight: "auto",
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalXXL,
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
    gap: tokens.spacingVerticalL,
    boxSizing: "border-box",
    [NARROW_MEDIA]: { paddingLeft: tokens.spacingHorizontalM, paddingRight: tokens.spacingHorizontalM, paddingTop: tokens.spacingVerticalS },
  },
});

export default function ResponseTimePage() {
  useFeatureTelemetry("response-analyzer", FEATURE_NAME);
  const styles = useStyles();
  const runner = useResponseAnalyzerRunner();
  const location = useLocation();
  const [view, setView] = useState<View>({ kind: "list" });
  const rootRef = useRef<HTMLDivElement>(null);
  const focusViewOnChange = useRef(false);

  // "View results" in the progress dialog or badge navigates here with the test id; open it once per navigation.
  const requestedTestId = (location.state as Record<string, unknown> | null)?.[OPEN_TEST_STATE];
  const [handledNavigation, setHandledNavigation] = useState<string | null>(null);
  if (typeof requestedTestId === "string" && handledNavigation !== location.key) {
    setHandledNavigation(location.key);
    setView({ kind: "results", benchmarkId: requestedTestId });
  }

  // After navigating between views, move focus to the new view so keyboard and screen reader users aren't left on <body>.
  useEffect(() => {
    if (!focusViewOnChange.current) return;
    focusViewOnChange.current = false;
    rootRef.current?.querySelector<HTMLElement>("[data-screen-id]")?.focus();
  }, [view]);

  const go = (next: View) => {
    focusViewOnChange.current = true;
    setView(next);
  };
  const toList = () => go({ kind: "list" });
  const toResults = (benchmarkId: string) => go({ kind: "results", benchmarkId });
  const toNew = (agentId?: string) => go({ kind: "new", agentId });
  const toCompare = (benchmarkId: string) => go({ kind: "compare", benchmarkId });
  // Like the Agent Review Tool: progress opens in a dialog over the Analyze page (which stays open) and can continue in the background.
  const onStarted = (test: Benchmark) => runner.track(test);

  return (
    <AriaLiveAnnouncer>
      <FluentProvider theme={responseAnalyzerTheme} style={{ backgroundColor: "transparent" }}>
        <div
          className={styles.provider}
          // Same background as Model Assessment (gradient endpoint pinned to the review theme, as there).
          style={{ background: `linear-gradient(160deg, ${tokens.colorNeutralBackground2} 0%, ${copilotStudioReviewLightTheme.colorBrandBackground2} 100%)` }}
        >
          {/* The app layout owns <main>; this is the page frame inside it. */}
          <div className={styles.page} ref={rootRef} style={runner.badgesHeight ? { paddingBottom: `${runner.badgesHeight}px` } : undefined}>
            {USES_SAMPLE_DATA && <SampleDataBanner />}
            {view.kind === "list" && <AgentsView onAnalyze={toNew} onOpenResults={toResults} />}
            {view.kind === "new" && <NewTestView agentId={view.agentId} onCancel={toList} onStarted={onStarted} />}
            {view.kind === "results" && (
              <ResultsView key={view.benchmarkId} benchmarkId={view.benchmarkId} onBack={toList} onSwitchBenchmark={toResults} onRunAgain={toNew}
                onCompare={() => toCompare(view.benchmarkId)} />
            )}
            {view.kind === "compare" && (
              <CompareView key={view.benchmarkId} benchmarkId={view.benchmarkId} onBackToResults={() => toResults(view.benchmarkId)} onBackToAgents={toList} />
            )}
          </div>
        </div>
      </FluentProvider>
    </AriaLiveAnnouncer>
  );
}
