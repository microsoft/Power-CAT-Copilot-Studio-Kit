/**
 * React Query hooks for Advanced Testing › Response Analyzer. Screens use only these hooks;
 * the hooks use only IResponseTimeService (Dataverse in Power Apps, sample data in plain Vite).
 */
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AgentIconTarget, Benchmark, NewAgentConfigurationInput, NewBenchmarkInput, ResponseTimeSettings, RunSteps, RunStepsTarget } from "../models/types";
import { DEFAULT_MAX_PROMPTS, DEFAULT_RUN_COUNT } from "../models/types";
import { responseTimeService } from "../services";
import { usesTypedSecret } from "../utils/agentConfigurationForm";
import { analysisGroup } from "../utils/runnerFlowRun";
import { markConnectionTested } from "./useConnectionTested";

const root = ["advanced-testing", "response-time"] as const;

export const responseTimeKeys = {
  root,
  /** Every environment's agents (for invalidation); `agentsIn` is one environment's. */
  agents: () => [...root, "agents"] as const,
  agentsIn: (environmentId: string) => [...root, "agents", environmentId.toLowerCase()] as const,
  environments: () => [...root, "environments"] as const,
  agentDebuggerApp: () => [...root, "agent-debugger-app"] as const,
  /** An analysis's runner flow run: looked up again when its status or the analyses started with it change. */
  runnerFlowRun: (id: string, status: string, groupIds: string[]) => [...root, "runner-flow-run", id, status, ...groupIds] as const,
  tests: () => [...root, "tests"] as const,
  benchmarks: () => [...root, "tests", "list"] as const,
  benchmark: (id: string) => [...root, "tests", "one", id] as const,
  recentPrompts: (agentId: string, limit: number) => [...root, "recent-prompts", agentId, limit] as const,
  settings: () => [...root, "settings"] as const,
  evaluationSets: (agentId: string) => [...root, "evaluation-sets", agentId] as const,
  evaluationPrompts: (agentId: string, testSetId: string) => [...root, "evaluation-prompts", agentId, testSetId] as const,
  kitTestSets: (agentId: string) => [...root, "kit-test-sets", agentId] as const,
  kitTestPrompts: (agentId: string, testSetId: string) => [...root, "kit-test-prompts", agentId, testSetId] as const,
  runSteps: (agentId: string, conversationId: string, source: string) => [...root, "run-steps", agentId, conversationId, source] as const,
  componentNames: (environmentUrl: string, schemaNames: string[]) => [...root, "component-names", environmentUrl, ...schemaNames] as const,
  agentConfiguration: (id: string) => [...root, "agent-configuration", id] as const,
};

/**
 * Running tests change as the flows write results, so they are polled; the list less often than one test. A running
 * test is polled every 10 s, also while the page is hidden, so the progress dialog is never more than a few seconds
 * behind the flow (one small read per poll).
 */
const LIST_POLL_MS = 60_000;
const TEST_POLL_MS = 10_000;
const isActive = (b: Benchmark) => b.status === "running";

/** Environments the signed-in user can open; they rarely change while the page is open. */
export function useEnvironments() {
  return useQuery({ queryKey: responseTimeKeys.environments(), queryFn: () => responseTimeService.listEnvironments(), staleTime: 10 * 60_000 });
}

/** One environment's agents, read live from its bots table; disabled until an environment is known. */
export function useAgents(environmentId: string | null | undefined) {
  return useQuery({
    queryKey: responseTimeKeys.agentsIn(environmentId ?? ""),
    queryFn: () => responseTimeService.listAgents(environmentId as string),
    enabled: Boolean(environmentId),
  });
}

export function useBenchmarks() {
  return useQuery({
    queryKey: responseTimeKeys.benchmarks(),
    queryFn: () => responseTimeService.listBenchmarks(),
    refetchInterval: (query) => (query.state.data?.some(isActive) ? LIST_POLL_MS : false),
  });
}

export function useBenchmark(id: string | undefined) {
  return useQuery({
    queryKey: responseTimeKeys.benchmark(id ?? ""),
    queryFn: () => responseTimeService.getBenchmark(id as string),
    enabled: Boolean(id),
    refetchInterval: (query) => (query.state.data && isActive(query.state.data) ? TEST_POLL_MS : false),
    refetchIntervalInBackground: true,
  });
}

/** Several tests, each polled while it runs (the progress runner follows more than one at a time). */
export function useBenchmarksById(ids: string[]) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: responseTimeKeys.benchmark(id),
      queryFn: () => responseTimeService.getBenchmark(id),
      refetchInterval: (query: { state: { data?: Benchmark | null } }) => (query.state.data && isActive(query.state.data) ? TEST_POLL_MS : false),
      refetchIntervalInBackground: true,
    })),
  });
}

/** Agent icons and current names keyed by agent key; cached like Model Assessment's icons (10 minutes). */
export function useAgentLiveDetails(agents: AgentIconTarget[]) {
  const targets = [...new Map(agents.filter((a) => a.environmentUrl).map((a) => [a.agentId, a])).values()]
    .sort((a, b) => a.agentId.localeCompare(b.agentId));
  return useQuery({
    queryKey: [...root, "agent-live-details", targets.map((t) => t.agentId)] as const,
    queryFn: () => responseTimeService.getAgentLiveDetails(targets),
    enabled: targets.length > 0,
    staleTime: 10 * 60_000,
  });
}

/** The app's own environment id (agents there are listed first); it doesn't change while the app is open. */
export function useCurrentEnvironmentId() {
  return useQuery({
    queryKey: [...root, "current-environment"] as const,
    queryFn: () => responseTimeService.getCurrentEnvironmentId(),
    staleTime: Infinity,
    retry: false,
  });
}

/** Global settings (environment variables). Until they load, the defaults (15 prompts, 9 runs) apply. */
export function useResponseTimeSettings() {
  const query = useQuery({
    queryKey: responseTimeKeys.settings(), queryFn: () => responseTimeService.getSettings(),
    // Defaults used because the settings couldn't be read: read them again next time instead of keeping the defaults.
    staleTime: (q: { state: { data?: ResponseTimeSettings } }) => (q.state.data?.readError ? 0 : 5 * 60_000),
  });
  const settings: ResponseTimeSettings = query.data ?? { maxPrompts: DEFAULT_MAX_PROMPTS, runCount: DEFAULT_RUN_COUNT };
  return { ...query, settings };
}


/** Most asked questions, at most `limit` (the "Prompts per test" setting). */
export function useRecentPrompts(agentId: string | undefined, enabled: boolean, limit: number) {
  return useQuery({
    queryKey: responseTimeKeys.recentPrompts(agentId ?? "", limit),
    queryFn: () => responseTimeService.getRecentPrompts(agentId as string, limit),
    enabled: enabled && Boolean(agentId),
  });
}

export function useEvaluationSets(agentId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: responseTimeKeys.evaluationSets(agentId ?? ""),
    queryFn: () => responseTimeService.listEvaluationTestSets(agentId as string),
    enabled: enabled && Boolean(agentId),
  });
}

export function useEvaluationPrompts(agentId: string, testSetId: string | undefined) {
  return useQuery({
    queryKey: responseTimeKeys.evaluationPrompts(agentId, testSetId ?? ""),
    queryFn: () => responseTimeService.getEvaluationPrompts(agentId, testSetId as string),
    enabled: Boolean(testSetId),
  });
}

export function useKitTestSets(agentId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: responseTimeKeys.kitTestSets(agentId ?? ""),
    queryFn: () => responseTimeService.listKitTestSets(agentId as string),
    enabled: enabled && Boolean(agentId),
    // A Kit that isn't installed or a missing permission is permanent; retrying only delays the message.
    retry: (failures, error) => failures < 1 && (error as { retryable?: boolean }).retryable !== false,
  });
}

export function useKitTestPrompts(agentId: string, testSetId: string | undefined) {
  return useQuery({
    queryKey: responseTimeKeys.kitTestPrompts(agentId, testSetId ?? ""),
    queryFn: () => responseTimeService.getKitTestPrompts(agentId, testSetId as string),
    enabled: Boolean(testSetId),
  });
}

/** Refreshes test queries only; prompt discovery (transcripts / App Insights) is not re-run. */
function useInvalidateTests() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: responseTimeKeys.tests() });
}

export function useStartBenchmark() {
  const invalidate = useInvalidateTests();
  return useMutation({
    mutationFn: (input: NewBenchmarkInput) => responseTimeService.startBenchmark(input),
    onSuccess: () => invalidate(),
  });
}

/**
 * The panel found that the agent already has a configuration (AgentConfigurationConflictError "agent"): the agents are
 * read again, so the setup page offers Update agent configuration once the panel is closed.
 */
const isAgentConflict = (error: unknown) => (error as { conflict?: unknown } | null)?.conflict === "agent";

/**
 * Creates a Response Analyzer agent configuration, then re-reads the agents so the new configuration is matched. The
 * panel saves only after Test connection passed for its details, so it counts as tested for the rest of the session.
 */
export function useCreateAgentConfiguration() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewAgentConfigurationInput) => responseTimeService.createAgentConfiguration(input),
    onSuccess: (id) => {
      markConnectionTested(id);
      return queryClient.invalidateQueries({ queryKey: responseTimeKeys.agents() });
    },
    onError: (error) => { if (isAgentConflict(error)) void queryClient.invalidateQueries({ queryKey: responseTimeKeys.agents() }); },
  });
}

/** An existing agent configuration for Update agent configuration; read fresh each time the panel opens. */
export function useAgentConfiguration(id: string | undefined) {
  return useQuery({
    queryKey: responseTimeKeys.agentConfiguration(id ?? ""),
    queryFn: () => responseTimeService.getAgentConfiguration(id as string),
    enabled: Boolean(id),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

/**
 * Saves an agent configuration's changes, then re-reads the agents (its name and Application Insights id may have
 * changed). Saved only after Test connection passed for its details, so it counts as tested for the rest of the session.
 */
export function useUpdateAgentConfiguration() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: NewAgentConfigurationInput }) =>
      responseTimeService.updateAgentConfiguration(id, input),
    onSuccess: (_, { id }) => {
      markConnectionTested(id);
      return queryClient.invalidateQueries({ queryKey: responseTimeKeys.agents() });
    },
  });
}

/**
 * Test connection in the agent configuration panel (nothing is saved). With the saved secret, the saved configuration
 * itself was tested, so the run page doesn't need another test in this session.
 */
export function useTestAgentConfigurationInput() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, existingId }: { input: NewAgentConfigurationInput; existingId?: string }) =>
      responseTimeService.testAgentConfigurationInput(input, existingId),
    onSuccess: (_, { input, existingId }) => {
      if (existingId && !usesTypedSecret(input)) markConnectionTested(existingId);
    },
    onError: (error) => { if (isAgentConflict(error)) void queryClient.invalidateQueries({ queryKey: responseTimeKeys.agents() }); },
  });
}

/** Test connection on the setup page, with the agent's saved configuration; a pass counts for the rest of the session. */
export function useTestAgentConfiguration() {
  return useMutation({
    mutationFn: (id: string) => responseTimeService.testAgentConfiguration(id),
    onSuccess: (_, id) => markConnectionTested(id),
  });
}

export function useCancelBenchmark() {
  const invalidate = useInvalidateTests();
  return useMutation({
    mutationFn: (id: string) => responseTimeService.cancelBenchmark(id),
    onSettled: () => invalidate(),
  });
}

export function useDeleteBenchmarks() {
  const invalidate = useInvalidateTests();
  return useMutation({
    mutationFn: (ids: string[]) => responseTimeService.deleteBenchmarks(ids),
    // Deletes run one by one; refresh even when one fails part-way.
    onSettled: () => invalidate(),
  });
}

/** Sample data only. */
export function useSimulateNextRun() {
  const invalidate = useInvalidateTests();
  return useMutation({
    mutationFn: (benchmarkId: string) => responseTimeService.simulateNextRun?.(benchmarkId) ?? Promise.resolve(null),
    onSuccess: () => invalidate(),
  });
}

/**
 * A saved transcript or logged telemetry doesn't change, so a run's steps are kept for 30 minutes; "not saved yet" /
 * "not logged yet" is re-read on reopen.
 */
const RUN_STEPS_STALE_MS = 30 * 60_000;
const runStepsQuery = (target: RunStepsTarget) => ({
  queryKey: responseTimeKeys.runSteps(target.agentId, target.conversationId, target.appInsights ? "appInsights" : "transcripts"),
  queryFn: () => responseTimeService.getRunSteps(target),
  staleTime: (query: { state: { data?: RunSteps } }) => (query.state.data?.status === "notSaved" || query.state.data?.status === "notLogged" ? 0 : RUN_STEPS_STALE_MS),
  // Kept after the panel closes, so reopening a run within the page visit doesn't read the transcript again.
  gcTime: RUN_STEPS_STALE_MS,
  retry: false,
});

const NO_RUN: RunStepsTarget = { environmentUrl: "", agentId: "", conversationId: "" };

/** Timed steps of one run (Run details); disabled without a target. */
export function useRunSteps(target: RunStepsTarget | null) {
  return useQuery({ ...runStepsQuery(target ?? NO_RUN), enabled: Boolean(target) });
}

/** Timed steps of several runs (Compare runs), one query per target in the same order; shares the cache with useRunSteps. */
export function useRunStepsMany(targets: (RunStepsTarget | null)[]) {
  return useQueries({ queries: targets.map((t) => ({ ...runStepsQuery(t ?? NO_RUN), enabled: Boolean(t) })) });
}

const NO_NAMES: Record<string, string> = {};

/**
 * Display names of the components the steps ran (knowledge sources, tools, agents, topics). Names are only a label, so
 * a failed lookup falls back to readable schema names instead of an error.
 */
export function useComponentNames(environmentUrl: string | undefined, schemaNames: string[]): Record<string, string> {
  const sorted = [...new Set(schemaNames)].sort();
  const query = useQuery({
    queryKey: responseTimeKeys.componentNames(environmentUrl ?? "", sorted),
    queryFn: () => responseTimeService.getComponentNames(environmentUrl ?? "", sorted).catch(() => NO_NAMES),
    enabled: sorted.length > 0,
    staleTime: RUN_STEPS_STALE_MS,
    gcTime: RUN_STEPS_STALE_MS,
    retry: false,
  });
  return query.data ?? NO_NAMES;
}

/** The current environment's Admin app for Agent Debugger links; null (link hidden) when it isn't installed or can't be read. */
export function useAgentDebuggerApp() {
  return useQuery({
    queryKey: responseTimeKeys.agentDebuggerApp(),
    queryFn: () => responseTimeService.getAgentDebuggerApp().catch(() => null),
    staleTime: Infinity,
    retry: false,
  });
}

/**
 * A run reaches the run history in Dataverse a few minutes after it ends, and the runner flows keep running after an
 * analysis completes (they wait up to 30 minutes, then read the response times), so the link is looked up again for an hour.
 */
const RUNNER_RUN_POLL_MS = 60_000;
const RUNNER_RUN_RECORD_DELAY_MS = 60 * 60_000;

function finishedRecently(analysis: Benchmark): boolean {
  if (isActive(analysis)) return false;
  const finished = Date.parse(analysis.completedOn ?? analysis.updatedOn ?? "");
  return Number.isFinite(finished) && Date.now() - finished < RUNNER_RUN_RECORD_DELAY_MS;
}

/**
 * The run of the runner flow that sent `analysis`'s prompts, in Power Automate (`analyses`: the listed analyses, to tell
 * runs started close together apart; looked up once they're loaded). Null when the runner flow isn't found.
 */
export function useRunnerFlowRun(analysis: Benchmark | null | undefined, analyses: Benchmark[] | undefined) {
  const others = analysis && analyses ? analysisGroup(analysis, analyses).filter((a) => a !== analysis) : [];
  return useQuery({
    queryKey: responseTimeKeys.runnerFlowRun(analysis?.id ?? "", analysis?.status ?? "", others.map((a) => a.id)),
    queryFn: () => responseTimeService.getRunnerFlowRun(analysis as Benchmark, others).catch(() => null),
    enabled: Boolean(analysis && analyses),
    staleTime: 5 * 60_000,
    retry: false,
    refetchInterval: (query) => (analysis && query.state.data?.matched === false && finishedRecently(analysis) ? RUNNER_RUN_POLL_MS : false),
  });
}

