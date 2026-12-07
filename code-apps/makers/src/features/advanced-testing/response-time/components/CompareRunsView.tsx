import { useRef } from "react";
import {
  Dropdown,
  Field,
  InfoLabel,
  Option,
  Spinner,
  makeStyles,
  mergeClasses,
  tokens,
} from "@fluentui/react-components";
import type { Benchmark, BenchmarkPrompt, PromptRunResult } from "../models/types";
import { botIdOf } from "../models/types";
import { useAgentDebuggerApp, useComponentNames, useRunStepsMany } from "../hooks/useResponseTime";
import { buildAgentDebuggerUrl } from "../utils/agentDebuggerLink";
import {
  MAX_COMPARE_RUNS, NO_LONGER_AVAILABLE, STEPS_STATUS_SHORT, canCompareRuns, isNoLongerAvailable, compareRunSteps, flowCompareNotes, isComparable, runStepsTarget,
} from "../utils/compareRuns";
import { formatRunLabel, formatSeconds } from "../utils/responseTimeStats";
import { stepSchemaNames } from "../utils/stepSources";
import { CompareFlows } from "./CompareFlows";
import { ClampedText } from "./shared";
import { StepTypeNotes, TranscriptReadError } from "./RunDetailsMessages";
import { useRunDetailsStyles } from "./runDetailsStyles";
import { NARROW_MEDIA } from "../hooks/useMediaQuery";

const useStyles = makeStyles({
  pickers: { display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: tokens.spacingHorizontalL },
  promptPicker: { flex: "2 1 360px", minWidth: 0, maxWidth: "640px" },
  runsPicker: { flex: "1 1 240px", minWidth: 0, maxWidth: "360px", [NARROW_MEDIA]: { maxWidth: "none" } },
  // The selected prompt in the button: one line (ClampedText), the full prompt with Show more.
  promptDropdown: { width: "100%", minWidth: 0, "& .fui-Dropdown__button": { minWidth: 0, whiteSpace: "normal" } },
  // Long prompts wrap in the list instead of running off a phone's screen.
  promptList: { maxWidth: "calc(100vw - 32px)", boxSizing: "border-box", "& .fui-Option": { whiteSpace: "normal", overflowWrap: "anywhere" } },
  // A long prompt in the list: 2 lines, then an ellipsis (a listbox option can't hold a Show more button).
  optionText: { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" },
  // The prompt field with its Show more / Show less line below.
  promptColumn: { display: "flex", flexDirection: "column", alignItems: "flex-start", "& > .fui-Field": { alignSelf: "stretch" } },
});

const optionText = (r: PromptRunResult) => {
  const value = r.agentMs !== null ? `${formatSeconds(r.agentMs)} s` : r.status === "timeout" ? "Timeout" : r.status === "failed" ? "Failed" : r.status === "error" ? "Error" : "n/a";
  return `${formatRunLabel(r.runIndex)} · ${value}`;
};

interface CompareRunsViewProps {
  benchmark: Benchmark;
  prompt: BenchmarkPrompt;
  /** Another prompt was picked. */
  onPromptChange: (promptIndex: number) => void;
  /** Run indexes to compare (1–3). */
  selected: number[];
  onSelect: (runIndexes: number[]) => void;
}

/**
 * Up to 3 runs of one prompt side by side, each laid out as Run details: its execution flow, with its Agent Debugger link
 * and notes on the steps that were slower than in the other runs or missing from them, and its agent response. The prompt
 * and the runs are picked at the top.
 */
export function CompareRunsView({ benchmark, prompt, onPromptChange, selected, onSelect }: CompareRunsViewProps) {
  const styles = useStyles();
  const pickerRef = useRef<HTMLButtonElement>(null);
  const shared = useRunDetailsStyles();
  const prompts = benchmark.prompts.filter((p) => canCompareRuns(p.runs));
  const { data: debuggerApp } = useAgentDebuggerApp();
  const comparable = prompt.runs.filter(isComparable).sort((a, b) => a.runIndex - b.runIndex);
  // Columns come from the runs that are still comparable (a refresh can change that); queries line up with them.
  const results = selected.flatMap((i) => comparable.find((r) => r.runIndex === i) ?? []);
  const runIndexes = results.map((r) => r.runIndex);
  const targets = results.map((r) => runStepsTarget(benchmark, r));
  const queries = useRunStepsMany(targets);
  const fromAppInsights = targets.map((tg) => Boolean(tg?.appInsights));
  const stepsSource = fromAppInsights.every(Boolean) ? "Application Insights" : fromAppInsights.some(Boolean)
    ? "Application Insights or the conversation transcript" : "the conversation transcript";
  const steps = queries.map((q) => q.data);
  const names = useComponentNames(benchmark.environmentUrl, stepSchemaNames(steps.flatMap((s) => s?.steps ?? [])));
  const loading = queries.some((q) => q.isPending && q.fetchStatus !== "idle");
  const failed = queries.filter((q) => q.isError);
  // Runs timed with Application Insights whose steps come from the transcript (no Application Insights configuration or
  // send time to read them with): their flow shows the transcript's times.
  const fromTranscript = results.some((r, i) => r.agentMs !== null && r.agentTimeSource === "appInsights" && !fromAppInsights[i] && steps[i]?.totalMs != null);
  const rows = compareRunSteps(steps);
  const debuggerUrls = results.map((r) => buildAgentDebuggerUrl(
    { conversationId: r.conversationId ?? undefined, environmentUrl: benchmark.environmentUrl, botId: botIdOf(benchmark.agentId) }, debuggerApp) ?? null);

  const columnNote = (i: number): string | null => {
    const q = queries[i];
    if (q?.isPending && q.fetchStatus !== "idle") return "Loading";
    if (q?.isError) return "Couldn't read";
    const status = steps[i]?.status;
    if (isNoLongerAvailable(steps[i], results[i].startedOn)) return NO_LONGER_AVAILABLE;
    if (status && status !== "ready") return STEPS_STATUS_SHORT[status];
    if (results[i].status === "failed") return "Call failed";
    if (results[i].status === "timeout") return "Call timed out";
    if (results[i].status === "error") return "Agent error";
    return null;
  };
  // The error message holding Retry is replaced when the reads finish; keep focus on the Runs picker.
  const retry = () => {
    pickerRef.current?.focus();
    failed.forEach((q) => void q.refetch());
  };

  return (
    <>
      <div className={styles.pickers}>
        {/* Fluent's Field + InfoLabel pattern: the info icon sits after the label and the dropdown keeps its name. The
            selected prompt is one line in the dropdown, then Show more / Show less on the line below (a button can't
            go inside the dropdown's button). */}
        <div className={mergeClasses(styles.promptPicker, styles.promptColumn)}>
          <ClampedText text={prompt.text} lines={1} renderText={(clamped) => (
            <Field label={{
              children: (_: unknown, props: Record<string, unknown>) => (
                <InfoLabel {...props} infoButton={{ "aria-label": "About the prompt" }}
                  info="Prompts with at least two runs that reached the agent. It opens on the prompt whose response time varies most (highest CV).">
                  Prompt
                </InfoLabel>
              ),
            }}>
              <Dropdown className={styles.promptDropdown} listbox={{ className: styles.promptList }} button={{ children: clamped }}
                value={prompt.text} selectedOptions={[String(prompt.index)]}
                onOptionSelect={(_, d) => d.optionValue && onPromptChange(Number(d.optionValue))}>
                {prompts.map((p) => <Option key={p.index} value={String(p.index)} text={p.text}><span className={styles.optionText}>{p.text}</span></Option>)}
              </Dropdown>
            </Field>
          )} />
        </div>
        <Field className={styles.runsPicker} label={{
          children: (_: unknown, props: Record<string, unknown>) => (
            <InfoLabel {...props} infoButton={{ "aria-label": "About the runs" }}
              info={`Runs of this prompt that reached the agent, with their response time. It opens with the fastest, median and slowest run; select up to ${MAX_COMPARE_RUNS}.`}>
              Runs
            </InfoLabel>
          ),
        }}>
          <Dropdown ref={pickerRef} multiselect
            value={runIndexes.map(formatRunLabel).join(", ")}
            selectedOptions={runIndexes.map(String)}
            onOptionSelect={(_, d) => {
              const next = d.selectedOptions.map(Number);
              if (next.length === 0 || next.length > MAX_COMPARE_RUNS) return;
              onSelect(next.sort((a, b) => a - b));
            }}>
            {comparable.map((r) => (
              <Option key={r.runIndex} value={String(r.runIndex)} text={optionText(r)}
                disabled={runIndexes.length >= MAX_COMPARE_RUNS && !runIndexes.includes(r.runIndex)}>
                {optionText(r)}
              </Option>
            ))}
          </Dropdown>
        </Field>
      </div>
      {failed.length > 0 && (
        <TranscriptReadError error={failed[0].error} retrying={failed.some((q) => q.isFetching)} onRetry={retry}
          appInsights={fromAppInsights[queries.indexOf(failed[0])]} />
      )}
      {/* Always rendered so screen readers announce the loading state. */}
      <div role="status">
        {loading && <Spinner size="small" labelPosition="after" label={`Reading the steps from ${stepsSource}`} />}
      </div>
      <CompareFlows runIndexes={runIndexes} steps={steps} debuggerUrls={debuggerUrls}
        columnNotes={runIndexes.map((_, i) => columnNote(i))} notes={flowCompareNotes(steps, rows)} names={names}
        replies={results.map((r) => r.reply)}
        credits={benchmark.harness === "githubCopilot" ? results.map((r) => r.credits ?? null) : undefined}
        flowInfo={
          <ul className={shared.infoList}>
            <li>The steps the agent ran for this prompt, from {stepsSource}. The time in the header is the response time: the whole turn.</li>
            <li>A time in amber took at least 1 s and 25% longer than the same step in the fastest of these runs.</li>
            {fromTranscript && <li>Some runs were timed with Application Insights, but their steps and times come from the transcript.</li>}
            <StepTypeNotes />
          </ul>
        } />
    </>
  );
}
