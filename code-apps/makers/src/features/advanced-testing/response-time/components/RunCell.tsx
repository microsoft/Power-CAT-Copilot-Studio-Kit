import type { ReactNode } from "react";
import { Button, Tooltip, makeStyles, mergeClasses, tokens, useRestoreFocusTarget } from "@fluentui/react-components";
import { Flag16Filled, HourglassHalf16Regular } from "@fluentui/react-icons";
import type { PromptRunResult, ResultsMetric } from "../models/types";
import { formatCredits, formatSeconds } from "../utils/responseTimeStats";

const REASON_MAX_CHARS = 400;

const useStyles = makeStyles({
  muted: { color: tokens.colorNeutralForeground3 },
  srOnly: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
  // Dotted underline: hover or focus shows why the call failed or why agent time is missing.
  reason: { textDecorationLine: "underline", textDecorationStyle: "dotted", cursor: "help" },
  icon: { display: "inline-flex", verticalAlign: "middle" },
  slow: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXXS, color: tokens.colorPaletteRedForeground1, fontWeight: tokens.fontWeightSemibold },
  flag: { fontSize: tokens.fontSizeBase200, flexShrink: 0 },
  // No padding or minimum width so the value stays right-aligned in the 60 px column.
  button: {
    minWidth: 0, maxWidth: "100%", height: "auto", paddingLeft: tokens.spacingHorizontalXXS, paddingRight: 0, paddingTop: 0, paddingBottom: 0,
    justifyContent: "flex-end", fontWeight: tokens.fontWeightRegular, fontVariantNumeric: "tabular-nums",
  },
  // Brand foreground 2: at least 4.5:1 on the white and hovered row backgrounds.
  value: { color: tokens.colorBrandForeground2 },
  error: { color: tokens.colorPaletteRedForeground1, fontWeight: tokens.fontWeightSemibold },
});

interface RunCellProps {
  result: PromptRunResult | undefined;
  isOutlier: boolean;
  runLabel: string;
  /** The analysis stopped (failed or cancelled), so unsent prompts read "Not sent". */
  stopped: boolean;
  /** This cell's Run details panel is open. */
  expanded: boolean;
  drawerId: string;
  onOpen: () => void;
  /** Show the agent time in seconds (default) or the Copilot Credits the call used (Microsoft Copilot Harness). */
  metric?: ResultsMetric;
}

/**
 * One run's agent time in seconds, or its Copilot Credits; short labels so the 60 px column never overflows. A cell with a
 * result is a button (disclosure: aria-expanded / aria-controls) that opens Run details; pending and not-sent cells stay
 * plain text. The accessible name contains the visible text ("Error", "Failed", "Timeout", "n/a", the value) for speech
 * input.
 */
export function RunCell({ result, isOutlier, runLabel, stopped, expanded, drawerId, onOpen, metric = "time" }: RunCellProps) {
  const styles = useStyles();
  const restoreFocus = useRestoreFocusTarget();
  if (!result || result.status === "pending") {
    if (stopped) return <span className={styles.muted}>Not sent</span>;
    return <span className={styles.muted}><span aria-hidden>·</span><span className={styles.srOnly}>Pending</span></span>;
  }
  let content: ReactNode;
  let label: string;
  let reason: string | null | undefined;
  if (result.status === "error") {
    content = <span className={mergeClasses(styles.error, styles.reason)}>Error</span>;
    label = `${runLabel}: Error, the agent answered with an error`;
    reason = result.error ?? "The agent answered with an error.";
  } else if (result.status !== "success") {
    const word = result.status === "timeout" ? "Timeout" : "Failed";
    content = <span className={mergeClasses(styles.muted, Boolean(result.error) && styles.reason)}>{word}</span>;
    label = `${runLabel}: ${word}`;
    reason = result.error;
  } else if (metric === "credits") {
    if (typeof result.credits === "number") {
      const value = formatCredits(result.credits);
      content = <span className={styles.value}>{value}</span>;
      label = `${runLabel}: ${value} Copilot Credits`;
    } else {
      content = <span className={styles.muted}>n/a</span>;
      label = `${runLabel}: n/a, no Copilot Credits reported`;
    }
  } else if (result.agentMs === null && result.agentTimeStatus === "pending") {
    content = <span className={mergeClasses(styles.muted, styles.icon)}><HourglassHalf16Regular aria-hidden /></span>;
    label = `${runLabel}: awaiting agent time`;
  } else if (result.agentMs === null) {
    // The agent time couldn't be read, so the run isn't counted.
    content = <span className={mergeClasses(styles.muted, Boolean(result.error) && styles.reason)}>n/a</span>;
    label = `${runLabel}: n/a, agent time not available`;
    reason = result.error;
  } else {
    const value = formatSeconds(result.agentMs);
    // The flag comes first so the times stay right-aligned in the column, slow or not.
    content = isOutlier
      ? <span className={styles.slow}><Flag16Filled aria-hidden className={styles.flag} />{value}</span>
      : <span className={styles.value}>{value}</span>;
    label = `${runLabel}: ${value} seconds${isOutlier ? ", slow run" : ""}`;
  }
  const button = (
    <Button {...restoreFocus} appearance="transparent" size="small" className={styles.button}
      aria-label={`${label}. Show run details`} aria-expanded={expanded} aria-controls={drawerId} onClick={onOpen}>
      {content}
    </Button>
  );
  if (!reason) return button;
  const text = reason.length > REASON_MAX_CHARS ? `${reason.slice(0, REASON_MAX_CHARS - 1)}…` : reason;
  return <Tooltip content={text} relationship="description" withArrow>{button}</Tooltip>;
}
