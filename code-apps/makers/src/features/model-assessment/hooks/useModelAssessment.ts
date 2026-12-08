/**
 * React Query hooks for Model Assessment.
 *
 * The four reads are independent Dataverse queries; they are fetched in
 * parallel and joined in memory (agent → runs → results → history) so the grid,
 * drawer and compare surfaces render from a single cached snapshot.
 */

import { useMemo } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getEvaluationResults,
  getEvaluationRuns,
  getModelHistory,
  getTestCaseDetails,
  getTestSetGraders,
  getTrackedAgents,
} from '../services/model-assessment-service';
import {
  type EvaluationResultVM,
  type EvaluationRunVM,
  type ModelHistoryVM,
  type TrackedAgentVM,
} from '../contracts/model-assessment';
import { withRunSummary } from '../contracts/comparison-utils';
import { withUniqueTestSetNames } from '../contracts/test-sets';
import { classificationGraderName } from '../contracts/test-set-graders';
import { getLiveAgentModel } from '../services/agent-discovery-service';
import { syncEligibleAgents } from '../services/agent-eligibility-service';
import { CURRENT_ORG, listAgentEnvironments, sameId, settleWithLimit, type AgentEnvironment } from '../services/agent-environments';

const GUID = /^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;

const KEYS = {
  agents: ['mat', 'tracked-agents'] as const,
  history: ['mat', 'model-history'] as const,
  runs: ['mat', 'evaluation-runs'] as const,
  results: ['mat', 'evaluation-results'] as const,
  testCases: ['mat', 'test-case-details'] as const,
  graders: ['mat', 'test-set-graders'] as const,
  liveModels: ['mat', 'live-models'] as const,
  eligibility: ['mat', 'eligibility'] as const,
  environments: ['mat', 'environments'] as const,
};

/** Live models are read in parallel, so the reads are limited. */
const LIVE_MODEL_CONCURRENCY = 6;

/** Environments the maker can pick, Kit environment first. */
export function useAgentEnvironments() {
  return useQuery({
    queryKey: KEYS.environments,
    queryFn: listAgentEnvironments,
    staleTime: 5 * 60_000,
  });
}

/** Whether a tracked agent is in the environment; agents tracked without one are in the Kit environment. */
export function isInEnvironment(agent: TrackedAgentVM, environment: AgentEnvironment): boolean {
  return environment.current
    ? (agent.organization ?? CURRENT_ORG) === CURRENT_ORG
    : sameId(agent.environmentId, environment.id);
}

export interface AssessmentData {
  agents: TrackedAgentVM[];
  history: ModelHistoryVM[];
  runs: EvaluationRunVM[];
  results: EvaluationResultVM[];
  /** The selected environment's agents could not be read. */
  environmentUnavailable: boolean;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: () => void;
}

// Reloads when the page opens or the app regains focus (at most every 30 seconds).
const AUTO_REFRESH = {
  staleTime: 30_000,
  refetchOnWindowFocus: true,
  refetchOnReconnect: false,
} as const;


/**
 * Assessment data for the agents in one environment. The page waits for the
 * environment list, so `environment` is undefined until the picker has one.
 */
export function useAssessmentData(environment?: AgentEnvironment): AssessmentData {
  const queryClient = useQueryClient();
  const queries = useQueries({
    queries: [
      { queryKey: KEYS.agents, queryFn: getTrackedAgents, ...AUTO_REFRESH },
      { queryKey: KEYS.history, queryFn: getModelHistory, ...AUTO_REFRESH },
      { queryKey: KEYS.runs, queryFn: getEvaluationRuns, ...AUTO_REFRESH },
      { queryKey: KEYS.results, queryFn: getEvaluationResults, ...AUTO_REFRESH },
    ],
  });

  const [agentsQ, historyQ, runsQ, resultsQ] = queries;

  // Tracks every eligible agent in the selected environment, then re-reads the tracked data.
  const eligibilityQ = useQuery({
    queryKey: [...KEYS.eligibility, environment?.id.toLowerCase() ?? '', environment?.organization ?? ''],
    queryFn: async () => {
      if (!environment) throw new Error('No environment selected');
      const sync = await syncEligibleAgents(agentsQ.data ?? [], environment);
      if (sync.changed) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: KEYS.agents }),
          queryClient.invalidateQueries({ queryKey: KEYS.history }),
        ]);
      }
      return { agents: sync.agents, unavailable: sync.unavailable };
    },
    enabled: agentsQ.isSuccess && Boolean(environment),
    ...AUTO_REFRESH,
  });

  const history = useMemo(() => historyQ.data ?? [], [historyQ.data]);
  const runs = useMemo(() => runsQ.data ?? [], [runsQ.data]);
  const rawResults = useMemo(() => resultsQ.data ?? [], [resultsQ.data]);
  const resultRunIds = useMemo(
    () => new Set(rawResults.flatMap((result) => result.runId ? [result.runId.toLowerCase()] : [])),
    [rawResults],
  );
  // Test cases and test sets are botcomponents of the agent's environment, so each
  // result is looked up in the environment of its run's agent.
  const organizationOf = useMemo(
    () => resultOrganization(agentsQ.data ?? [], runs),
    [agentsQ.data, runs],
  );
  const lookupReady = agentsQ.isSuccess && runsQ.isSuccess;
  // Every case is looked up: multi-turn cases need their full conversation, and
  // legacy results without a saved question need a current label.
  const caseLookups = useMemo(
    () => lookupsByOrganization(rawResults, organizationOf, (r) => r.testCaseId),
    [rawResults, organizationOf],
  );
  const needsLabels = useMemo(
    () => rawResults.some((r) => !r.question?.trim() && r.testCaseId),
    [rawResults],
  );

  const detailsQ = useQuery({
    queryKey: [...KEYS.testCases, caseLookups],
    queryFn: () => readByOrganization(caseLookups, getTestCaseDetails),
    enabled: lookupReady && caseLookups.length > 0,
    ...AUTO_REFRESH,
  });

  // Test sets with Business Classification results, to name each of their classification methods.
  const graderLookups = useMemo(
    () => lookupsByOrganization(rawResults, organizationOf, (r) =>
      /^customlabels(?:#\d+)?$/i.test(r.metric?.trim() ?? '') ? r.testSetId : undefined),
    [rawResults, organizationOf],
  );
  const gradersQ = useQuery({
    queryKey: [...KEYS.graders, graderLookups],
    queryFn: () => readByOrganization(graderLookups, getTestSetGraders),
    enabled: lookupReady && graderLookups.length > 0,
    ...AUTO_REFRESH,
  });

  // Each agent's live Copilot Studio model (read-only), for the agents in the selected environment.
  const liveTargets = useMemo(
    () => (environment ? agentsQ.data ?? [] : []).flatMap((a) =>
      environment && isInEnvironment(a, environment) && a.copilotAgentId && GUID.test(a.copilotAgentId)
        ? [{ key: a.id.toLowerCase(), botId: a.copilotAgentId, organization: a.organization ?? CURRENT_ORG }]
        : [])
      .sort((a, b) => a.key.localeCompare(b.key)),
    [agentsQ.data, environment],
  );
  const liveModelsQ = useQuery({
    queryKey: [...KEYS.liveModels, liveTargets.map((t) => `${t.key}|${t.organization.toLowerCase()}|${t.botId.toLowerCase()}`)],
    queryFn: () => getLiveModels(liveTargets),
    enabled: liveTargets.length > 0,
    ...AUTO_REFRESH,
  });

  const agents = useMemo(() => {
    const live = liveModelsQ.data;
    const eligible = eligibilityQ.data?.agents;
    if (!eligible) return [];
    // Only agents with a MODELCHECK evaluation or Kit configuration are shown.
    return (agentsQ.data ?? []).flatMap((agent) => {
      const key = agent.id.toLowerCase();
      const state = eligible[key];
      if (!state) return [];
      const summarized = { ...withRunSummary(agent, runs, resultRunIds, history), engines: state.engines };
      const liveModel = live?.[key];
      return [{ ...summarized, ...(liveModel ? { liveModel } : {}), ...(state.iconUrl ? { iconUrl: state.iconUrl } : {}) }];
    });
  }, [agentsQ.data, runs, resultRunIds, history, liveModelsQ.data, eligibilityQ.data]);
  const environmentUnavailable = eligibilityQ.data?.unavailable ?? false;

  const results = useMemo(() => {
    const map = detailsQ.data;
    const graders = gradersQ.data;
    const agentByRun = new Map(runs.map((run) => [run.id.toLowerCase(), run.agentId]));
    const named = graders
      ? rawResults.map((r) => {
        const grader = classificationGraderName(r.metric, r.reason, r.testSetId ? graders[lookupKey(organizationOf(r), r.testSetId)] : undefined);
        return grader ? { ...r, grader } : r;
      })
      : rawResults;
    if (!map) return withUniqueTestSetNames(named, agentByRun);
    return withUniqueTestSetNames(named.map((r) => {
      const details = r.testCaseId ? map[lookupKey(organizationOf(r), r.testCaseId)] : undefined;
      if (!details) return r;
      const saved = r.question?.trim();
      const [first] = details.questions;
      // The saved snapshot stays authoritative: the current conversation is only
      // used while it still starts with the saved question.
      const sameCase = !saved || !first || sameText(saved, first);
      const question = saved || first || details.name;
      const questions = sameCase && details.questions.length > 1 ? details.questions : undefined;
      const multiTurn = details.multiTurn || undefined;
      if (question === r.question && !questions && !multiTurn) return r;
      return { ...r, question, ...(questions ? { questions } : {}), ...(multiTurn ? { multiTurn } : {}) };
    }), agentByRun);
  }, [rawResults, detailsQ.data, gradersQ.data, runs, organizationOf]);

  return {
    agents,
    history,
    runs,
    results,
    environmentUnavailable,
    isLoading: queries.some((q) => q.isLoading) || !environment || eligibilityQ.isLoading,
    isError: queries.some((q) => q.isError) || eligibilityQ.isError || (needsLabels && detailsQ.isError),
    isFetching: queries.some((q) => q.isFetching) || detailsQ.isFetching || gradersQ.isFetching || liveModelsQ.isFetching || eligibilityQ.isFetching,
    refetch: () => {
      queries.forEach((q) => void q.refetch());
      if (environment) void eligibilityQ.refetch();
      if (lookupReady && caseLookups.length > 0) void detailsQ.refetch();
      if (lookupReady && graderLookups.length > 0) void gradersQ.refetch();
      if (liveTargets.length > 0) void liveModelsQ.refetch();
    },
  };
}

/** Organization of each result: its run's agent environment, else the Kit environment. */
function resultOrganization(
  agents: readonly TrackedAgentVM[],
  runs: readonly EvaluationRunVM[],
): (result: EvaluationResultVM) => string {
  const byAgent = new Map(agents.map((agent) => [agent.id.toLowerCase(), agent.organization ?? CURRENT_ORG]));
  const byRun = new Map(runs.map((run) => [
    run.id.toLowerCase(),
    (run.agentId && byAgent.get(run.agentId.toLowerCase())) || CURRENT_ORG,
  ]));
  return (result) => (result.runId && byRun.get(result.runId.toLowerCase())) || CURRENT_ORG;
}

/** Key of a looked-up record: botcomponent ids repeat across environments when a solution is imported. */
const lookupKey = (organization: string, id: string) => `${organization.toLowerCase()}|${id.toLowerCase()}`;

interface OrganizationLookup {
  organization: string;
  ids: string[];
}

/** The distinct ids each organization's results reference, in a stable order for query keys. */
function lookupsByOrganization(
  results: readonly EvaluationResultVM[],
  organizationOf: (result: EvaluationResultVM) => string,
  idOf: (result: EvaluationResultVM) => string | undefined,
): OrganizationLookup[] {
  const groups = new Map<string, { organization: string; ids: Set<string> }>();
  for (const result of results) {
    const id = idOf(result)?.toLowerCase();
    if (!id) continue;
    const organization = organizationOf(result);
    const key = organization.toLowerCase();
    const group = groups.get(key) ?? { organization, ids: new Set<string>() };
    group.ids.add(id);
    groups.set(key, group);
  }
  return Array.from(groups.values())
    .map(({ organization, ids }) => ({ organization, ids: Array.from(ids).sort() }))
    .sort((a, b) => a.organization.toLowerCase().localeCompare(b.organization.toLowerCase()));
}

/**
 * Reads each organization's records, keyed by `lookupKey`. A failure in the Kit
 * environment rejects; another environment that cannot be read is skipped, so
 * its results keep their saved snapshot.
 */
async function readByOrganization<T>(
  lookups: readonly OrganizationLookup[],
  read: (ids: string[], organization: string) => Promise<Record<string, T>>,
): Promise<Record<string, T>> {
  const settled = await Promise.allSettled(lookups.map((lookup) => read(lookup.ids, lookup.organization)));
  const map: Record<string, T> = {};
  settled.forEach((outcome, index) => {
    const { organization } = lookups[index];
    if (outcome.status === 'rejected') {
      if (organization === CURRENT_ORG) throw outcome.reason;
      return;
    }
    for (const [id, value] of Object.entries(outcome.value)) map[lookupKey(organization, id)] = value;
  });
  return map;
}

const sameText = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

interface LiveModelTarget {
  /** Tracked agent id, lowercase. */
  key: string;
  botId: string;
  organization: string;
}

/** Live Copilot Studio model per tracked agent id; agents whose model cannot be read are omitted. */
async function getLiveModels(targets: readonly LiveModelTarget[]): Promise<Record<string, string>> {
  const settled = await settleWithLimit(targets, LIVE_MODEL_CONCURRENCY,
    (target) => getLiveAgentModel(target.botId, target.organization));
  const map: Record<string, string> = {};
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled' && result.value) map[targets[index].key] = result.value;
  });
  return map;
}

export interface AgentDetail {
  latestRun?: EvaluationRunVM;
  runs: EvaluationRunVM[];
  history: ModelHistoryVM[];
  resultsFor: (runId: string | undefined) => EvaluationResultVM[];
}

/** Slice the shared snapshot down to a single agent for the drawer. */
export function useAgentDetail(
  data: AssessmentData,
  agentId: string | undefined,
): AgentDetail {
  return useMemo(() => {
    const runs = agentId
      ? data.runs.filter((r) => r.agentId === agentId)
      : [];
    const history = agentId
      ? data.history.filter((h) => h.agentId === agentId)
      : [];
    const resultsFor = (runId: string | undefined): EvaluationResultVM[] =>
      runId ? data.results.filter((r) => r.runId === runId) : [];
    return { latestRun: runs[0], runs, history, resultsFor };
  }, [data.runs, data.history, data.results, agentId]);
}
