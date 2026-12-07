import type {
  AgentEnvironment,
  AgentIconTarget,
  AgentLiveDetails,
  Benchmark,
  CandidatePrompt,
  EvaluationTestSet,
  AgentConfigurationDetails,
  NewAgentConfigurationInput,
  NewBenchmarkInput,
  RecentPromptsResult,
  ResponseTimeAgent,
  ResponseTimeSettings,
  RunSteps,
  RunStepsTarget,
  RunnerFlowRun,
} from "../models/types";
import type { AgentDebuggerApp } from "../utils/agentDebuggerLink";
import type { AnalysisStart } from "../utils/runnerFlowRun";

/**
 * Data contract for Advanced Testing › Response time. The prototype uses the mock
 * implementation; the Dataverse implementation (response-time tables, agent
 * configurations, transcripts, evaluation test sets) replaces it later
 * without changing screens or hooks.
 */
export interface IResponseTimeService {
  /** Environments with Dataverse the signed-in user can open (Power Apps for Makers), by name. */
  listEnvironments(): Promise<AgentEnvironment[]>;
  /**
   * The active agents of one environment, read live from its bots table (current name, published state, template),
   * each with its agent-time data source (Application Insights when a Kit agent configuration matches it).
   */
  listAgents(environmentId: string): Promise<ResponseTimeAgent[]>;
  /** The most recent tests, newest first, with their results (Tests grid, per-agent history). */
  listBenchmarks(): Promise<Benchmark[]>;
  getBenchmark(id: string): Promise<Benchmark | null>;
  /**
   * Agent icons (bots.iconbase64, as data URLs) and current names (bots.name) keyed by agent key, read from each agent's
   * own environment, so a run shows its agent's current name. Agents whose environment can't be read are left out.
   */
  getAgentLiveDetails(agents: AgentIconTarget[]): Promise<AgentLiveDetails>;
  /** The Admin app (Agent Debugger) of the environment this app runs in; null when it isn't installed there. */
  getAgentDebuggerApp(): Promise<AgentDebuggerApp | null>;
  /**
   * The run of the runner flow that sent `analysis`'s prompts, in Power Automate (`others`: other recent analyses, to tell
   * runs started close together apart). The flow's run history when the run can't be identified; null when the runner
   * flow isn't found in the environment this app runs in.
   */
  getRunnerFlowRun(analysis: AnalysisStart, others: AnalysisStart[]): Promise<RunnerFlowRun | null>;
  /** Environment the app runs in; its agents are listed first when picking an agent (as in Agent Debugger). */
  getCurrentEnvironmentId(): Promise<string | null>;
  /** Global settings (environment variables): most prompts per test and runs per test. */
  getSettings(): Promise<ResponseTimeSettings>;

  /** Most frequent first messages of the last 30 days' conversations (at most `limit`), from transcripts or Application Insights. */
  getRecentPrompts(agentId: string, limit: number): Promise<RecentPromptsResult>;
  listEvaluationTestSets(agentId: string): Promise<EvaluationTestSet[]>;
  /** Unique user questions from an evaluation test set (evaluations are not run). */
  getEvaluationPrompts(agentId: string, testSetId: string): Promise<CandidatePrompt[]>;
  /** Copilot Studio Kit test sets of the Kit environment the app runs in (not tied to an agent); sets without single-message test cases aren't listed. */
  listKitTestSets(agentId: string): Promise<EvaluationTestSet[]>;
  /** Unique test utterances of a Kit test set (the Kit test run is not started). */
  getKitTestPrompts(agentId: string, testSetId: string): Promise<CandidatePrompt[]>;

  /**
   * Starts a test. With agent time from Application Insights, the setup page's Test connection must pass first
   * (testAgentConfiguration); Start run is enabled only then.
   */
  startBenchmark(input: NewBenchmarkInput): Promise<Benchmark>;
  /** Deletes tests and their results; returns how many were removed. */
  deleteBenchmarks(ids: string[]): Promise<number>;
  /**
   * Creates a Kit agent configuration of type Response Analyzer in the environment this app runs in (after Test connection
   * passed) and returns its id.
   */
  createAgentConfiguration(input: NewAgentConfigurationInput): Promise<string>;
  /** An existing agent configuration of this Kit, without its secret. */
  getAgentConfiguration(id: string): Promise<AgentConfigurationDetails>;
  /** Saves changes to an existing agent configuration (after Test connection passed); an empty secret keeps the saved one. */
  updateAgentConfiguration(id: string, input: NewAgentConfigurationInput): Promise<void>;
  /**
   * Test connection in the agent configuration panel: reads the top custom event with its Application Insights details
   * (`existingId`: the configuration being updated, for its saved secret). Nothing is saved; AppInsightsCheckError on failure.
   */
  testAgentConfigurationInput(input: NewAgentConfigurationInput, existingId?: string): Promise<void>;
  /** Test connection on the setup page: reads the top custom event with the agent's saved configuration. */
  testAgentConfiguration(id: string): Promise<void>;
  /** Stops a running test: the runner flow skips the remaining runs; finished runs are kept. */
  cancelBenchmark(id: string): Promise<void>;

  /**
   * Timed steps of one run's measured message: from Application Insights when the target has `appInsights` (status
   * "notLogged" until the events arrive), otherwise from its conversation transcript in the agent's environment (the
   * agent's own transcript, not a connected agent's; status "notSaved" until Copilot Studio saves it).
   */
  getRunSteps(target: RunStepsTarget): Promise<RunSteps>;
  /** Display names of the agent's components by schema name (botcomponents in its environment); missing names are left out. */
  getComponentNames(environmentUrl: string, schemaNames: string[]): Promise<Record<string, string>>;

  /** Prototype only: completes the running run so progress can be reviewed. */
  simulateNextRun?(benchmarkId: string): Promise<Benchmark | null>;
}
