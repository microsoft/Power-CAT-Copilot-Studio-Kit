/**
 * Follows started Response Analyzer tests across the whole app, like the Agent Review Tool's review runners: a
 * progress dialog with **Continue in background**, then one badge per test at the bottom right — **View progress**
 * while it runs (reopens the dialog), **View results** once it has finished. Several tests can be followed at once,
 * some running and some finished. Mounted above the routes in App.tsx so leaving the page keeps them. The tests run in
 * Power Automate; this only polls them. The followed tests are kept for the browser session.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button, FluentProvider, Spinner, Text, makeStyles, shorthands, tokens, useRestoreFocusTarget,
} from "@fluentui/react-components";
import { NARROW_MEDIA } from "../hooks/useMediaQuery";
import { CheckmarkCircleFilled, DismissRegular, ErrorCircleFilled } from "@fluentui/react-icons";
import { responseAnalyzerReviewTheme } from "../theme";
import { TestProgressDialog } from "../components/TestProgressDialog";
import { useCornerOccupiedHeight } from "../hooks/useCornerOccupiedHeight";
import { responseTimeKeys, useBenchmarksById, useCancelBenchmark, useSimulateNextRun } from "../hooks/useResponseTime";
import type { Benchmark } from "../models/types";
import { FEATURE_PATH } from "../models/types";
import { USES_SAMPLE_DATA } from "../services";
import { OPEN_TEST_STATE, ResponseAnalyzerRunnerContext } from "./responseAnalyzerRunnerContext";
import type { ResponseAnalyzerRunnerValue } from "./responseAnalyzerRunnerContext";

const STORAGE_KEY = "copilotStudioKit.responseAnalyzer.followedTests";
/** Most tests followed at once; when another starts, the oldest finished one (else the oldest) is dropped. */
const MAX_FOLLOWED = 5;
/** A "Run complete" badge disappears after this long (or when View results is selected, whichever is first). */
const COMPLETED_BADGE_MS = 20_000;

type Followed = { id: string; agentName: string };
type Item = Followed & { test: Benchmark | undefined; finished: boolean };

function readFollowed(): Followed[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(value)
      ? value.filter((f): f is Followed => typeof f?.id === "string" && typeof f?.agentName === "string").slice(0, MAX_FOLLOWED)
      : [];
  } catch {
    return [];
  }
}

function writeFollowed(value: Followed[]) {
  try {
    if (value.length) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (privacy settings); following then lasts until the page reloads.
  }
}

const isRunning = (t: Benchmark) => t.status === "running";
const outcomeLabel = (t: Benchmark | undefined) =>
  t?.status === "completed" ? "Run complete" : t?.status === "cancelled" ? "Run cancelled" : "Run failed";

/** Index of the test to drop when over the limit: the oldest finished one, else the oldest (never the newest). */
function dropIndex(list: Followed[], isFinished: (id: string) => boolean): number {
  for (let i = list.length - 1; i > 0; i--) if (isFinished(list[i].id)) return i;
  return list.length - 1;
}

/** Gap between the corner and the badges, and between our badges and other badges below them. */
const CORNER_OFFSET = 24;
const BADGE_GAP = 8;

// Same look as the Agent Review Tool's ReviewBackgroundBadge, stacked in one column so any number of tests fit. When
// other badges (Agent Review Tool reviews) are in the corner, the column moves up above them.
const useStyles = makeStyles({
  stack: {
    position: "fixed",
    right: "24px",
    bottom: "24px",
    zIndex: 900,
    display: "flex",
    flexDirection: "column",
    // One width for all badges, with their buttons lined up on the right.
    alignItems: "stretch",
    maxWidth: "380px",
    gap: tokens.spacingVerticalS,
    backgroundColor: "transparent",
    // Only the badges take clicks; the space around them stays usable.
    pointerEvents: "none",
    [NARROW_MEDIA]: { left: "12px", right: "12px", bottom: "12px", maxWidth: "none" },
  },
  badge: {
    pointerEvents: "auto",
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    ...shorthands.padding(tokens.spacingVerticalS, tokens.spacingHorizontalM),
    ...shorthands.borderRadius(tokens.borderRadiusLarge),
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke1),
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow16,
    maxWidth: "380px",
    boxSizing: "border-box",
    [NARROW_MEDIA]: { maxWidth: "none" },
  },
  label: { flexShrink: 0 },
  name: { flex: "1 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: tokens.colorNeutralForeground2 },
  done: { color: tokens.colorPaletteGreenForeground1, flexShrink: 0 },
  stopped: { color: tokens.colorPaletteRedForeground1, flexShrink: 0 },
  visuallyHidden: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap" },
});

export function ResponseAnalyzerRunnerProvider({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const backgroundFocusTarget = useRestoreFocusTarget();
  const [followed, setFollowed] = useState<Followed[]>(readFollowed);
  const [watchingId, setWatchingId] = useState<string | null>(null);
  const polled = useBenchmarksById(followed.map((f) => f.id));
  const cancel = useCancelBenchmark();
  const simulate = useSimulateNextRun();

  // A test read back as null no longer exists (deleted, or sample data after a reload) and is no longer shown.
  const items: Item[] = followed.flatMap((f, i) => {
    const data = polled[i]?.data;
    if (data === null) return [];
    const test = data && data.id === f.id ? data : undefined;
    return [{ ...f, test, finished: Boolean(test && !isRunning(test)) }];
  });
  const visibleIds = items.map((i) => i.id).join(",");
  const finishedIds = items.filter((i) => i.finished).map((i) => i.id).join(",");

  useEffect(() => {
    const visible = new Set(visibleIds.split(","));
    writeFollowed(followed.filter((f) => visible.has(f.id)));
  }, [followed, visibleIds]);

  // The grid and results read the tests list; refresh it whenever another followed test ends.
  useEffect(() => {
    if (finishedIds) void queryClient.invalidateQueries({ queryKey: responseTimeKeys.benchmarks() });
  }, [finishedIds, queryClient]);

  const track = useCallback((started: Benchmark) => {
    // A just-started test seeds its query; an open test keeps the newer data it may already have.
    if (!queryClient.getQueryData(responseTimeKeys.benchmark(started.id))) queryClient.setQueryData(responseTimeKeys.benchmark(started.id), started);
    const isFinished = (id: string) => {
      const t = queryClient.getQueryData<Benchmark | null>(responseTimeKeys.benchmark(id));
      return !t || !isRunning(t);
    };
    setFollowed((prev) => {
      const next = [{ id: started.id, agentName: started.agentName }, ...prev.filter((f) => f.id !== started.id)];
      while (next.length > MAX_FOLLOWED) next.splice(dropIndex(next, isFinished), 1);
      return next;
    });
    setWatchingId(started.id);
  }, [queryClient]);

  const stopFollowing = (id: string) => {
    setFollowed((prev) => prev.filter((f) => f.id !== id));
    setWatchingId((prev) => (prev === id ? null : prev));
  };

  const viewResults = (id: string) => {
    stopFollowing(id);
    navigate(`/advanced-testing/${FEATURE_PATH}`, { state: { [OPEN_TEST_STATE]: id } });
  };

  const watched = items.find((i) => i.id === watchingId);
  // Newest test nearest the corner.
  const badges = items.filter((i) => i.id !== watched?.id).reverse();
  const stackRef = useRef<HTMLDivElement>(null);
  const occupied = useCornerOccupiedHeight(badges.length > 0, stackRef);
  const stackBottom = occupied > 0 ? occupied + BADGE_GAP : CORNER_OFFSET;
  // Badge (about 44 px) plus the gap, above the stack's bottom offset.
  const badgesHeight = badges.length ? stackBottom + badges.length * 52 : 0;

  // Completed runs' badges close themselves 20 s after they appear; cancelled and failed ones stay until dismissed.
  const completedBadgeIds = badges.filter((i) => i.test?.status === "completed").map((i) => i.id).join(",");
  const dismissTimers = useRef(new Map<string, number>());
  useEffect(() => {
    const ids = new Set(completedBadgeIds ? completedBadgeIds.split(",") : []);
    const timers = dismissTimers.current;
    for (const [id, timer] of timers) {
      if (!ids.has(id)) { window.clearTimeout(timer); timers.delete(id); }
    }
    for (const id of ids) {
      if (timers.has(id)) continue;
      timers.set(id, window.setTimeout(() => {
        timers.delete(id);
        setFollowed((prev) => prev.filter((f) => f.id !== id));
      }, COMPLETED_BADGE_MS));
    }
  }, [completedBadgeIds]);
  useEffect(() => () => { for (const timer of dismissTimers.current.values()) window.clearTimeout(timer); }, []);
  const value = useMemo<ResponseAnalyzerRunnerValue>(() => ({ track, badgesHeight }), [track, badgesHeight]);
  const announcement = badges.map((i) => (i.finished ? `${outcomeLabel(i.test)} for ${i.agentName}.` : `Analyzing ${i.agentName}.`)).join(" ");

  return (
    <ResponseAnalyzerRunnerContext.Provider value={value}>
      {children}

      <div className={styles.visuallyHidden} role="status" aria-live="polite" aria-atomic="true">{announcement}</div>

      {watched && (
        <FluentProvider theme={responseAnalyzerReviewTheme} style={{ display: "contents" }}>
          <TestProgressDialog
            key={watched.id}
            open
            agentName={watched.agentName}
            test={watched.test}
            onContinueInBackground={() => setWatchingId(null)}
            onCancelTest={() => cancel.mutate(watched.id)}
            cancelling={cancel.isPending && cancel.variables === watched.id}
            cancelError={cancel.isError && cancel.variables === watched.id ? cancel.error.message : undefined}
            onViewResults={() => viewResults(watched.id)}
            // A finished test closed without opening its results stays as an "Analysis ready" badge until dismissed.
            onClose={() => setWatchingId(null)}
            onSimulate={USES_SAMPLE_DATA ? () => simulate.mutate(watched.id) : undefined}
            simulating={simulate.isPending}
          />
        </FluentProvider>
      )}

      {badges.length > 0 && (
        <FluentProvider ref={stackRef} theme={responseAnalyzerReviewTheme} className={styles.stack} style={{ bottom: `${stackBottom}px` }}>
          {badges.map((item) => (
            <div key={item.id} className={styles.badge}>
              {item.finished ? (
                <>
                  {item.test?.status === "completed"
                    ? <CheckmarkCircleFilled className={styles.done} aria-hidden />
                    : <ErrorCircleFilled className={styles.stopped} aria-hidden />}
                  <Text size={200} weight="semibold" className={styles.label}>{outcomeLabel(item.test)}</Text>
                  <Text size={200} className={styles.name} title={item.agentName}>{item.agentName}</Text>
                  <Button {...backgroundFocusTarget} size="small" appearance="subtle" aria-label={`View results for ${item.agentName}`}
                    onClick={() => viewResults(item.id)}>
                    View results
                  </Button>
                  <Button size="small" appearance="subtle" icon={<DismissRegular />} aria-label={`Dismiss ${item.agentName}`}
                    onClick={() => stopFollowing(item.id)} />
                </>
              ) : (
                <>
                  <Spinner size="tiny" aria-label="Run in progress" />
                  <Text size={200} weight="semibold" className={styles.label}>Analyzing</Text>
                  <Text size={200} className={styles.name} title={item.agentName}>{item.agentName}</Text>
                  <Button {...backgroundFocusTarget} size="small" appearance="subtle" aria-label={`View progress for ${item.agentName}`}
                    onClick={() => setWatchingId(item.id)}>
                    View progress
                  </Button>
                </>
              )}
            </div>
          ))}
        </FluentProvider>
      )}
    </ResponseAnalyzerRunnerContext.Provider>
  );
}
