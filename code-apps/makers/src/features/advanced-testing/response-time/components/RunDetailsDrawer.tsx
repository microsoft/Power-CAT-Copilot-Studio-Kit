import { useRef } from "react";
import type { RefObject } from "react";
import {
  Body1,
  Button,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  OverlayDrawer,
  Spinner,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { Dismiss24Regular } from "@fluentui/react-icons";
import type { Benchmark, BenchmarkPrompt, PromptRunResult, RunSteps } from "../models/types";
import { DATA_SOURCE_LABEL, botIdOf } from "../models/types";
import { useAgentDebuggerApp, useComponentNames, useRunSteps } from "../hooks/useResponseTime";
import { useKeepNavInPlace } from "../hooks/useKeepNavInPlace";
import { NARROW_QUERY, useMediaQuery } from "../hooks/useMediaQuery";
import { buildAgentDebuggerUrl } from "../utils/agentDebuggerLink";
import { NO_LONGER_AVAILABLE, isNoLongerAvailable, runStepsTarget } from "../utils/compareRuns";
import { formatRunLabel, formatSeconds } from "../utils/responseTimeStats";
import { stepSchemaNames } from "../utils/stepSources";
import { ExecutionFlow } from "./ExecutionFlow";
import { RunCard } from "./RunCard";
import { AgentDebuggerLink, AgentResponseCard, InfoMessage, RetryButton, RunCredits, StepTypeNotes, TranscriptReadError } from "./RunDetailsMessages";
import { useRunDetailsStyles } from "./runDetailsStyles";
import { ClampedText } from "./shared";

/** Stored agent time and the steps' time further apart than this are explained in the info (the steps add up to their own time). */
const SOURCE_NOTE_MS = 1000;

const useStyles = makeStyles({
  body: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, paddingBottom: tokens.spacingVerticalL },
  title: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalS },
});

/** The run whose details the drawer shows (from its run cell). */
export interface DrawerSelection { promptIndex: number; runIndex: number }

interface RunDetailsDrawerProps {
  benchmark: Benchmark;
  selection: DrawerSelection | null;
  /** Referenced by the triggers' aria-controls. */
  drawerId: string;
  onClose: () => void;
}

/**
 * Run details for a run cell: the run with its Copilot Credits (Microsoft Copilot Harness) and Agent Debugger link as the
 * title, then its Execution flow (from Application Insights or its transcript) and Agent response cards.
 */
export function RunDetailsDrawer({ benchmark, selection, drawerId, onClose }: RunDetailsDrawerProps) {
  const prompt = selection ? benchmark.prompts.find((p) => p.index === selection.promptIndex) : undefined;
  if (!selection || !prompt) return null;
  return (
    <DrawerContent key={`run-${selection.promptIndex}-${selection.runIndex}`} benchmark={benchmark} prompt={prompt} selection={selection}
      drawerId={drawerId} onClose={onClose} />
  );
}

function DrawerContent({ benchmark, prompt, selection, drawerId, onClose }: {
  benchmark: Benchmark; prompt: BenchmarkPrompt; selection: DrawerSelection; drawerId: string; onClose: () => void;
}) {
  const styles = useStyles();
  const isNarrow = useMediaQuery(NARROW_QUERY);
  useKeepNavInPlace();
  const runLabel = formatRunLabel(selection.runIndex);
  const result = prompt.runs.find((r) => r.runIndex === selection.runIndex);
  const { data: debuggerApp } = useAgentDebuggerApp();
  const debuggerUrl = buildAgentDebuggerUrl(
    { conversationId: result?.conversationId ?? undefined, environmentUrl: benchmark.environmentUrl, botId: botIdOf(benchmark.agentId) }, debuggerApp);
  // Microsoft Copilot Harness agents: Run an agent reports each call's Copilot Credits.
  const showCredits = benchmark.harness === "githubCopilot" && result !== undefined && result.status !== "pending";
  // Focus moves to the title after Retry: the message holding Retry is replaced when the read finishes.
  const titleRef = useRef<HTMLHeadingElement>(null);

  return (
    <OverlayDrawer open id={drawerId} position="end" size={isNarrow ? "full" : "medium"} onOpenChange={(_, d) => !d.open && onClose()}>
      <DrawerHeader>
        <DrawerHeaderTitle heading={{ ref: titleRef, tabIndex: -1 }}
          action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} onClick={onClose} />}>
          {/* The run, its Copilot Credits and its conversation in Agent Debugger. */}
          <span className={styles.title}>
            {runLabel}
            {showCredits && <RunCredits credits={result.credits ?? null} />}
            {debuggerUrl && <AgentDebuggerLink url={debuggerUrl} runLabel={runLabel} />}
          </span>
        </DrawerHeaderTitle>
      </DrawerHeader>
      <DrawerBody>
        <div className={styles.body}>
          <RunDetailsView benchmark={benchmark} prompt={prompt} runIndex={selection.runIndex} result={result} titleRef={titleRef} />
        </div>
      </DrawerBody>
    </OverlayDrawer>
  );
}

function RunDetailsView({ benchmark, prompt, runIndex, result, titleRef }: {
  benchmark: Benchmark; prompt: BenchmarkPrompt; runIndex: number; result: PromptRunResult | undefined;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const shared = useRunDetailsStyles();
  const target = runStepsTarget(benchmark, result);
  const query = useRunSteps(target);
  const fromAppInsights = Boolean(target?.appInsights);
  const names = useComponentNames(benchmark.environmentUrl, stepSchemaNames(query.data?.steps ?? []));
  const retry = () => {
    titleRef.current?.focus();
    void query.refetch();
  };
  const steps = query.isError ? undefined : query.data;
  // The Execution flow card: the turn's steps, or a turn without steps that still has its time.
  const flow = steps && (steps.status === "ready" || (steps.status === "noSteps" && steps.totalMs !== null)) ? steps : null;
  const runLabel = formatRunLabel(runIndex);

  return (
    <>
      {/* A long prompt is cut after 4 lines with Show more on the 5th, so the run's flow stays in view. */}
      <Body1 as="p" className={shared.prompt}><ClampedText text={prompt.text} lines={4} /></Body1>
      <CallStatus result={result} />
      {/* Reading the steps, and why there are none, are shown above the Execution flow card, not in it. */}
      <div role="status">
        {target && query.isPending && query.fetchStatus !== "idle" && (
          <Spinner size="small" labelPosition="after" label={fromAppInsights ? "Reading Application Insights" : "Reading the conversation transcript"} />
        )}
      </div>
      {!target
        ? <InfoMessage text="This call has no conversation, so there are no steps to show." />
        : query.isError
          ? <TranscriptReadError error={query.error} onRetry={retry} retrying={query.isFetching} appInsights={fromAppInsights} />
          : steps
            ? <StepsMessage steps={steps} onRetry={retry} retrying={query.isFetching} noLongerAvailable={isNoLongerAvailable(steps, result?.startedOn)} />
            : query.isPending && query.fetchStatus === "paused" && <InfoMessage text="Waiting for a network connection to read the steps." />}
      {flow && (
        <RunCard title="Execution flow" timeMs={flow.totalMs} timeLabel="Total time" infoLabel="About the execution flow"
          info={<FlowInfo steps={flow} fromAppInsights={fromAppInsights} agentMs={result?.agentMs ?? null} agentTimeSource={result?.agentTimeSource ?? null} />}>
          <ExecutionFlow steps={flow.steps} events={flow.events} names={names} label={`Execution flow of ${runLabel}`} totalMs={flow.totalMs} />
        </RunCard>
      )}
      {/* The reply is outside the execution flow, below it (or below the message saying why there are no steps). */}
      {(!target || query.isError || query.data) && result?.reply?.trim() && <AgentResponseCard reply={result.reply} />}
    </>
  );
}

/** Why an unsuccessful call failed, or why its agent time is missing. */
function CallStatus({ result }: { result: PromptRunResult | undefined }) {
  const shared = useRunDetailsStyles();
  if (!result) return null;
  if (result.status === "error") {
    return (
      <MessageBar intent="error" layout="multiline">
        <MessageBarBody className={shared.messageBody}>
          <MessageBarTitle>The agent answered with an error</MessageBarTitle>
          {result.error || "The reply had an error code."} This run isn&apos;t counted in the mean, SD, CV or median.
        </MessageBarBody>
      </MessageBar>
    );
  }
  if (result.status === "failed" || result.status === "timeout") {
    return (
      <MessageBar intent="warning" layout="multiline">
        <MessageBarBody className={shared.messageBody}>
          <MessageBarTitle>{result.status === "timeout" ? "This call timed out" : "This call failed"}</MessageBarTitle>
          {result.error || "No reason was saved."}
        </MessageBarBody>
      </MessageBar>
    );
  }
  if (result.agentMs === null && result.agentTimeStatus === "unavailable") {
    return <InfoMessage text={result.error || "The agent time of this call couldn't be read, so it isn't counted."} title="Agent time not available" />;
  }
  if (result.agentMs === null && result.agentTimeStatus === "pending") {
    return <InfoMessage text="The agent time of this call hasn't been read yet." />;
  }
  return null;
}

/** Why a run's steps can't be shown yet, or why it has none: shown above its Execution flow card. Nothing for a ready flow. */
function StepsMessage({ steps, onRetry, retrying, noLongerAvailable }: {
  steps: RunSteps; onRetry: () => void; retrying: boolean;
  /** The transcript or Application Insights events were deleted: nothing to retry. */
  noLongerAvailable: boolean;
}) {
  if (noLongerAvailable) return <InfoMessage text={NO_LONGER_AVAILABLE} />;
  if (steps.status === "notSaved") {
    return (
      <InfoMessage text="The transcript isn't saved yet. Copilot Studio saves it about 30 minutes after the conversation."
        action={<RetryButton onRetry={onRetry} retrying={retrying} />} />
    );
  }
  if (steps.status === "notLogged") {
    return (
      <InfoMessage text="Application Insights has no events for this conversation yet. They usually arrive within 5 minutes of the call."
        action={<RetryButton onRetry={onRetry} retrying={retrying} />} />
    );
  }
  const fromAppInsights = steps.source === "appInsights";
  if (steps.status === "noReply") {
    return <InfoMessage text={`${fromAppInsights ? "Application Insights" : "The transcript"} has no agent reply within 5 minutes of this prompt.`} />;
  }
  if (steps.status === "noSteps") {
    return (
      <InfoMessage text={fromAppInsights
        ? "Application Insights logged only the message and the reply for this run (no topic, tool, flow or knowledge call), so all of its time is unattributed."
        : "The transcript records no steps for this turn: the agent replied without running a topic, tool, knowledge search or reasoning step (or it uses classic topics, which record only the reply). All of its time is unattributed."} />
    );
  }
  return null;
}

/**
 * The info popover of the execution flow: where the steps come from, what the time in the header is (the response time:
 * the whole turn), when the stored response time differs from it, and what the kinds of cards are.
 */
function FlowInfo({ steps, fromAppInsights, agentMs, agentTimeSource }: {
  steps: RunSteps | null; fromAppInsights: boolean; agentMs: number | null; agentTimeSource: PromptRunResult["agentTimeSource"];
}) {
  const shared = useRunDetailsStyles();
  const total = steps?.totalMs ?? null;
  const lastReply = steps?.lastReplyMs ?? total;
  const firstReply = steps?.firstReplyMs ?? lastReply;
  const differs = agentMs !== null && total !== null && Math.abs(agentMs - total) > SOURCE_NOTE_MS;
  // Only when the two times read differently (replies a few milliseconds apart would show the same time twice).
  const repliedMoreThanOnce = firstReply !== null && lastReply !== null && formatSeconds(firstReply) !== formatSeconds(lastReply);
  return (
    <ul className={shared.infoList}>
      <li>
        {fromAppInsights
          ? "The steps the agent ran for this prompt, from the conversation transcript, timed with Application Insights where it logs them."
          : "The steps the agent ran for this prompt, from the conversation transcript."}
      </li>
      <li>
        {fromAppInsights
          ? "The time in the header is the response time: the whole turn, up to the agent's last reply."
          : "The time in the header is the response time: the whole turn, until the agent completes it just after its last reply."}
        {repliedMoreThanOnce && ` The agent replied more than once: first after ${formatSeconds(firstReply)} s, last after ${formatSeconds(lastReply)} s.`}
      </li>
      {differs && (
        <li>
          The saved response time ({formatSeconds(agentMs)} s{agentTimeSource ? `, ${DATA_SOURCE_LABEL[agentTimeSource]}` : ""}) differs from
          the {fromAppInsights ? "Application Insights" : "transcript"} time of the turn ({formatSeconds(total)} s).
        </li>
      )}
      <StepTypeNotes />
    </ul>
  );
}
