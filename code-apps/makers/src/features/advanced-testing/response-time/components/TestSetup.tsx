import { useEffect, useRef, useState } from "react";
import {
  Body1,
  Button,
  Caption1,
  Dropdown,
  Field,
  Option,
  InfoButton,
  InfoLabel,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Radio,
  RadioGroup,
  Spinner,
  makeStyles,
  mergeClasses,
  tokens,
  Tooltip,
  useId,
} from "@fluentui/react-components";
import { ArrowClockwise16Regular, Dismiss20Regular } from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { NARROW_MEDIA } from "../hooks/useMediaQuery";
import { buildMdaUrl, navigateToMda } from "../../../../shared/utils/mda-navigation";
import { mdaPages } from "../../services/mda-pages";
import type { Benchmark, DataSource, PromptSource, ResponseTimeAgent } from "../models/types";
import { WAIT_BETWEEN_RUNS_MINUTES } from "../models/types";
import { responseTimeKeys, useEvaluationPrompts, useEvaluationSets, useKitTestPrompts, useKitTestSets, useRecentPrompts, useAgents, useResponseTimeSettings, useStartBenchmark, useTestAgentConfiguration } from "../hooks/useResponseTime";
import { useConnectionTested } from "../hooks/useConnectionTested";
import { usePromptList } from "../hooks/usePromptList";
import { AgentConfigurationDrawer } from "./AgentConfigurationDrawer";
import { ConnectionTestFailure, TestConnectionButton, TestConnectionStatus } from "./TestConnection";
import type { ConnectionTestError, ConnectionTestState } from "./TestConnection";
import { PromptsGrid } from "./PromptsGrid";
import { ErrorDetails, SectionCard } from "./shared";

type StartingPoint = Exclude<PromptSource, "manual">;
type TestSetSource = "evaluation" | "kitTestSet";

/** Prompt input options that take a test set, with the picker's texts. */
const TEST_SET_OPTIONS: Record<TestSetSource, { label: string; picker: string; none: string; empty: string }> = {
  evaluation: {
    label: "Copilot Studio evaluations",
    picker: "Evaluation test set",
    none: "This agent has no evaluation test sets with test cases.",
    empty: "Select an evaluation test set to list its questions, or add your own prompts.",
  },
  kitTestSet: {
    label: "Copilot Agent Kit evaluations",
    picker: "Kit test set",
    none: "This Copilot Studio Kit environment has no test sets with test cases.",
    empty: "Select a Kit test set to list its prompts, or add your own prompts.",
  },
};

const useStyles = makeStyles({
  // Response time input on the left, Prompt input on the right (one column on narrow screens).
  // min(): a column never asks for more than the width there is, so nothing is cut off on a phone.
  settings: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", columnGap: tokens.spacingHorizontalXXXL, rowGap: tokens.spacingVerticalL, alignItems: "start" },
  column: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS, minWidth: 0 },
  groupLabel: { fontWeight: tokens.fontWeightSemibold },
  // Fluent's RadioGroup lays its children out at their content width (alignItems: flex-start); these rows stretch to the
  // group's width instead, so a wide child (the test set picker, a long label) is capped by the card, not the reverse.
  radioGroup: { minWidth: 0 },
  row: { alignSelf: "stretch", minWidth: 0 },
  option: { display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: tokens.spacingHorizontalS, minHeight: "32px", alignSelf: "stretch", minWidth: 0 },
  // Test set picker under its option, aligned with the option's label and as wide as the column allows.
  // Fixed width so it doesn't change while test sets load or with long test set names.
  // minWidth 0 / minmax(0, 1fr): a long test set name never makes the picker wider than the card.
  testSet: {
    paddingLeft: tokens.spacingHorizontalXXXL, paddingBottom: tokens.spacingVerticalS, width: "400px", maxWidth: "100%", minWidth: 0,
    boxSizing: "border-box", gridTemplateColumns: "minmax(0, 1fr)", [NARROW_MEDIA]: { paddingLeft: tokens.spacingHorizontalL },
  },
  testSetDropdown: {
    width: "100%", minWidth: 0, boxSizing: "border-box",
    "& .fui-Dropdown__button": { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  },
  // The list stays on the screen (Fluent keeps it there and as wide as the picker); long names wrap instead of being cut.
  testSetList: { maxWidth: "calc(100vw - 32px)", boxSizing: "border-box", "& .fui-Option": { whiteSpace: "normal", overflowWrap: "anywhere" } },
  // Next to the disabled Application Insights option.
  configActions: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  infoList: { margin: 0, paddingLeft: tokens.spacingHorizontalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
  // Right-aligned buttons, with "Test connection succeeded" under them on the right.
  actionArea: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: tokens.spacingVerticalXS },
  actions: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: tokens.spacingHorizontalS },
  // Text and spinner in the action row, centred on the buttons' 32 px height.
  actionText: { minHeight: "32px", display: "inline-flex", alignItems: "center" },
  muted: { color: tokens.colorNeutralForeground3 },
  messageBody: { minWidth: 0, overflowWrap: "anywhere" },

});

interface TestSetupProps {
  agent: ResponseTimeAgent;
  onStarted: (test: Benchmark) => void;
}

/** Run settings (response time input, prompt input) and prompts for one agent, then Start test. */
export function TestSetup({ agent, onStarted }: TestSetupProps) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  // Re-read to find a new agent configuration (the agent's environment's agents carry their configurations).
  const { isFetching: agentsFetching } = useAgents(agent.environmentId);
  // New agent configuration side panel (saved in this app's Kit environment, then matched to the agent).
  const [configPanelOpen, setConfigPanelOpen] = useState(false);
  const promptInputId = useId("prompt-input");
  const [source, setSource] = useState<StartingPoint>("recent");
  const [testSetId, setTestSetId] = useState<string | undefined>(undefined);
  // Application Insights is the default when the agent has an agent configuration with its Application Insights details.
  const appInsightsAvailable = agent.dataSource === "appInsights";
  // The agent's configuration without Application Insights details (found by its bot ID) is updated, not added again;
  // Application Insights can still be chosen, and Test connection then says what's missing.
  const configToComplete = !appInsightsAvailable && agent.harness !== "githubCopilot" ? agent.incompleteConfigId : undefined;
  // The agent's configuration, with or without its Application Insights details.
  const configId = appInsightsAvailable ? agent.appInsightsConfigId : configToComplete;
  // The maker's choice; until they choose, the agent's default (Application Insights as soon as a configuration is found).
  const [chosenDataSource, setDataSource] = useState<DataSource | null>(null);
  const dataSource: DataSource = chosenDataSource === "appInsights" && !configId ? "transcripts" : chosenDataSource ?? agent.dataSource;
  const [checkedForConfig, setCheckedForConfig] = useState(false);
  // A configuration added elsewhere (the model-driven app) is found with the refresh button.
  const recheckConfig = () => { void queryClient.invalidateQueries({ queryKey: responseTimeKeys.agents() }); };
  const usesTestSet = source === "evaluation" || source === "kitTestSet";
  const { settings, isLoading: settingsLoading } = useResponseTimeSettings();
  const { maxPrompts, runCount } = settings;

  const recent = useRecentPrompts(agent.id, source === "recent" && !settingsLoading, maxPrompts);
  const evalSets = useEvaluationSets(agent.id, source === "evaluation");
  const evalPrompts = useEvaluationPrompts(agent.id, source === "evaluation" ? testSetId : undefined);
  const kitSets = useKitTestSets(agent.id, source === "kitTestSet");
  const kitPrompts = useKitTestPrompts(agent.id, source === "kitTestSet" ? testSetId : undefined);
  const start = useStartBenchmark();
  // Agent time from Application Insights: Test connection must pass for this agent configuration before Start run. A pass
  // earlier in this browser session (here, or in the agent configuration panel) counts: Test connection is then disabled.
  const connectionTest = useTestAgentConfiguration();
  const connectionTested = useConnectionTested(configId);
  const needsConnectionTest = dataSource === "appInsights";
  const connectionState: ConnectionTestState = connectionTest.isPending ? "testing"
    : connectionTested ? "passed"
    : connectionTest.isError ? "failed" : "notTested";
  const showConnectionTest = needsConnectionTest && Boolean(configId);
  const waitingForConnection = needsConnectionTest && connectionState !== "passed";
  const testConnection = () => {
    if (!configId) return;
    connectionTest.mutate(configId, {
      // Its details were added meanwhile (e.g. in the model-driven app): the agent is read again with them.
      onSuccess: () => { if (configToComplete) recheckConfig(); },
    });
  };
  // The error is above the run settings; Start run is below the prompts.
  const startErrorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (start.error) startErrorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [start.error]);

  const sets = source === "kitTestSet" ? kitSets : evalSets;
  const setPrompts = source === "kitTestSet" ? kitPrompts : evalPrompts;
  const loaded = source === "recent" ? recent.data?.prompts : setPrompts.data;
  const list = usePromptList(usesTestSet ? `${source}:${testSetId ?? ""}` : "recent", loaded, maxPrompts);
  const listQuery = source === "recent" ? recent : sets.isError ? sets : setPrompts;
  const listLoading = settingsLoading || (source === "recent" ? recent.isLoading : setPrompts.isLoading);
  const listError = listQuery.isError ? listQuery.error : null;
  // What a run would be started with; after a start, Start run stays disabled until one of these changes.
  const signature = JSON.stringify([dataSource, source, testSetId ?? "", list.selectedPrompts.map((p) => p.text)]);
  const [startedSignature, setStartedSignature] = useState<string | null>(null);
  const started = startedSignature === signature;
  const canStart = list.selected.size > 0 && list.selected.size <= maxPrompts && !start.isPending && !started && !settingsLoading
    && (!needsConnectionTest || connectionState === "passed");
  const setOption = source === "recent" ? undefined : TEST_SET_OPTIONS[source];
  const testSetName = usesTestSet ? sets.data?.find((s) => s.id === testSetId)?.name : undefined;
  const loadingLabel = !usesTestSet ? "Loading prompts from conversation transcripts"
    : testSetName ? `Loading prompts from the test set "${testSetName}"` : "Loading prompts from the test set";

  const emptyText = setOption && !testSetId
    ? setOption.empty
    : usesTestSet
      ? "This test set has no questions. Add your own prompts."
      : "No conversations in the last 30 days. Add your own prompts.";

  const changeSource = (next: StartingPoint) => {
    if (next === source) return;
    setSource(next);
    setTestSetId(undefined);
  };

  const handleStart = () => {
    if (!canStart) return;
    // mutateAsync, not mutate's onSuccess: leaving the page while the run starts must still open its progress (the runner
    // is app-wide), otherwise the run is created but nothing shows it.
    start.mutateAsync({
      agentId: agent.id,
      prompts: list.selectedPrompts.map((p) => ({ text: p.text, source: p.source })),
      dataSource,
    }).then((test) => { setStartedSignature(signature); onStarted(test); }, () => {
      // Shown by the error message bar while the page is open.
    });
  };

  const startButton = <Button appearance="primary" disabledFocusable={!canStart} onClick={handleStart}>Start run</Button>;

  // The agent's configuration record, opened in this Kit's model-driven app (else the configurations list).
  const configName = appInsightsAvailable ? agent.appInsightsConfigName : agent.incompleteConfigName;
  const configUrl = buildMdaUrl(`pagetype=entityrecord&etn=cat_copilotconfiguration&id=${configId}`);
  const configLink = configUrl
    ? <Link inline target="_blank" rel="noopener noreferrer" href={configUrl}>{configName}</Link>
    : <Link inline onClick={() => navigateToMda(mdaPages.agentConfigList)}>{configName}</Link>;

  const responseTimeInfo = (
    <ul className={styles.infoList}>
      <li>Conversation transcripts: the time is read from the transcript Copilot Studio saves for each conversation.</li>
      <li>
        Application Insights: the time is read from the agent&apos;s telemetry. The agent must send it there (in Copilot Studio,
        Settings › Advanced › Application Insights).
      </li>
      <li>
        {agent.harness === "githubCopilot"
          ? <>Microsoft Copilot Harness agents are always measured with conversation transcripts.</>
          : appInsightsAvailable
            ? <>Agent configuration: {configLink}.</>
            : configToComplete
              ? <>The agent configuration {configLink} has no Application Insights details yet. Select <strong>Update agent configuration</strong> to add them.</>
              : <>To use Application Insights, select <strong>New agent configuration</strong> and add the agent&apos;s Application Insights details.</>}
      </li>
    </ul>
  );

  const testSetPicker = (option: TestSetSource) => {
    const o = TEST_SET_OPTIONS[option];
    const hint = sets.isLoading ? "Loading test sets" : sets.data?.length === 0 ? o.none : undefined;
    // A Fluent Dropdown, not a native Select: the browser draws a Select's list as wide as its longest option, past the
    // card and off a phone's screen. No visible label: the option right above already names the source; the Dropdown
    // keeps an accessible name.
    const label = (s: { name: string; caseCount: number }) => `${s.name} (${s.caseCount} test cases)`;
    const chosen = sets.data?.find((s) => s.id === testSetId);
    return (
      <Field className={styles.testSet} hint={hint}>
        <Dropdown className={styles.testSetDropdown} aria-label={o.picker} placeholder="Select a test set" disabled={!sets.data?.length}
          value={chosen ? label(chosen) : ""} selectedOptions={testSetId ? [testSetId] : []}
          onOptionSelect={(_, d) => setTestSetId(d.optionValue || undefined)} listbox={{ className: styles.testSetList }}>
          {(sets.data ?? []).map((s) => <Option key={s.id} value={s.id} text={label(s)}>{label(s)}</Option>)}
        </Dropdown>
      </Field>
    );
  };

  return (
    <>
      <AgentConfigurationDrawer agent={agent} open={configPanelOpen} onClose={() => setConfigPanelOpen(false)} onSaved={() => { setDataSource(null); start.reset(); connectionTest.reset(); }}
        existingId={configId} />
      {start.isError && (
        <MessageBar ref={startErrorRef} intent="error" layout="multiline">
          <MessageBarBody className={styles.messageBody}>
            <MessageBarTitle>The run couldn't be started</MessageBarTitle>
            {start.error.message}
            <ErrorDetails error={start.error} />
          </MessageBarBody>
          <MessageBarActions containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => start.reset()} />}>

            <Button onClick={handleStart}>Retry</Button>
          </MessageBarActions>
        </MessageBar>
      )}
      {settings.readError && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody className={styles.messageBody}>{settings.readError}</MessageBarBody>
        </MessageBar>
      )}
      <SectionCard title="Run settings"
        description={`Each prompt is sent ${runCount} times (Run000 to Run${String(runCount - 1).padStart(3, "0")}), ${WAIT_BETWEEN_RUNS_MINUTES === 1 ? "1 minute" : `${WAIT_BETWEEN_RUNS_MINUTES} minutes`} apart. Up to ${maxPrompts} prompts can be selected. Change both in Settings.`}>
        <div className={styles.settings}>
          <div className={styles.column}>
            <InfoLabel className={styles.groupLabel} info={responseTimeInfo} infoButton={{ inline: false, "aria-label": "About response time input" }}>
              Response time input
            </InfoLabel>
            <RadioGroup className={styles.radioGroup} aria-label="Response time input" value={dataSource} onChange={(_, d) => setDataSource(d.value as DataSource)}>
              <Radio value="transcripts" label="Conversation transcripts" />
              {/* The agent's configuration is updated (found by its bot ID); without one, the way to add one sits on the option's own line. */}
              <div className={styles.option}>
                <Radio value="appInsights" label="Application Insights" disabled={!configId} />
                {configId && (
                  <Link as="button" aria-haspopup="dialog" onClick={() => setConfigPanelOpen(true)}>Update agent configuration</Link>
                )}
                {!configId && agent.harness !== "githubCopilot" && (
                  <span className={styles.configActions}>
                    <Link as="button" aria-haspopup="dialog" onClick={() => setConfigPanelOpen(true)}>New agent configuration</Link>
                    <Tooltip content="Check again for an agent configuration" relationship="label" withArrow>
                      <Button size="small" appearance="subtle" disabledFocusable={agentsFetching}
                        icon={agentsFetching ? <Spinner size="extra-tiny" /> : <ArrowClockwise16Regular />}
                        onClick={() => { setCheckedForConfig(true); recheckConfig(); }} />
                    </Tooltip>
                  </span>
                )}
                {checkedForConfig && !agentsFetching && !configId && agent.harness !== "githubCopilot" && (
                  <Caption1 className={styles.muted} role="status">
                    No agent configuration was found for this agent yet.
                  </Caption1>
                )}
              </div>

            </RadioGroup>
          </div>

          <div className={styles.column}>
            <Body1 id={promptInputId} className={styles.groupLabel}>Prompt input</Body1>
            <RadioGroup className={styles.radioGroup} aria-labelledby={promptInputId} value={source} onChange={(_, d) => changeSource(d.value as StartingPoint)}>
              <div className={styles.option}>
                <Radio value="recent" label="Conversation transcripts" />
                <InfoButton size="small" inline={false} aria-label="About conversation transcripts as prompt input"
                  info={`The ${maxPrompts} most common first questions in the agent's conversations of the last 30 days. Each is sent as a new conversation.`} />
              </div>
              {(Object.keys(TEST_SET_OPTIONS) as TestSetSource[]).map((option) => (
                <div key={option} className={styles.row}>
                  <div className={styles.option}>
                    <Radio value={option} label={TEST_SET_OPTIONS[option].label} />
                  </div>
                  {source === option && testSetPicker(option)}
                </div>
              ))}
            </RadioGroup>
          </div>
        </div>
      </SectionCard>

      {listError && (
        <MessageBar intent="error" layout="multiline">
          <MessageBarBody className={styles.messageBody}>
            <MessageBarTitle>Prompts couldn&apos;t be loaded</MessageBarTitle>
            {listError.message}
            <ErrorDetails error={listError} />
          </MessageBarBody>
          <MessageBarActions><Button onClick={() => listQuery.refetch()}>Retry</Button></MessageBarActions>
        </MessageBar>
      )}
      <PromptsGrid list={list} emptyText={emptyText} showPersonalDataWarning={source === "recent"} runCount={runCount} showSeenCount={source === "recent"}
        loading={listLoading} loadingLabel={loadingLabel} />

      {/* The reason Test connection failed, just above it. */}
      {showConnectionTest && connectionState === "failed" && <ConnectionTestFailure error={connectionTest.error as ConnectionTestError | null} />}
      <div className={styles.actionArea}>
        <div className={styles.actions}>
          {start.isPending && <Spinner className={styles.actionText} size="tiny" label="Starting run" labelPosition="after" />}
          {!canStart && !start.isPending && !started && !start.isError && !settingsLoading && (list.selected.size === 0 || list.selected.size > maxPrompts) && (
            <Body1 className={mergeClasses(styles.muted, styles.actionText)}>Select 1 to {maxPrompts} prompts to start.</Body1>
          )}
          {/* Test connection first, then the Start run it enables (a deliberate exception to Fluent's primary-first order). */}
          {showConnectionTest && (
            <TestConnectionButton state={connectionState} onTest={testConnection} disabled={start.isPending}
              hint={connectionState === "passed"
                ? "The connection test already succeeded for this agent configuration in this session."
                : "Checks that Application Insights can be read with this agent's configuration."} />
          )}
          {waitingForConnection ? (
            // Explains why Start run is disabled (a disabled-focusable button still shows its tooltip).
            <Tooltip relationship="description" withArrow content="Start run is enabled when the Application Insights connection test succeeds. Select Test connection first.">
              {startButton}
            </Tooltip>
          ) : startButton}
        </div>
        {showConnectionTest && <TestConnectionStatus state={connectionState} />}
      </div>
    </>
  );
}
