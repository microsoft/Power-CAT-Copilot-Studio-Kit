import { useEffect, useRef, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  ProgressBar,
  Text,
  makeStyles,
  tokens,
  useRestoreFocusSource,
} from "@fluentui/react-components";
import { CheckmarkCircle24Filled, DataUsage24Regular, DismissCircle24Filled, Play20Regular } from "@fluentui/react-icons";
import { ReviewProgressStages } from "../../../agent-review-tool/components/dialogs/ReviewProgressStages";
import { ReviewWaitFooter } from "../../../agent-review-tool/components/dialogs/ReviewWaitFooter";
import type { ProgressStage } from "../../../agent-review-tool/hooks/useReviewMutation";
import type { Benchmark } from "../models/types";
import { useKeepNavInPlace } from "../hooks/useKeepNavInPlace";
import { cancelSummary, progressSteps, runScopeSummary, testProgress } from "../utils/testProgress";
import { TruncatedText } from "./shared";

// Same size and layout as the Agent Review Tool's ReviewProgressDialog.
const useStyles = makeStyles({
  surface: { width: "480px", maxWidth: "calc(100vw - 32px)", boxSizing: "border-box" },
  body: { gap: tokens.spacingVerticalNone },
  // minWidth 0: a long agent name ends with "…" (and a tooltip) instead of widening the dialog.
  titleRow: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, minWidth: 0 },
  titleIcon: { fontSize: "24px", color: tokens.colorBrandForeground1, flexShrink: 0 },
  done: { fontSize: "24px", color: tokens.colorPaletteGreenForeground1, flexShrink: 0 },
  stopped: { fontSize: "24px", color: tokens.colorPaletteRedForeground1, flexShrink: 0 },
  content: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, paddingTop: tokens.spacingVerticalXS },
  progressRow: { display: "flex", alignItems: "center", gap: "10px" },
  progressBar: { flex: 1 },
  percent: { flexShrink: 0, minWidth: "36px", textAlign: "right", fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground2 },
  note: { color: tokens.colorNeutralForeground3 },
  actionButton: { whiteSpace: "nowrap" },
  confirmText: { margin: 0, paddingTop: tokens.spacingVerticalXS },
  actions: { paddingTop: tokens.spacingVerticalL },
  visuallyHidden: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap" },
});

const STATE_TO_STATUS = { done: "completed", active: "active", pending: "pending" } as const;

/** The test's steps in the Agent Review Tool's stage format; a stopped test marks its current step as failed. */
function toStages(test: Benchmark, now: number): ProgressStage[] {
  const p = testProgress(test, now);
  return progressSteps(test, p).map((s) => {
    let status: ProgressStage["status"] = STATE_TO_STATUS[s.state];
    if (test.status === "completed") status = "completed";
    else if ((test.status === "failed" || test.status === "cancelled") && status === "active") status = "error";
    return { stageName: s.title, progress: p.percent, status, detail: status === "active" ? s.status ?? s.desc : undefined };
  });
}

/** Current time, ticking every 5 s while `active`, so the wait between runs ends on time even without new data. */
function useClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

interface TestProgressDialogProps {
  open: boolean;
  agentName: string;
  /** Undefined until the new test has been read back. */
  test: Benchmark | undefined;
  onContinueInBackground: () => void;
  onCancelTest: () => void;
  cancelling: boolean;
  /** Why Cancel run failed, if it did. */
  cancelError?: string;
  onViewResults: () => void;
  onClose: () => void;
  /** Sample data only: completes the current run. */
  onSimulate?: () => void;
  simulating?: boolean;
}

/**
 * Progress of a Response Analyzer test, laid out like the Agent Review Tool's review progress dialog: progress bar,
 * steps, and **Continue in background** (the test runs in Power Automate, so closing the dialog doesn't stop it).
 * When the test ends the dialog says so and offers its results.
 */
export function TestProgressDialog({
  open, agentName, test, onContinueInBackground, onCancelTest, cancelling, cancelError, onViewResults, onClose, onSimulate, simulating,
}: TestProgressDialogProps) {
  const styles = useStyles();
  const restoreFocusSource = useRestoreFocusSource();
  useKeepNavInPlace(open);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const running = !test || test.status === "running";
  const now = useClock(running && open);
  const p = test ? testProgress(test, now) : null;
  const percent = test?.status === "completed" ? 100 : p?.percent ?? 0;
  const stages = test ? toStages(test, now) : [];
  const activeStage = stages.find((s) => s.status === "active");

  const title = running
    ? `Analyzing ${agentName}`
    : test?.status === "completed" ? `Run complete for ${agentName}`
      : test?.status === "cancelled" ? `Run cancelled for ${agentName}` : `Run failed for ${agentName}`;
  const icon = running
    ? <DataUsage24Regular className={styles.titleIcon} aria-hidden />
    : test?.status === "completed" ? <CheckmarkCircle24Filled className={styles.done} aria-hidden /> : <DismissCircle24Filled className={styles.stopped} aria-hidden />;
  const announcement = running ? [activeStage?.stageName, activeStage?.detail].filter(Boolean).join(", ") : title;
  // Cancel is confirmed inside this dialog (no dialog on top of a dialog); focus follows the swapped actions.
  const confirming = confirmCancel && running && Boolean(test);
  const keepRunningRef = useRef<HTMLButtonElement>(null);
  const cancelRunRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) keepRunningRef.current?.focus();
    else if (wasConfirming.current) cancelRunRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  return (
    <Dialog open={open} modalType={running ? "alert" : "modal"} onOpenChange={(_, d) => { if (!running && !d.open) onClose(); }}>
      <DialogSurface className={styles.surface} {...restoreFocusSource}>
        <DialogBody className={styles.body}>
          <DialogTitle>
            {confirming ? "Cancel this run?" : <div className={styles.titleRow}>{icon}<TruncatedText text={title} /></div>}
          </DialogTitle>
          <DialogContent>
            {confirming && test ? (
              <Text as="p" block className={styles.confirmText}>{cancelSummary(test)}</Text>
            ) : (
            <div className={styles.content}>
              <div className={styles.visuallyHidden} aria-live="polite" aria-atomic="true">{announcement}</div>
              <div className={styles.progressRow}>
                <ProgressBar className={styles.progressBar} value={test ? percent / 100 : undefined}
                  color={!running && test?.status !== "completed" ? "error" : undefined}
                  aria-label={`Analyzing ${agentName}${activeStage ? `: ${activeStage.stageName}` : ""}`} aria-valuetext={`${percent}%`} />
                <span className={styles.percent}>{percent}%</span>
              </div>
              {test ? <ReviewProgressStages stages={stages} /> : <Text size={200} className={styles.note}>Initializing the run</Text>}
              {test && p && (
                // Scope and time left, like the Agent Review Tool's footer; hidden when the run failed or was cancelled.
                <ReviewWaitFooter scopeSummary={runScopeSummary(test)} failed={test.status === "failed" || test.status === "cancelled"} />
              )}
              {cancelError && running && (
                <MessageBar intent="error">
                  <MessageBarBody><MessageBarTitle>The run couldn&apos;t be cancelled</MessageBarTitle>{cancelError}</MessageBarBody>
                </MessageBar>
              )}
            </div>
            )}
          </DialogContent>
          <DialogActions className={styles.actions}>
            {confirming ? (
              <>
                <Button className={styles.actionButton} appearance="primary" onClick={() => { setConfirmCancel(false); onCancelTest(); }}>Cancel run</Button>
                <Button ref={keepRunningRef} className={styles.actionButton} appearance="secondary" onClick={() => setConfirmCancel(false)}>Keep running</Button>
              </>
            ) : running ? (
              <>
                {onSimulate && test && (
                  <Button className={styles.actionButton} appearance="subtle" icon={<Play20Regular />} disabled={simulating} onClick={onSimulate}>
                    Simulate next run
                  </Button>
                )}
                <Button ref={cancelRunRef} className={styles.actionButton} appearance="secondary" disabled={!test || cancelling} onClick={() => setConfirmCancel(true)}>
                  {cancelling ? "Cancelling" : "Cancel run"}
                </Button>
                {/* Secondary like the Agent Review Tool: leaving is an escape hatch, not the recommended action. */}
                <Button className={styles.actionButton} appearance="secondary" onClick={onContinueInBackground}>Continue in background</Button>
              </>
            ) : (
              <>
                <Button className={styles.actionButton} appearance="primary" onClick={onViewResults}>View results</Button>
                <Button className={styles.actionButton} appearance="secondary" onClick={onClose}>Close</Button>
              </>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
