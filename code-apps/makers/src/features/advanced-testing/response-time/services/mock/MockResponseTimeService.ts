/**
 * PROTOTYPE implementation of IResponseTimeService: in-memory, with small
 * delays so loading states are visible. Replaced by the Dataverse service in
 * the implementation phase. Nothing is sent to Dataverse or to any agent.
 */
import type {
  AgentConfigurationDetails,
  NewAgentConfigurationInput,
  AgentEnvironment,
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
import type { AgentDebuggerApp } from "../../utils/agentDebuggerLink";
import { DEFAULT_MAX_PROMPTS, DEFAULT_RUN_COUNT, WAIT_BETWEEN_RUNS_MINUTES, effectiveDataSource } from "../../models/types";
import type { IResponseTimeService } from "../IResponseTimeService";
import {
  PENDING_RUN, SEED_AGENTS, evaluationPromptsFor, evaluationSetsFor, kitTestPromptsFor, kitTestSetsFor, profileFor, recentPromptsFor, sampleRunSteps, seedBenchmarks,
  simulateRun,
} from "./mockData";

const delay = <T,>(value: T, ms = 350): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), ms));

export class MockResponseTimeService implements IResponseTimeService {
  private benchmarks: Benchmark[] = seedBenchmarks();
  private settings: ResponseTimeSettings = { maxPrompts: DEFAULT_MAX_PROMPTS, runCount: DEFAULT_RUN_COUNT };

  // The sample agents' environments.
  listEnvironments(): Promise<AgentEnvironment[]> {
    const byId = new Map(SEED_AGENTS.map((a) => [a.environmentId, { id: a.environmentId, name: a.environmentName, url: a.environmentUrl }]));
    return delay([...byId.values()].sort((a, b) => a.name.localeCompare(b.name)));
  }

  listAgents(environmentId: string): Promise<ResponseTimeAgent[]> {
    return delay(SEED_AGENTS.filter((a) => a.environmentId.toLowerCase() === environmentId.toLowerCase()).map((a) => ({ ...a })));
  }

  /** Sample data has no environment; a placeholder Admin app keeps the Agent Debugger link visible for review. */
  getAgentDebuggerApp(): Promise<AgentDebuggerApp | null> {
    return delay({ playUrl: "https://apps.powerapps.com/play/e/sample-environment/app/sample-admin-app" }, 100);
  }

  /** Sample tests have no runner flow run; a placeholder keeps the link visible for review. */
  getRunnerFlowRun(): Promise<RunnerFlowRun | null> {
    return delay({ url: "https://make.powerautomate.com/environments/sample-environment/flows/sample-runner/runs/sample-run", matched: true }, 100);
  }

  listBenchmarks() {
    const sorted = [...this.benchmarks].sort((a, b) => b.startedOn.localeCompare(a.startedOn));
    return delay(structuredClone(sorted));
  }

  getBenchmark(id: string) {
    const b = this.benchmarks.find((x) => x.id === id);
    return delay(b ? structuredClone(b) : null);
  }

  // Sample agents have no Copilot Studio icon: the grid shows the default icon.
  getAgentLiveDetails(): Promise<AgentLiveDetails> { return delay({ icons: {}, names: {} }); }

  // The first sample environment plays the app's own environment, so its agents are listed first.
  getCurrentEnvironmentId(): Promise<string | null> { return delay(SEED_AGENTS[0]?.environmentId ?? null); }

  // Sample settings live in memory (nothing is saved to environment variables).
  getSettings(): Promise<ResponseTimeSettings> { return delay({ ...this.settings }); }

  getRecentPrompts(agentId: string, limit: number): Promise<RecentPromptsResult> {
    const agent = SEED_AGENTS.find((a) => a.id === agentId) ?? SEED_AGENTS[0];
    return delay({ prompts: recentPromptsFor(agent).slice(0, limit) }, 600);
  }

  listEvaluationTestSets(agentId: string): Promise<EvaluationTestSet[]> {
    const agent = SEED_AGENTS.find((a) => a.id === agentId) ?? SEED_AGENTS[0];
    return delay(evaluationSetsFor(agent));
  }

  getEvaluationPrompts(_agentId: string, testSetId: string): Promise<CandidatePrompt[]> { return delay(evaluationPromptsFor(testSetId), 600); }

  listKitTestSets(agentId: string): Promise<EvaluationTestSet[]> {
    const agent = SEED_AGENTS.find((a) => a.id === agentId) ?? SEED_AGENTS[0];
    return delay(kitTestSetsFor(agent));
  }

  getKitTestPrompts(_agentId: string, testSetId: string): Promise<CandidatePrompt[]> { return delay(kitTestPromptsFor(testSetId), 600); }

  startBenchmark(input: NewBenchmarkInput): Promise<Benchmark> {
    const agent = SEED_AGENTS.find((a) => a.id === input.agentId) ?? SEED_AGENTS[0];
    const now = new Date();
    // As the runner flows: the Number of runs setting when the run starts.
    const runCount = this.settings.runCount;
    const benchmark: Benchmark = {
      id: `bm-${now.getTime().toString(36)}`, agentId: agent.id, agentName: agent.name,
      harness: agent.harness === "githubCopilot" ? "githubCopilot" : "standard", environmentUrl: agent.environmentUrl,
      dataSource: effectiveDataSource(agent.dataSource, input.dataSource), status: "running",
      startedOn: now.toISOString(), updatedOn: now.toISOString(),
      runs: Array.from({ length: runCount }, (_, index) => ({
        index, status: index === 0 ? ("running" as const) : ("pending" as const), startedOn: index === 0 ? now.toISOString() : null,
      })),
      prompts: input.prompts.map((p, index) => ({
        index, text: p.text, source: p.source,
        runs: Array.from({ length: runCount }, (_, runIndex) => PENDING_RUN(runIndex)),
      })),
    };
    this.benchmarks = [benchmark, ...this.benchmarks];
    return delay(structuredClone(benchmark), 1200);
  }

  deleteBenchmarks(ids: string[]): Promise<number> {
    const before = this.benchmarks.length;
    this.benchmarks = this.benchmarks.filter((b) => !ids.includes(b.id));
    return delay(before - this.benchmarks.length, 500);
  }

  createAgentConfiguration(input: NewAgentConfigurationInput): Promise<string> {
    // The sample agent now measures with Application Insights, as a matched configuration would.
    const id = `sample-${input.agentId}`;
    const agent = SEED_AGENTS.find((a) => a.botId === input.agentId.toLowerCase());
    if (agent) Object.assign(agent, { dataSource: "appInsights", appInsightsConfigId: id, appInsightsConfigName: input.name });
    return delay(id, 600);
  }

  getAgentConfiguration(id: string): Promise<AgentConfigurationDetails> {
    const agent = SEED_AGENTS.find((a) => a.appInsightsConfigId === id) ?? SEED_AGENTS[0];
    return delay({
      id, hasSecret: true, name: agent.appInsightsConfigName ?? agent.name, agentName: agent.name,
      agentId: agent.botId, dataverseUrl: agent.environmentUrl ?? "", applicationId: "00000000-0000-0000-0000-000000000001",
      tenantId: "00000000-0000-0000-0000-000000000002", clientId: "00000000-0000-0000-0000-000000000003", secretLocation: "dataverse", secret: "",
    }, 400);
  }

  updateAgentConfiguration(): Promise<void> { return delay(undefined, 600); }

  testAgentConfigurationInput(): Promise<void> { return delay(undefined, 800); }

  testAgentConfiguration(): Promise<void> { return delay(undefined, 800); }

  cancelBenchmark(id: string): Promise<void> {
    const b = this.benchmarks.find((x) => x.id === id);
    if (b) {
      b.status = "cancelled";
      b.updatedOn = null;
      for (const run of b.runs) if (run.status === "running") run.status = "pending";
    }
    return delay(undefined, 400);
  }

  getRunSteps(target: RunStepsTarget): Promise<RunSteps> { return delay(sampleRunSteps(target), 500); }

  /** Sample data has no environment; names are shown from the schema names. */
  getComponentNames(): Promise<Record<string, string>> { return delay({}, 200); }

  simulateNextRun(benchmarkId: string): Promise<Benchmark | null> {
    const b = this.benchmarks.find((x) => x.id === benchmarkId);
    const running = b?.runs.find((r) => r.status === "running");
    if (!b || !running) return delay(b ? structuredClone(b) : null);
    running.status = "complete";
    for (const p of b.prompts) {
      p.runs[running.index] = simulateRun(p.text, running.index, profileFor(p.index), { dataSource: b.dataSource, credits: b.harness === "githubCopilot" });
    }
    const next = b.runs[running.index + 1];
    const runningStart = new Date(running.startedOn ?? b.startedOn).getTime();
    if (next) {
      next.status = "running";
      next.startedOn = new Date(runningStart + WAIT_BETWEEN_RUNS_MINUTES * 60_000).toISOString();
      b.updatedOn = new Date(runningStart + WAIT_BETWEEN_RUNS_MINUTES * 60_000).toISOString();
    } else {
      b.status = "completed";
      b.completedOn = new Date(runningStart + 60_000).toISOString();
      b.updatedOn = null;
    }
    return delay(structuredClone(b), 400);
  }
}
