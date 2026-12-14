import type { ReactNode } from "react";
import { Body1, Button, Caption1, Link, MessageBar, MessageBarActions, MessageBarBody, MessageBarTitle, Tooltip, makeStyles, tokens, typographyStyles } from "@fluentui/react-components";
import { CoinStack16Regular, Open16Regular } from "@fluentui/react-icons";
import { formatCredits } from "../utils/responseTimeStats";
import { MarkdownText } from "./MarkdownText";
import { RunCard, RunCardNote } from "./RunCard";
import { useRunDetailsStyles } from "./runDetailsStyles";
import { ClampedText, ErrorDetails } from "./shared";

const useStyles = makeStyles({
  // An icon after the run label (and its credits) in the Run details title or a Compare runs column's heading.
  debuggerLink: { display: "inline-flex", alignItems: "center", flexShrink: 0, color: tokens.colorBrandForegroundLink },
  // The reply under the Agent response card's header.
  reply: {
    display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXXS,
    paddingTop: tokens.spacingVerticalS, paddingBottom: tokens.spacingVerticalS, paddingLeft: tokens.spacingHorizontalM, paddingRight: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground1,
  },
  // Body text after a title of any size (the Run details title, a Compare runs column's heading).
  credits: {
    ...typographyStyles.body1, display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXXS, flexShrink: 0,
    color: tokens.colorNeutralForeground2, fontVariantNumeric: "tabular-nums",
  },
});

const RESPONSE_INFO = "The agent's last reply to the prompt in this run.";

/**
 * A run's "Agent response" card: its reply, cut after 3 lines with Show more (`uniform` keeps every box the same size in
 * Compare runs). `runLabel` names the info button in Compare runs, where every column has one.
 */
export function AgentResponseCard({ reply, runLabel, uniform = false, className }: {
  reply?: string | null; runLabel?: string; uniform?: boolean; className?: string;
}) {
  const shared = useRunDetailsStyles();
  return (
    <RunCard title="Agent response" info={RESPONSE_INFO} infoLabel={runLabel ? `About the agent response of ${runLabel}` : "About the agent response"}
      className={className}>
      {reply?.trim()
        ? <AgentReply reply={reply} uniform={uniform} />
        : <RunCardNote><Caption1 className={shared.muted}>No response saved</Caption1></RunCardNote>}
    </RunCard>
  );
}

/** The agent's reply to the prompt in this run (the runner flow saves its last reply). Nothing when no reply was saved. */
export function AgentReply({ reply, uniform = false }: { reply?: string | null; uniform?: boolean }) {
  const styles = useStyles();
  const text = reply?.trim();
  if (!text) return null;
  return (
    <div className={styles.reply}>
      <Body1><ClampedText text={text} uniform={uniform} content={<MarkdownText text={text} />} /></Body1>
    </div>
  );
}

/**
 * A Microsoft Copilot Harness call's Copilot Credits after the run label: a coin and the value, named for screen readers
 * (an image with its label, as RuntimeIconGroup), with the explanation in a tooltip.
 */
export function RunCredits({ credits }: { credits: number | null }) {
  const styles = useStyles();
  const value = credits === null ? "Not reported" : formatCredits(credits);
  return (
    <Tooltip relationship="inaccessible" withArrow content="Copilot Credits used by this call. A failed call reports none.">
      <span className={styles.credits} role="img" aria-label={`Copilot Credits: ${value}`}>
        <CoinStack16Regular aria-hidden />{value}
      </span>
    </Tooltip>
  );
}

/** A run's conversation in Agent Debugger (new tab): an icon with a tooltip, after the run label. */
export function AgentDebuggerLink({ url, runLabel }: { url: string; runLabel: string }) {
  const styles = useStyles();
  const shared = useRunDetailsStyles();
  return (
    <Tooltip content="Open in Agent Debugger" relationship="description" withArrow>
      <Link href={url} target="_blank" rel="noopener noreferrer" className={styles.debuggerLink}>
        <Open16Regular aria-hidden /><span className={shared.srOnly}>Open {runLabel} in Agent Debugger (opens in a new tab)</span>
      </Link>
    </Tooltip>
  );
}
/** Informational message in Run details / Compare runs, with an optional title and action. */
export function InfoMessage({ text, title, action }: { text: string; title?: string; action?: ReactNode }) {
  const shared = useRunDetailsStyles();
  return (
    <MessageBar intent="info" layout="multiline">
      <MessageBarBody className={shared.messageBody}>
        {title && <MessageBarTitle>{title}</MessageBarTitle>}
        {text}
      </MessageBarBody>
      {action && <MessageBarActions>{action}</MessageBarActions>}
    </MessageBar>
  );
}

/**
 * Retry for a transcript read. Stays focusable while retrying (disabledFocusable), so keyboard focus isn't dropped;
 * callers move focus to a stable heading because the message is replaced once the read finishes.
 */
export function RetryButton({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return <Button size="small" disabledFocusable={retrying} onClick={() => !retrying && onRetry()}>{retrying ? "Retrying" : "Retry"}</Button>;
}

/** Whether trying again can help (invalid requests are marked `retryable: false` by the service layer). */
const canRetry = (error: unknown) => (error as { retryable?: boolean } | null)?.retryable !== false;

/**
 * The kinds of time and cards in an execution flow, in a few words; list items for the flow's info popover (Run details
 * and Compare runs).
 */
export function StepTypeNotes() {
  return (
    <>
      <li>Unattributed time: the part of the turn no step covers, mostly the model deciding what to do and writing the answer.</li>
      <li>Reasoning: a thought of the model (Microsoft Copilot Harness agents) and how long it took to write.</li>
      <li>Cards without a time: moments the agent recorded, such as a variable set, an error or a topic like On Error.</li>
    </>
  );
}

/**
 * Steps that couldn't be read: the transcript (no access to the agent's environment, network, unreadable content) or
 * Application Insights (`appInsights`: the configuration's credentials, network, query error). A plain-language
 * message, then the service's own text (if any) as technical details, cut short with Show more.
 */
export function TranscriptReadError({ error, onRetry, retrying, appInsights = false }: {
  error: Error | null; onRetry: () => void; retrying: boolean; appInsights?: boolean;
}) {
  const shared = useRunDetailsStyles();
  return (
    <MessageBar intent="error" layout="multiline">
      <MessageBarBody className={shared.messageBody}>
        <MessageBarTitle>{appInsights ? "Couldn't read the run's steps from Application Insights" : "Couldn't read the conversation transcript"}</MessageBarTitle>
        {error?.message || "Try again."}
        <ErrorDetails error={error} />
      </MessageBarBody>
      {canRetry(error) && <MessageBarActions><RetryButton onRetry={onRetry} retrying={retrying} /></MessageBarActions>}
    </MessageBar>
  );
}
