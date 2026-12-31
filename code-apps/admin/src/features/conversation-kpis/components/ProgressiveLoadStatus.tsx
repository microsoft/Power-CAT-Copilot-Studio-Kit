import React from "react";
import {
  Badge,
  Button,
  MessageBarTitle,
  Caption1,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  ProgressBar,
  Spinner,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { DismissCircleRegular } from "@fluentui/react-icons";
import type { ProgressiveLoadState } from "../hooks/useProgressiveRows";
import type { DateFilter } from "../contracts/types";

const useStyles = makeStyles({
  container: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
    width: "100%",
  },
  messageBar: {
    marginBottom: tokens.spacingVerticalM,
  },
  statusRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    flexWrap: "wrap",
  },
  statusDetails: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXXS,
    flex: "1 1 280px",
  },
  statusText: {
    color: tokens.colorNeutralForeground2,
  },
  actionRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: tokens.spacingHorizontalS,
    flexWrap: "wrap",
    marginLeft: "auto",
    whiteSpace: "nowrap",
  },
});

export interface ProgressiveLoadStatusProps {
  progress: ProgressiveLoadState;
  isCustomRange: boolean;
  /** The full date range the user selected; shown alongside the loaded part. */
  selectedRange?: DateFilter;
  /**
   * `tabs` means the Summary is ready and the remaining tabs' data is being
   * prepared in the background. Defaults to `summary`.
   */
  phase?: "summary" | "tabs" | "complete";
}

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Announces and visualizes progressive date-range loading milestones. */
const ProgressiveLoadStatus: React.FC<ProgressiveLoadStatusProps> = ({
  progress,
  isCustomRange,
  selectedRange,
  phase = "summary",
}) => {
  const styles = useStyles();
  const isTabsPhase = phase === "tabs";

  if (progress.error) {
    const message = isTabsPhase
      ? "Some data for the other tabs could not be loaded. Summary results remain available."
      : progress.loadedDays > 0
        ? `Showing ${progress.loadedDays} of ${progress.totalDays} days. Earlier data could not be loaded.`
        : "Conversation KPI data could not be loaded.";
    return (
      <MessageBar
        className={styles.messageBar}
        intent="warning"
        politeness="polite"
      >
        <MessageBarBody>{message}</MessageBarBody>
        <MessageBarActions>
          <Button appearance="transparent" onClick={progress.retry}>
            Retry
          </Button>
        </MessageBarActions>
      </MessageBar>
    );
  }

  if (progress.isCancelled) {
    const message = isTabsPhase
      ? "Background loading stopped. Summary results remain available; other tabs load when opened."
      : progress.loadedDays > 0
        ? `Loading stopped. Showing the latest ${progress.loadedDays} of ${progress.totalDays} days.`
        : "Loading stopped before conversation KPI data was received.";
    return (
      <MessageBar
        className={styles.messageBar}
        intent="warning"
        politeness="polite"
      >
        <MessageBarBody>{message}</MessageBarBody>
      </MessageBar>
    );
  }

  if (progress.isComplete && !progress.isUpdating) return null;

  let status = "Loading the latest data…";
  let title = "Loading conversation KPI data";
  if (isTabsPhase) {
    title = "Preparing the other tabs";
    status =
      "Summary is ready. Loading Conversations, Topics, Tools, and the remaining tabs in the background…";
  } else if (progress.isUpdating) {
    status = "Updating data for the selected filters…";
    title = "Updating conversation KPI data";
  } else if (progress.loadedDays > 0 && progress.loadedRange) {
    const loaded = `${formatDate(progress.loadedRange.startDate)}–${formatDate(
      progress.loadedRange.endDate,
    )}`;
    if (progress.loadedDays >= progress.totalDays) {
      title = "Finishing the Summary";
      status = isCustomRange
        ? `KPI cards show the full selected range (${loaded}). Finishing the remaining Summary sections…`
        : `KPI cards show all ${progress.totalDays} days. Finishing the remaining Summary sections…`;
    } else {
      title = "Loading earlier conversation data";
      status = isCustomRange
        ? `Showing ${loaded} so far${
            selectedRange
              ? ` of the selected ${formatDate(selectedRange.startDate)}–${formatDate(
                  selectedRange.endDate,
                )}`
              : ""
          }. Newest data loads first; loading earlier data…`
        : `Showing the latest ${progress.loadedDays} of ${progress.totalDays} days. Loading the next ${
            progress.loadedDays < 30
              ? 30 - progress.loadedDays
              : Math.min(30, progress.totalDays - progress.loadedDays)
          } days…`;
    }
  }

  return (
    <MessageBar
      className={styles.messageBar}
      intent="info"
      layout="multiline"
      politeness="polite"
    >
      <MessageBarBody>
        <div className={styles.container}>
          <div className={styles.statusRow}>
            <Spinner
              size="tiny"
              aria-hidden="true"
            />
            <div className={styles.statusDetails}>
              <MessageBarTitle>{title}</MessageBarTitle>
              <Caption1 className={styles.statusText}>{status}</Caption1>
            </div>
            <div className={styles.actionRow}>
              {progress.progressPercent > 0 && (
                <Badge appearance="tint" color="informative" shape="rounded">
                  {progress.progressPercent}% loaded
                </Badge>
              )}
              <Button
                appearance="secondary"
                icon={<DismissCircleRegular />}
                size="small"
                onClick={progress.cancel}
              >
                Cancel loading
              </Button>
            </div>
          </div>
          <ProgressBar
            value={
              progress.progressPercent > 0
                ? progress.progressPercent / 100
                : undefined
            }
            aria-label={status}
          />
        </div>
      </MessageBarBody>
    </MessageBar>
  );
};

export default React.memo(ProgressiveLoadStatus);
