import type { ReactNode } from "react";
import { Caption1, makeStyles, mergeClasses, tokens, typographyStyles } from "@fluentui/react-components";
import type { RunSteps } from "../models/types";
import { formatRunLabel } from "../utils/responseTimeStats";
import type { ComponentNames } from "../utils/stepSources";
import { ExecutionFlow } from "./ExecutionFlow";
import { RunCard } from "./RunCard";
import { AgentDebuggerLink, AgentResponseCard, RunCredits } from "./RunDetailsMessages";
import { useRunDetailsStyles } from "./runDetailsStyles";

const COLUMN_MIN = 260;

const useStyles = makeStyles({
  // As many runs side by side as fit (3 on a desktop, 2 + 1 on a tablet, stacked on a phone): nothing scrolls sideways.
  grid: {
    display: "grid", columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalXXL,
    gridTemplateColumns: `repeat(auto-fit, minmax(min(${COLUMN_MIN}px, 100%), 1fr))`,
  },
  // A run's heading, Execution flow and Agent response share the grid's rows with the other runs (subgrid), so each starts
  // on the same line in every column whatever the flows' lengths.
  column: { display: "grid", gridTemplateRows: "subgrid", rowGap: tokens.spacingVerticalM, minWidth: 0 },
  twoRows: { gridRow: "span 2" },
  threeRows: { gridRow: "span 3" },
  titleRow: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, minWidth: 0 },
  runTitle: { ...typographyStyles.subtitle2, margin: 0 },
  // The cards of a row are as tall as the tallest, so their footers line up.
  card: { alignSelf: "stretch" },
  // A run without a flow: why, in place of its Execution flow card.
  note: {
    alignSelf: "start", padding: tokens.spacingVerticalL, textAlign: "center", fontStyle: "italic",
    border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke2}`, borderRadius: tokens.borderRadiusMedium,
  },
});

interface CompareFlowsProps {
  runIndexes: number[];
  steps: (RunSteps | undefined)[];
  /** Each run's conversation in Agent Debugger (new tab); null when it can't be opened. */
  debuggerUrls: (string | null)[];
  /** Why a run has no flow (loading, not saved, …), per column. */
  columnNotes: (string | null)[];
  /** Each run's reply, in its Agent response card. */
  replies: (string | null | undefined)[];
  /** Microsoft Copilot Harness analyses: each run's Copilot Credits, after its label; undefined for other agents. */
  credits?: (number | null)[];
  /** The info popover of every column's Execution flow card. */
  flowInfo: ReactNode;
  /** Per run: notes for its steps (slower than in the other runs, missing from another run). */
  notes: Map<string, string[]>[];
  names: ComponentNames;
}

/**
 * The compared runs side by side, one column per run, wrapping onto new rows when they don't fit. Each column is laid out
 * as Run details: the run label (with its Copilot Credits and Agent Debugger link), its Execution flow card and its Agent
 * response card (the prompt is chosen above).
 */
export function CompareFlows({ runIndexes, steps, debuggerUrls, columnNotes, replies, credits, flowInfo, notes, names }: CompareFlowsProps) {
  const styles = useStyles();
  const shared = useRunDetailsStyles();
  const anyReply = replies.some((r) => r?.trim());
  return (
    // The columns wrap instead of scrolling sideways, so the region isn't a tab stop.
    <div role="region" aria-label="Compared runs">
      <div className={styles.grid}>
        {runIndexes.map((runIndex, i) => {
          const run = steps[i];
          const label = formatRunLabel(runIndex);
          const url = debuggerUrls[i];
          // A turn without steps (the agent answered directly) still has its time: shown like the other flows.
          const flow = run && (run.status === "ready" || (run.status === "noSteps" && run.totalMs !== null)) ? run : null;
          return (
            <section key={runIndex} className={mergeClasses(styles.column, anyReply ? styles.threeRows : styles.twoRows)} aria-label={label}>
              <div className={styles.titleRow}>
                <h2 className={styles.runTitle}>{label}</h2>
                {credits && <RunCredits credits={credits[i] ?? null} />}
                {url && <AgentDebuggerLink url={url} runLabel={label} />}
              </div>
              {flow
                ? (
                  <RunCard title="Execution flow" info={flowInfo} infoLabel={`About the execution flow of ${label}`}
                    timeMs={flow.totalMs} timeLabel="Total time" className={styles.card}>
                    <ExecutionFlow steps={flow.steps} events={flow.events} label={`Execution flow of ${label}`} notes={notes[i]} names={names} totalMs={flow.totalMs} />
                  </RunCard>
                )
                : <Caption1 className={mergeClasses(shared.muted, styles.note)}>{columnNotes[i] ?? "No steps"}</Caption1>}
              {anyReply && <AgentResponseCard reply={replies[i]} runLabel={label} uniform className={styles.card} />}
            </section>
          );
        })}
      </div>
    </div>
  );
}
