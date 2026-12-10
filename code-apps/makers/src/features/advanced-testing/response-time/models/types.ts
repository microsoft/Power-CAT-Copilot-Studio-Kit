/**
 * Agent Response Time — domain types (Advanced Testing › Response Analyzer).
 * A "Benchmark" is one analysis of an agent: the same prompts sent in a number of runs (Run000, Run001, ...;
 * "Number of runs" setting, 9 by default), one after another with WAIT_BETWEEN_RUNS_MINUTES between runs. Every run
 * counts in the statistics.
 */

export type DataSource = "appInsights" | "transcripts";
export type PromptSource = "recent" | "manual" | "evaluation" | "kitTestSet";
export type BenchmarkStatus = "running" | "completed" | "cancelled" | "failed";
export type RunStatus = "pending" | "running" | "complete" | "failed";
/** error: the agent answered with an error ("Error code:" in its reply, or an ErrorTraceData entry in the transcript). */
export type ResultStatus = "pending" | "success" | "failed" | "timeout" | "error";
/**
 * Agent time is read by the Response Analyzer | Enrich Agent Time (Child) flow, which the runner calls after the last
 * prompt (5 minutes for Application Insights, 30 for transcripts) and every 5 minutes until 45 minutes after it: pending
 * until found, unavailable when still missing then. It's the whole turn, from the agent receiving the prompt until it
 * completes the turn after its last reply (as the execution flow's time).
 */
export type AgentTimeStatus = "pending" | "done" | "unavailable";
/** "awaiting": some successful runs don't have their agent time yet, so the band isn't final. */
/** "error": fewer than 2 runs have an agent time because the agent answered with errors. */
export type CvBand = "red" | "amber" | "green" | "insufficient" | "awaiting" | "error";

/**
 * Runs per analysis (Run000, Run001, ...). Used when the setting (environment variable) is missing and for tests
 * created before the setting existed (their Runs column is empty).
 */
export const DEFAULT_RUN_COUNT = 9;
/** Most prompts that can be selected for one test, when the setting (environment variable) is missing. */
export const DEFAULT_MAX_PROMPTS = 15;
/**
 * Allowed setting values. Runs go up to 9 (Run000-Run008; the result table's Run index is
 * 0-8). With 1 run there is a mean but no SD or CV, which need at least 2 runs.
 */
export const RUN_COUNT_LIMITS = { min: 1, max: 9 } as const;
export const MAX_PROMPTS_LIMITS = { min: 1, max: 20 } as const;

/** Global Response Analyzer settings, stored in Dataverse environment variables. */
export interface ResponseTimeSettings {
  /** Most prompts that can be selected for a test. */
  maxPrompts: number;
  /** How many times each prompt is sent (runs Run000, Run001, ...). */
  runCount: number;
  /** Set when the settings couldn't be read and the defaults are used: why, for the user. */
  readError?: string;
}

/** "Run000–Run008" for 9 runs: the runs the statistics use (all of them). */
export function runsLabel(runCount: number): string {
  const pad = (n: number) => `Run${String(n).padStart(3, "0")}`;
  return runCount > 1 ? `${pad(0)}–${pad(runCount - 1)}` : pad(0);
}

/** Name of the page shown in the app (breadcrumb, title, Advanced Testing quick action). */
export const FEATURE_NAME = "Response Analyzer";
/** Route under Advanced Testing; the earlier `response-time` and `response-consistency` paths redirect here. */
export const FEATURE_PATH = "response-analyzer";
/** Label of the action that starts a test (grid button) and the title of the page it opens. */
export const START_ACTION = "Analyze";

export const BENCHMARK_STATUS_LABEL: Record<BenchmarkStatus, string> = {
  running: "Running", completed: "Completed", cancelled: "Cancelled", failed: "Failed",
};

export const DATA_SOURCE_LABEL: Record<DataSource, string> = {
  appInsights: "Application Insights",
  transcripts: "Conversation transcripts",
};

/** Prompt input options, as named on the Analyze page. */
export const PROMPT_SOURCE_LABEL: Record<PromptSource, string> = {
  recent: "Conversation transcripts",
  manual: "Own prompts",
  evaluation: "Copilot Studio evaluations",
  kitTestSet: "Copilot Agent Kit evaluations",
};

/** The flows run all runs of a test in one go, waiting this long after a run's last prompt before the next run. */
export const WAIT_BETWEEN_RUNS_MINUTES = 1;

export type AgentHarness = "standard" | "githubCopilot" | "copilotChat" | "unknown";

/** Key of an agent in one environment; bot ids repeat across environments when a solution is imported. */
export function agentKey(botId: string, environmentId: string): string {
  return `${botId.trim().toLowerCase()}@${environmentId.trim().toLowerCase()}`;
}

/** Bot id part of an agent key. */
export const botIdOf = (key: string): string => key.split("@")[0];
/** Environment id part of an agent key. */
export const environmentIdOf = (key: string): string => key.split("@")[1] ?? "";

/** An agent whose icon is shown: its agent key and environment URL. */
export interface AgentIconTarget {
  agentId: string;
  environmentUrl: string;
}

/**
 * Read live from each agent's environment (bots), keyed by agent key: the icon, and the current name (a run stores the
 * agent's name when it started).
 */
export interface AgentLiveDetails {
  icons: Record<string, string>;
  names: Record<string, string>;
}

/** A Power Platform environment with Dataverse that the signed-in user can open (Power Apps for Makers Get-Environments). */
export interface AgentEnvironment {
  /** Environment id: a GUID, or "Default-<tenant id>" for the default environment (the id agent keys and runs use). */
  id: string;
  name: string;
  /** Dataverse URL without a trailing slash. */
  url: string;
}

/** A Copilot Studio agent, read live from its environment's bots table. */
export interface ResponseTimeAgent {
  /** Unique key "<bot id>@<environment id>": the same bot id can exist in several environments (imported solutions). */
  id: string;
  /** Copilot Studio bot id, lower case. */
  botId: string;
  name: string;
  /** Bot schema name, used by Execute Agent and wait. */
  schemaName: string;
  environmentId: string;
  environmentName: string;
  /** Transcripts, evaluation test sets and Kit test sets are read from this environment. */
  environmentUrl: string;
  published: boolean;
  harness: AgentHarness;
  /** A customer conversation agent (template "conversationalai"), shown as "Customer conversation". */
  customerConversation?: boolean;
  /** Application Insights when an active Kit agent configuration with an App Insights id exists for this bot in this environment; otherwise transcripts. */
  dataSource: DataSource;
  /** That Agent Insights configuration (cat_copilotconfigurationid). */
  appInsightsConfigId?: string;
  appInsightsConfigName?: string;
  /**
   * Without one: the agent's active Response Analyzer or Agent Insights configuration that has no App Insights application
   * id. Update agent configuration completes it, so a second configuration isn't added for the agent.
   */
  incompleteConfigId?: string;
  incompleteConfigName?: string;
  /** Set when no runner can call the agent (not published, or a Copilot Chat agent). */
  notRunnableReason?: string;
}

/**
 * Why the runners can't call this agent, if they can't. Standard agents run through the cloud flow
 * (Execute Agent and wait); Microsoft Copilot Harness agents run through the Copilot Studio workflow (Run an agent).
 */
export function notRunnableReason(published: boolean, harness: AgentHarness): string | undefined {
  if (harness === "copilotChat") return "Copilot Chat agents can't be called from a flow";
  if (!published) return "Not published";
  return undefined;
}

/** Why the agent can't be analyzed and what to do, for the user; undefined when it can be. */
export function notRunnableMessage(agent: Pick<ResponseTimeAgent, "harness" | "published" | "notRunnableReason">): string | undefined {
  if (!agent.notRunnableReason) return undefined;
  if (agent.harness === "copilotChat") return "This agent can't be analyzed: Copilot Chat agents can't be called from a flow.";
  if (!agent.published) return "This agent can't be analyzed because it isn't published. Publish it in Copilot Studio, then try again.";
  return `This agent can't be analyzed: ${agent.notRunnableReason}.`;
}

/** "Powered by" label of an agent. */
export function poweredByLabel(agent: Pick<ResponseTimeAgent, "harness" | "customerConversation">): string {
  if (agent.customerConversation) return "Customer conversation";
  return { standard: "Standard", githubCopilot: "Microsoft Copilot Harness", copilotChat: "Copilot Chat", unknown: "Standard" }[agent.harness];
}

export interface CandidatePrompt {
  id: string;
  text: string;
  source: PromptSource;
  /** How often the question was asked in the last 30 days (recent activity only). */
  seenCount?: number;
}

/** A Copilot Studio evaluation test set or a Copilot Studio Kit test set. */
export interface EvaluationTestSet {
  id: string;
  name: string;
  caseCount: number;
}

export interface RecentPromptsResult {
  prompts: CandidatePrompt[];
}

export interface PromptRunResult {
  runIndex: number;
  status: ResultStatus;
  /** The agent's response time, read from Application Insights or the conversation transcript: the only timing used. */
  agentMs: number | null;
  agentTimeStatus: AgentTimeStatus;
  /** Where agentMs came from: the run's Data Source, except Microsoft Copilot Harness agents (always the transcript). */
  agentTimeSource: DataSource | null;
  /** Conversation of this call (cat_conversationid); opens the run in the Agent Debugger. */
  conversationId?: string | null;
  /** When the prompt was sent (cat_startedon). */
  startedOn?: string | null;
  /** Why the call failed or timed out, or why agent time wasn't found (cat_error). */
  error?: string | null;
  /** The agent's last reply to the prompt, as the runner flow saved it (cat_lastresponse). */
  reply?: string | null;
  /**
   * Copilot Credits that Run an agent reported for this call (cat_copilotcredits): Microsoft Copilot Harness agents only.
   * None for standard agents (Execute Agent and wait reports none) and for calls that failed before the agent answered.
   */
  credits?: number | null;
}

export interface BenchmarkPrompt {
  index: number;
  text: string;
  source: PromptSource;
  runs: PromptRunResult[];
}

export interface BenchmarkRun {
  index: number;
  status: RunStatus;
  startedOn: string | null;
}

export interface Benchmark {
  id: string;
  /** Agent key "<bot id>@<environment id>" (see ResponseTimeAgent.id). */
  agentId: string;
  agentName: string;
  /** How the agent is called (cat_agentharness); Microsoft Copilot Harness runs record each prompt call's Copilot Credits. */
  harness?: Extract<AgentHarness, "standard" | "githubCopilot">;
  /** Agent's environment (cat_environmenturl); its bots.iconbase64 is the agent icon. */
  environmentUrl?: string;
  dataSource: DataSource;
  status: BenchmarkStatus;
  /** When the run was created (it starts then). */
  startedOn: string;
  /** When the runner flow finished sending all the prompts (cat_completedon); none while running, or if cancelled or failed. */
  completedOn?: string | null;
  /** Running runs: the runner flow's last progress save (the next run starts WAIT_BETWEEN_RUNS_MINUTES after it). */
  updatedOn: string | null;
  /** Failed analyses: the step that failed, its error and the flow run name (cat_lasterror). */
  lastError?: string | null;
  /** Agent configuration (in this Kit) of an Application Insights analysis, for reading run steps. */
  appInsightsConfig?: { configId: string };
  runs: BenchmarkRun[];
  prompts: BenchmarkPrompt[];
}

/** An analysis's run of its runner flow in Power Automate (the runner sends the analysis's prompts). */
export interface RunnerFlowRun {
  url: string;
  /** False when the analysis's own run couldn't be identified: the link opens the flow's run history. */
  matched: boolean;
}

export interface NewBenchmarkInput {
  agentId: string;
  /** The prompts sent in every run (the runner flows send the "Number of runs" setting). */
  prompts: { text: string; source: PromptSource }[];
  /**
   * Where agent time is read from. Transcripts can always be chosen; Application Insights only when the agent has an
   * Agent Insights configuration (its default). Omitted = the agent's default.
   */
  dataSource?: DataSource;
}

/** The data source a new test uses: the chosen one, but Application Insights only when the agent supports it. */
export function effectiveDataSource(agentDefault: DataSource, chosen: DataSource | undefined): DataSource {
  return chosen === "transcripts" ? "transcripts" : agentDefault;
}

/**
 * What the results chart and Prompts table show: the agent's response time, or (Microsoft Copilot Harness analyses) the
 * Copilot Credits each call used.
 */
export type ResultsMetric = "time" | "credits";

/** Statistics over the agent time (Application Insights or transcript) of all runs (Run000–Run008). */
export interface PromptStats {
  n: number;
  mean: number | null;
  median: number | null;
  sd: number | null;
  cv: number | null;
  min: number | null;
  max: number | null;
  band: CvBand;
  outlierRunIndexes: number[];
  /** Successful measured runs whose agent time hasn't been read yet. */
  awaitingAgentTime: number;
}

/** What a step of a run did, for grouping and comparison (Run details, Compare runs). */
export type RunStepKind =
  | "setup" | "knowledge" | "tool" | "action" | "connectedAgent" | "childAgent" | "topic" | "reasoning" | "other";

/** One timed step of a run's execution flow, as Agent Debugger shows it. */
export interface RunStep {
  /** Plan step id, or a synthetic id for tool-server and reasoning steps. */
  id: string;
  name: string;
  /** Type as Agent Debugger labels it, e.g. "Knowledge", "Connected agent". */
  typeLabel: string;
  kind: RunStepKind;
  /** Milliseconds after the agent received the prompt. */
  startMs: number;
  durationMs: number;
  /** 0 = top level; 1 = inside a child agent's plan (not counted again in totals). */
  depth: number;
  /** False when the step had no end before the agent replied (e.g. a topic waiting for an answer); its time ends at the reply.
   * Not shown: only the time to the reply matters. */
  finished: boolean;
  /** Finished with a state other than "completed". */
  failed: boolean;
  /** Extra information, e.g. "2 knowledge sources". */
  detail?: string;
  /** Schema name of the step's own component (topic, tool, action, child or connected agent); shown by its display name. */
  component?: string;
  /** Where the step ran: knowledge sources searched or tool servers connected (component schema names). */
  sources?: string[];
  /** Position in the conversation transcript: the flow shows its cards in this order, as Agent Debugger does. */
  seq?: number;
  /** A connected agent's own conversation: its transcript's name contains this id (its steps are read from there). */
  childConversationId?: string;
  /** A Reasoning step's thought (Microsoft Copilot Harness ThinkingTrace). */
  thought?: string;
}

/**
 * A card Agent Debugger shows without a time in the execution flow: a variable set, an intent recognised, an error, a
 * condition branch taken, a topic only node traces record or generative answers outside a plan step. Not a step: it
 * takes no time of its own and isn't compared between runs.
 */
export interface RunEvent {
  id: string;
  /** Variable name, intent title, error code, branch or topic name. */
  name: string;
  /** "Scope: local" / "Variable assignment", "Intent Recognition", "Error", "Condition branch", "Topic", "Diagnostic". */
  typeLabel: string;
  /** Milliseconds after the agent received the prompt (after the reply for a topic run later, e.g. Inactive). */
  atMs: number;
  failed: boolean;
  /** Position in the conversation transcript (see RunStep.seq). */
  seq?: number;
}

/**
 * ready: steps found · notSaved: no transcript yet (saved about 30 minutes after the conversation) · notLogged: no
 * Application Insights events for the conversation yet (they arrive within minutes) · noSteps: only the message and
 * the reply are recorded (Microsoft Copilot Harness agents, classic topics) · noReply: no agent reply within 5 minutes
 * of the prompt.
 */
export type RunStepsStatus = "ready" | "notSaved" | "notLogged" | "noSteps" | "noReply";

export interface RunSteps {
  status: RunStepsStatus;
  /** Where the steps were read from; omitted = the conversation transcript. */
  source?: DataSource;
  /**
   * The whole turn the flow shows, the same window as the stored response time. From the transcript: prompt → end of the
   * turn as Agent Debugger times it (the agent's last reply within 5 minutes, or a moment later when the turn completes
   * or a step ends). From Application Insights: BotMessageReceived → last BotMessageSend.
   */
  totalMs: number | null;
  /**
   * Prompt → first agent reply, from the same source. Shorter than the last reply when the agent replied more than once
   * (e.g. a progress message first). Omitted = the same as lastReplyMs.
   */
  firstReplyMs?: number | null;
  /** Prompt → last agent reply within 5 minutes, from the same source. Omitted = the same as totalMs. */
  lastReplyMs?: number | null;
  /** Time order; nested steps follow their parent. */
  steps: RunStep[];
  /** 1-based number of the measured message in the conversation (context turns come before it). */
  turnNumber?: number;
  /** When the transcript stamps the measured prompt (epoch ms); places a connected agent's steps from its own transcript. */
  startedAtMs?: number;
  /** Untimed execution-flow cards (variables, intents, errors, condition branches, node-trace topics), in transcript order. */
  events?: RunEvent[];
}

/** Which conversation's steps to read. */
export interface RunStepsTarget {
  environmentUrl: string;
  /** Agent key "<bot id>@<environment id>". */
  agentId: string;
  conversationId: string;
  /** Stored agent time; used by the sample-data service to size its synthetic steps. */
  agentMs?: number | null;
  /** Set when the run's agent time comes from Application Insights: its steps are read from there too. */
  appInsights?: AppInsightsStepsSource;
}

/** The Agent Insights configuration an analysis reads Application Insights through, and when the call was sent. */
export interface AppInsightsStepsSource {
  /** cat_copilotconfigurationid. */
  configId: string;
  /** When the prompt was sent (cat_startedon); bounds the query. */
  startedOn: string;
}

/** Where an agent configuration's Application Insights secret is kept (cat_azureappinsightssecretlocationcode). */
export type SecretLocation = "dataverse" | "keyVault";

/**
 * A new Kit agent configuration (cat_copilotconfiguration) of type Response Analyzer, created from the Run settings side
 * panel with the columns the Agent Configuration form asks for with that type.
 */
export interface NewAgentConfigurationInput {
  name: string;
  agentName: string;
  /** Agent ID (botid). */
  agentId: string;
  dataverseUrl: string;
  environmentId?: string;
  agentSchemaName?: string;
  applicationId: string;
  tenantId: string;
  clientId: string;
  secretLocation: SecretLocation;
  /** With the secret in Dataverse. */
  secret?: string;
  /** With the secret in Key Vault: the environment variable that references it. */
  environmentVariable?: string;
}

/** An existing agent configuration, for Update agent configuration. Its secret is never sent to the browser. */
export interface AgentConfigurationDetails extends NewAgentConfigurationInput {
  id: string;
  /**
   * A secret is saved in Dataverse (left empty in the panel = kept). False for a configuration without App Insights
   * details, which has nothing to keep.
   */
  hasSecret: boolean;
}
