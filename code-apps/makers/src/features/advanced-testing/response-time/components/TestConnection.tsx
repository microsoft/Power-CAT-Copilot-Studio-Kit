import { forwardRef } from "react";
import { Body1, Button, Caption1, MessageBar, MessageBarBody, MessageBarTitle, Spinner, Tooltip, makeStyles, tokens } from "@fluentui/react-components";
import { CheckmarkCircle16Filled, PlugConnected20Regular } from "@fluentui/react-icons";

const useStyles = makeStyles({
  success: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS, color: tokens.colorStatusSuccessForeground1 },
  messageBody: { minWidth: 0, overflowWrap: "anywhere" },
  // The service's own error, on its own line under the explanation.
  reason: { display: "block", marginTop: tokens.spacingVerticalXS, color: tokens.colorNeutralForeground2 },
});

export type ConnectionTestState = "notTested" | "testing" | "passed" | "failed";

/** Why the test failed: a short title, what went wrong and what to do, and the service's own one-sentence error. */
export interface ConnectionTestError {
  title?: string;
  message: string;
  serviceReason?: string;
  /** The whole title when the test didn't get to the connection (e.g. "Agent configuration already exists"). */
  heading?: string;
}

/**
 * Test connection for Application Insights, placed before the action it enables (Save, Start run): a secondary button,
 * "Testing connection" while it runs, disabled once the test passed. `hint` is its tooltip (what it checks, or why it's
 * disabled); the tooltip is always there, so the button isn't re-created, and doesn't lose focus, when the test passes.
 * Its result is shown by {@link TestConnectionStatus}.
 */
export function TestConnectionButton({ state, onTest, hint, disabled = false }: {
  state: ConnectionTestState; onTest: () => void; hint: string; disabled?: boolean;
}) {
  return (
    <Tooltip relationship="description" withArrow content={hint}>
      <Button appearance="secondary" icon={state === "testing" ? <Spinner size="tiny" /> : <PlugConnected20Regular />}
        disabledFocusable={disabled || state === "testing" || state === "passed"} onClick={onTest}>
        {state === "testing" ? "Testing connection" : "Test connection"}
      </Button>
    </Tooltip>
  );
}

/** "Test connection succeeded", under the action buttons on the right; always rendered so screen readers announce the result. */
export function TestConnectionStatus({ state }: { state: ConnectionTestState }) {
  const styles = useStyles();
  return (
    <span role="status">
      {state === "passed" && <Body1 className={styles.success}><CheckmarkCircle16Filled aria-hidden />Test connection succeeded</Body1>}
    </span>
  );
}

/** Why Test connection failed, in plain language: title, explanation and fix, then "Error: …" on its own line (no service text dump). */
export const ConnectionTestFailure = forwardRef<HTMLDivElement, { error: ConnectionTestError | null }>(function ConnectionTestFailure({ error }, ref) {
  const styles = useStyles();
  return (
    <MessageBar ref={ref} intent="error" layout="multiline">
      <MessageBarBody className={styles.messageBody}>
        <MessageBarTitle>{error?.heading ?? (error?.title ? `Connection failed: ${error.title}` : "Connection failed")}</MessageBarTitle>
        {error?.message || "Application Insights couldn't be reached with these details. Check them, then test the connection again."}
        {error?.serviceReason && <Caption1 className={styles.reason}>Error: {error.serviceReason}</Caption1>}
      </MessageBarBody>
    </MessageBar>
  );
});
