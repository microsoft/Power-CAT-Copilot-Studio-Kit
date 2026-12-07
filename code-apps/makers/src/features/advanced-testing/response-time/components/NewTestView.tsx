import { useState } from "react";
import {
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  Title2,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import type { Benchmark } from "../models/types";
import { FEATURE_NAME, START_ACTION, environmentIdOf, notRunnableMessage } from "../models/types";
import { useAgents, useBenchmarks } from "../hooks/useResponseTime";
import { TestSetup } from "./TestSetup";
import { BackButton, ErrorDetails, PageBreadcrumb, ScreenSection } from "./shared";

const useStyles = makeStyles({
  titleRow: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  title: { margin: 0 },
  messageBody: { minWidth: 0, overflowWrap: "anywhere" },
});

interface NewTestViewProps {
  /** The agent whose Analyze button was selected. */
  agentId?: string;
  onCancel: () => void;
  onStarted: (test: Benchmark) => void;
}

/**
 * Create flow for one agent (opened from the agent's Analyze button, so there is no agent picker): the agent's name
 * as the title, run settings and prompts (up to the Prompts per test setting), then Start test.
 */
export function NewTestView({ agentId, onCancel, onStarted }: NewTestViewProps) {
  const styles = useStyles();
  // The agent's environment (from its key), read live from its bots table: current name and published state.
  const { data: agents, isLoading, isError, error, refetch } = useAgents(agentId ? environmentIdOf(agentId) : null);
  const { data: tests } = useBenchmarks();
  const found = agents?.find((a) => a.id === agentId?.toLowerCase());
  const agent = found && !found.notRunnableReason ? found : undefined;
  // The run started from this page isn't an "other" run in progress.
  const [startedRunId, setStartedRunId] = useState<string | null>(null);
  const running = tests?.some((t) => t.agentId === agentId && t.id !== startedRunId && t.status === "running");
  const handleStarted = (test: Benchmark) => {
    setStartedRunId(test.id);
    onStarted(test);
  };

  return (
    <ScreenSection screenId="response-time-new" uiState={isLoading ? "loading" : isError || !agent ? "error" : "ready"}
      label={found ? `${START_ACTION} ${found.name}` : START_ACTION}>
      <PageBreadcrumb onParent={onCancel} />
      <div className={styles.titleRow}>
        <BackButton label={`Back to ${FEATURE_NAME}`} onClick={onCancel} />
        <Title2 as="h1" className={styles.title}>{found?.name ?? START_ACTION}</Title2>
      </div>

      {isLoading && <Spinner size="small" label="Loading agent" />}
      {isError && (
        <MessageBar intent="error" layout="multiline">
          <MessageBarBody className={styles.messageBody}>
            <MessageBarTitle>The agent couldn&apos;t be loaded</MessageBarTitle>
            {error.message}
            <ErrorDetails error={error} />
          </MessageBarBody>
          <MessageBarActions><Button onClick={() => refetch()}>Retry</Button></MessageBarActions>
        </MessageBar>
      )}
      {agents && !found && (
        <MessageBar intent="warning">
          <MessageBarBody>This agent wasn&apos;t found in its environment (it may have been deleted or deactivated). Go back and select Analyze on another agent.</MessageBarBody>
        </MessageBar>
      )}
      {found?.notRunnableReason && (
        <MessageBar intent="warning"><MessageBarBody>{notRunnableMessage(found)}</MessageBarBody></MessageBar>
      )}
      {agent && running && (
        <MessageBar intent="warning">
          <MessageBarBody>This agent already has a run in progress. Runs that overlap slow each other down, so results may be less reliable.</MessageBarBody>
        </MessageBar>
      )}

      {agent ? <TestSetup key={agent.id} agent={agent} onStarted={handleStarted} /> : !isLoading && (
        <div><Button appearance="secondary" onClick={onCancel}>Back</Button></div>
      )}
    </ScreenSection>
  );
}
