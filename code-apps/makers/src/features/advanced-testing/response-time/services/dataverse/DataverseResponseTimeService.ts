/**
 * Dataverse implementation of IResponseTimeService.
 *  - Agents: environments from Power Apps for Makers, then each environment's agents live from its bots table, with
 *    Application Insights when this Kit has an agent configuration with an App Insights id for the agent. The Kit agent
 *    inventory (cat_agentdetails) isn't used: it syncs once a day.
 *  - Runs and results: cat_responseanalyzerrun / cat_responseanalyzerresult in the Kit environment, read and written
 *    through the Dataverse connector ("current" organization).
 *  - Prompt discovery: the agent's own environment, including Kit test sets (see promptDiscovery.ts).
 * Runs are executed by the Response Analyzer flows (triggered by the new run row), never by the app.
 */
import { getContext } from "@microsoft/power-apps/app";
import type {
  AgentConfigurationDetails,
  NewAgentConfigurationInput,
  AgentEnvironment,
  AgentIconTarget,
  AgentLiveDetails,
  Benchmark,
  CandidatePrompt,
  EvaluationTestSet,
  NewBenchmarkInput,
  RecentPromptsResult,
  ResponseTimeAgent,
  ResponseTimeSettings,
  RunSteps,
  RunStepsTarget,
  RunnerFlowRun,
} from "../../models/types";
import { DEFAULT_RUN_COUNT, environmentIdOf, notRunnableMessage } from "../../models/types";
import type { IResponseTimeService } from "../IResponseTimeService";
import { createAgentConfiguration, loadAgentConfigurationDetails, testAgentConfiguration, testAgentConfigurationInput, updateAgentConfiguration } from "./agentConfigurations";
import { loadEnvironmentAgents } from "./agentBots";
import { loadEnvironments } from "./agentEnvironments";
import { loadAgentLiveDetails } from "./agentLinks";
import { loadSettings } from "./settings";
import { CURRENT_ORG, DataverseError, createRecord, deleteRecord, listRecords, updateRecord } from "./dataverseGateway";
import { RESULT_SELECT, TEST_SELECT, toBenchmark, toNewTestRow } from "./mappers";
import type { ResultRow, TestRow } from "./mappers";
import { discoverRecentPrompts, evaluationPrompts, kitTestSetPrompts, listEvaluationTestSets, listKitTestSets } from "./promptDiscovery";
import { loadComponentNames } from "./agentComponents";
import { loadAgentDebuggerApp } from "./agentDebuggerApp";
import type { AgentDebuggerApp } from "../../utils/agentDebuggerLink";
import type { AnalysisStart } from "../../utils/runnerFlowRun";
import { loadAppInsightsRunSteps } from "./runAppInsights";
import { loadRunnerFlowRun } from "./runnerFlowRun";
import { loadRunSteps } from "./runTranscripts";
import { RESULT, RESULT_ENTITY_SET, TEST, TEST_ENTITY_SET, TEST_STATUS_CODE } from "./schema";

/** The Tests grid shows the most recent tests; results are loaded only for those tests. */
const MAX_TESTS = 100;
const RESULTS_BATCH = 15;
const MAX_RESULTS_PER_TEST = 200;
/** Result rows deleted at once when a run is deleted (elastic tables don't delete them with the run). */
const DELETE_CONCURRENCY = 8;
/**
 * Elastic tables guarantee reading your own writes only within a session, which connector calls don't keep: a run just
 * created can take a moment to be listed, so it's read again a few times before giving up.
 */
const CREATED_READ_ATTEMPTS = 4;
const CREATED_READ_DELAY_MS = 750;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Environment ids are GUIDs; the default environment's is "Default-<tenant id>". */
const ENVIRONMENT_ID = /^(Default-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function groupResults(results: ResultRow[]): Map<string, ResultRow[]> {
  const byTest = new Map<string, ResultRow[]>();
  for (const r of results) {
    const testId = String(r[RESULT.testLookup] ?? "");
    const list = byTest.get(testId);
    if (list) list.push(r);
    else byTest.set(testId, [r]);
  }
  return byTest;
}

export class DataverseResponseTimeService implements IResponseTimeService {
  private agents = new Map<string, ResponseTimeAgent>();
  private environmentsLoad?: Promise<AgentEnvironment[]>;
  private settingsLoad?: { at: number; runCount: Promise<number> };

  /**
   * The Number of runs setting: a run that isn't finished sends that many runs (the runner flows read it when the run
   * starts; it isn't stored on the run). Read at most once a minute, as the progress dialog polls every 10 seconds.
   */
  private settingRunCount(): Promise<number> {
    const now = Date.now();
    if (!this.settingsLoad || now - this.settingsLoad.at > 60_000) {
      this.settingsLoad = { at: now, runCount: loadSettings().then((s) => s.runCount, () => DEFAULT_RUN_COUNT) };
    }
    return this.settingsLoad.runCount;
  }

  /** Read once per page visit; a failed read is tried again on the next call. */
  listEnvironments(): Promise<AgentEnvironment[]> {
    if (!this.environmentsLoad) {
      const load = loadEnvironments();
      this.environmentsLoad = load;
      load.catch(() => { if (this.environmentsLoad === load) this.environmentsLoad = undefined; });
    }
    return this.environmentsLoad;
  }

  async listAgents(environmentId: string): Promise<ResponseTimeAgent[]> {
    const environment = (await this.listEnvironments()).find((e) => e.id.toLowerCase() === environmentId.toLowerCase());
    if (!environment) throw new DataverseError("That environment wasn't found, or you don't have access to it.");
    const { agents } = await loadEnvironmentAgents(environment);
    // This environment's entries are replaced; other environments' stay.
    for (const [id, agent] of this.agents) if (agent.environmentId.toLowerCase() === environment.id.toLowerCase()) this.agents.delete(id);
    for (const agent of agents) this.agents.set(agent.id, agent);
    return agents;
  }

  /** The agent, read from its environment if this page hasn't listed it yet (or `fresh`: again, e.g. before starting a run). */
  private async agent(agentId: string, fresh = false): Promise<ResponseTimeAgent> {
    const id = agentId.toLowerCase();
    if (fresh || !this.agents.has(id)) await this.listAgents(environmentIdOf(id));
    const agent = this.agents.get(id);
    if (!agent) throw new DataverseError("The agent wasn't found in its environment. It may have been deleted or deactivated.");
    return agent;
  }

  getAgentLiveDetails(agents: AgentIconTarget[]): Promise<AgentLiveDetails> { return loadAgentLiveDetails(agents); }

  getAgentDebuggerApp(): Promise<AgentDebuggerApp | null> { return loadAgentDebuggerApp(); }

  getRunnerFlowRun(analysis: AnalysisStart, others: AnalysisStart[]): Promise<RunnerFlowRun | null> {
    return this.getCurrentEnvironmentId().then((environmentId) => (environmentId ? loadRunnerFlowRun(environmentId, analysis, others) : null));
  }

  getCurrentEnvironmentId(): Promise<string | null> {
    return getContext().then((ctx) => ctx.app.environmentId ?? null).catch(() => null);
  }

  getSettings(): Promise<ResponseTimeSettings> { return loadSettings(); }

  /** The most recent tests (newest first) with all their results. */
  async listBenchmarks(): Promise<Benchmark[]> {
    const [tests, runCount] = await Promise.all([
      listRecords<TestRow>(CURRENT_ORG, TEST_ENTITY_SET, { select: TEST_SELECT, orderBy: `${TEST.startedOn} desc`, top: MAX_TESTS, maxRecords: MAX_TESTS }),
      this.settingRunCount(),
    ]);
    const ids = tests.map((t) => String(t[TEST.id])).filter((id) => GUID.test(id));
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += RESULTS_BATCH) batches.push(ids.slice(i, i + RESULTS_BATCH));
    const results = (await Promise.all(batches.map((batch) =>
      listRecords<ResultRow>(CURRENT_ORG, RESULT_ENTITY_SET, {
        select: RESULT_SELECT,
        filter: batch.map((id) => `${RESULT.testLookup} eq ${id}`).join(" or "),
        maxRecords: batch.length * MAX_RESULTS_PER_TEST,
      }),
    ))).flat();
    const byTest = groupResults(results);
    return tests.map((t) => toBenchmark(t, byTest.get(String(t[TEST.id])) ?? [], runCount));
  }

  async getBenchmark(id: string): Promise<Benchmark | null> {
    if (!GUID.test(id)) return null;
    const [tests, results, runCount] = await Promise.all([
      listRecords<TestRow>(CURRENT_ORG, TEST_ENTITY_SET, { select: TEST_SELECT, filter: `${TEST.id} eq ${id}`, top: 1, maxRecords: 1 }),
      listRecords<ResultRow>(CURRENT_ORG, RESULT_ENTITY_SET, { select: RESULT_SELECT, filter: `${RESULT.testLookup} eq ${id}`, maxRecords: MAX_RESULTS_PER_TEST }),
      this.settingRunCount(),
    ]);
    return tests[0] ? toBenchmark(tests[0], results, runCount) : null;
  }

  async getRecentPrompts(agentId: string, limit: number): Promise<RecentPromptsResult> {
    return discoverRecentPrompts(await this.agent(agentId), limit);
  }

  async listEvaluationTestSets(agentId: string): Promise<EvaluationTestSet[]> {
    return listEvaluationTestSets(await this.agent(agentId));
  }

  async getEvaluationPrompts(agentId: string, testSetId: string): Promise<CandidatePrompt[]> {
    return evaluationPrompts(await this.agent(agentId), testSetId);
  }

  // Kit test sets come from the Kit environment the app runs in, whatever the agent.
  listKitTestSets(): Promise<EvaluationTestSet[]> {
    return listKitTestSets();
  }

  getKitTestPrompts(_agentId: string, testSetId: string): Promise<CandidatePrompt[]> {
    return kitTestSetPrompts(testSetId);
  }

  async startBenchmark(input: NewBenchmarkInput): Promise<Benchmark> {
    // Read again from the agent's environment: its current name and published state.
    const agent = await this.agent(input.agentId, true);
    // The agent's saved details are incomplete: refreshing the list reads them again.
    const incomplete = () => new DataverseError("This agent can't be analyzed because some of its details couldn't be read. Refresh the agents list, then try again.", { retryable: false });
    if (!GUID.test(agent.botId)) throw incomplete();
    const notRunnable = notRunnableMessage(agent);
    if (notRunnable) throw new DataverseError(notRunnable, { retryable: false });
    if (!agent.schemaName || !ENVIRONMENT_ID.test(agent.environmentId)) throw incomplete();
    const id = crypto.randomUUID();
    await createRecord(CURRENT_ORG, TEST_ENTITY_SET, toNewTestRow(id, input, agent, new Date()));
    // The runner flow reads the Number of runs setting now: show the run with its current value.
    this.settingsLoad = undefined;
    for (let attempt = 1; attempt <= CREATED_READ_ATTEMPTS; attempt += 1) {
      const created = await this.getBenchmark(id);
      if (created) return created;
      if (attempt < CREATED_READ_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, CREATED_READ_DELAY_MS));
    }
    throw new DataverseError("The run was started, but it couldn't be shown yet. Refresh the page to see it.", { retryable: false });
  }

  createAgentConfiguration(input: NewAgentConfigurationInput): Promise<string> {
    return createAgentConfiguration(input);
  }

  getAgentConfiguration(id: string): Promise<AgentConfigurationDetails> {
    return loadAgentConfigurationDetails(id);
  }

  updateAgentConfiguration(id: string, input: NewAgentConfigurationInput): Promise<void> {
    return updateAgentConfiguration(id, input);
  }

  testAgentConfigurationInput(input: NewAgentConfigurationInput, existingId?: string): Promise<void> {
    return testAgentConfigurationInput(input, existingId);
  }

  testAgentConfiguration(id: string): Promise<void> {
    return testAgentConfiguration(id);
  }

  async cancelBenchmark(id: string): Promise<void> {
    if (!GUID.test(id)) throw new DataverseError("This run couldn't be found. Refresh the page, then try again.", { retryable: false });
    const [current] = await listRecords<TestRow>(CURRENT_ORG, TEST_ENTITY_SET, { select: [TEST.status], filter: `${TEST.id} eq ${id}`, top: 1, maxRecords: 1 });
    // The test may have finished since the page last polled; don't relabel a finished test as cancelled.
    if (!current || current[TEST.status] !== TEST_STATUS_CODE.running) {
      throw new DataverseError("This run has already finished, so it can't be cancelled. Refresh the page to see its results.", { retryable: false });
    }
    await updateRecord(CURRENT_ORG, TEST_ENTITY_SET, id, { [TEST.status]: TEST_STATUS_CODE.cancelled });
  }

  getRunSteps(target: RunStepsTarget): Promise<RunSteps> {
    return target.appInsights ? loadAppInsightsRunSteps(target, target.appInsights) : loadRunSteps(target);
  }

  getComponentNames(environmentUrl: string, schemaNames: string[]): Promise<Record<string, string>> {
    return loadComponentNames(environmentUrl, schemaNames);
  }

  /**
   * Deletes the runs, then their results: elastic tables don't delete them with the run. The run goes first, so a run is
   * never left with part of its results; a result that couldn't be deleted isn't shown (the app reads results by run) and
   * expires with its Time to live.
   */
  async deleteBenchmarks(ids: string[]): Promise<number> {
    for (const id of ids) {
      if (!GUID.test(id)) throw new DataverseError("A selected run couldn't be found. Refresh the page, then try again.", { retryable: false });
      try {
        await deleteRecord(CURRENT_ORG, TEST_ENTITY_SET, id);
      } catch (error) {
        // The connector can report a failure for a row it did delete; only a run that is still there failed.
        const stillThere = await listRecords(CURRENT_ORG, TEST_ENTITY_SET, { select: [TEST.id], filter: `${TEST.id} eq ${id}`, top: 1, maxRecords: 1 });
        if (stillThere.length > 0) throw error;
      }
      await this.deleteResults(id);
    }
    return ids.length;
  }

  /** Best effort (see deleteBenchmarks): failures are ignored. */
  private async deleteResults(testId: string): Promise<void> {
    const rows = await listRecords<ResultRow>(CURRENT_ORG, RESULT_ENTITY_SET, {
      select: [RESULT.id], filter: `${RESULT.testLookup} eq ${testId}`, maxRecords: MAX_RESULTS_PER_TEST,
    }).catch(() => []);
    const resultIds = rows.map((r) => String(r[RESULT.id])).filter((resultId) => GUID.test(resultId));
    for (let i = 0; i < resultIds.length; i += DELETE_CONCURRENCY) {
      await Promise.allSettled(resultIds.slice(i, i + DELETE_CONCURRENCY).map((resultId) => deleteRecord(CURRENT_ORG, RESULT_ENTITY_SET, resultId)));
    }
  }
}
