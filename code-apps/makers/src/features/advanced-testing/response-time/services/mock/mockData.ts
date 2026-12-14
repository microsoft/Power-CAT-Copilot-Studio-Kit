/**
 * Sample data for running outside Power Apps. Agent and environment names are fictional.
 * Nothing here reads or writes Dataverse.
 */
import type {
  Benchmark,
  BenchmarkPrompt,
  CandidatePrompt,
  DataSource,
  EvaluationTestSet,
  PromptRunResult,
  PromptSource,
  ResponseTimeAgent,
  RunStep,
  RunSteps,
  RunStepsTarget,
} from "../../models/types";
import { DEFAULT_RUN_COUNT } from "../../models/types";

const AGENT_NAMES = [
  "Fourth Coffee Demo", "Store Operations - Insight", "User Provisioning Assistant",
  "Fourth Coffee - Insight", "Fourth Coffee - Unauthenticated", "Northwind Store Assistant",
  "SharePoint Knowledge Agent", "Shoe Store Assistant", "Agent App Insight test", "Agent dev - Insight",
  "Contoso Coffee Insight", "Contoso Sports Assistant", "IT Helpdesk Agent", "Hiring Agent", "Registration Processing Agent",
  "Variables Demo Agent", "Tool Insight Agent", "Release Explorer", "Pre-Sales Product Advisor",
  "Product Advisor (Test)", "Hiring Agent - Demo", "Evaluation Tracker",
];

/** Only this one has an Agent Insights configuration with Application Insights, to demo that path. */
const APP_INSIGHTS_DEMO_AGENT = "Agent App Insight test";
const ENVIRONMENTS = ["Contoso Dev", "Contoso Test", "Fabrikam Sales"];

export const SEED_AGENTS: ResponseTimeAgent[] = AGENT_NAMES.map((name, i) => {
  const environmentName = ENVIRONMENTS[i % ENVIRONMENTS.length];
  const published = i !== 4;
  const harness = i === 7 ? "githubCopilot" as const : "standard" as const;
  const appInsights = name === APP_INSIGHTS_DEMO_AGENT;
  return {
    id: `agent-${i + 1}`,
    botId: `agent-${i + 1}`,
    name,
    schemaName: `cr123_${name.replace(/[^A-Za-z0-9]/g, "")}`,
    environmentId: `env-${i % ENVIRONMENTS.length}`,
    environmentName,
    environmentUrl: `https://${environmentName.toLowerCase().replace(/\s+/g, "")}.crm.dynamics.com`,
    published,
    harness,
    dataSource: appInsights ? "appInsights" as const : "transcripts" as const,
    appInsightsConfigId: appInsights ? "cfg-app-insights" : undefined,
    appInsightsConfigName: appInsights ? name : undefined,
    notRunnableReason: published ? undefined : "Not published",
  };
});

const agentId = (name: string) => SEED_AGENTS.find((a) => a.name === name)?.id ?? "agent-1";

const QUESTION_BANK: Record<string, string[]> = {
  coffee: ["what are your opening hours", "do you have oat milk", "can i order ahead for pickup", "where is the nearest store",
    "what is the price of a large latte", "do you have decaf options", "can i use my loyalty points", "is there wifi in store",
    "what are today's specials", "can i cancel my order", "how do i join the rewards program", "do you sell gift cards",
    "are your cups recyclable", "can i bring my own cup", "what pastries do you have", "how do i update my payment card",
    "is the drive-through open", "do you cater for events"],
  store: ["what is the stock level for sku 1042", "when is the next delivery", "show me today's sales", "who is on shift tonight",
    "how do i process a return", "what is the price override process", "which items are low on stock", "how do i report a broken till",
    "what is the store target this week", "how do i request leave", "where is the planogram for aisle 4", "what promotions start monday"],
  hr: ["how do i request leave", "what is the notice period", "how do i reset my password", "who is my hr partner",
    "how do i add a new hire", "what is the probation policy", "how do i update my bank details", "when is payday",
    "how do i book training", "what are the interview stages", "how do i submit expenses", "what benefits do i have"],
  generic: ["hi", "what can you help me with", "how do i get started", "talk to a human agent", "what are your support hours",
    "where is my order", "how do i reset my password", "can you summarise this document", "what is the status of my request",
    "how do i escalate an issue", "who do i contact for billing", "update my contact details"],
};

function questionsFor(name: string): string[] {
  const n = name.toLowerCase();
  if (n.includes("coffee")) return QUESTION_BANK.coffee;
  if (n.includes("store") || n.includes("shoe")) return QUESTION_BANK.store;
  if (n.includes("hiring") || n.includes("provisioning") || n.includes("helpdesk") || n.includes("registration")) return QUESTION_BANK.hr;
  return QUESTION_BANK.generic;
}

/** Top questions (descending frequency) from conversations with 2+ user turns, last 30 days. */
export function recentPromptsFor(agent: ResponseTimeAgent): CandidatePrompt[] {
  const qs = questionsFor(agent.name);
  const count = agent.name === "Evaluation Tracker" ? 2 : 15;
  return qs.slice(0, count).map((text, i) => ({
    id: `${agent.id}-r${i}`, text, source: "recent" as PromptSource,
    seenCount: Math.max(2, 64 - i * 4 - (text.length % 5)),
  }));
}

export function evaluationSetsFor(agent: ResponseTimeAgent): EvaluationTestSet[] {
  return [
    { id: `${agent.id}-eval-regression`, name: "MODELCHECK regression", caseCount: 24 },
    { id: `${agent.id}-eval-smoke`, name: "Smoke tests", caseCount: 6 },
  ];
}

export function kitTestSetsFor(agent: ResponseTimeAgent): EvaluationTestSet[] {
  return [
    { id: `${agent.id}-kit-release`, name: `${agent.name} - Release checks`, caseCount: 18 },
    { id: `${agent.id}-kit-topics`, name: "Topic match", caseCount: 5 },
  ];
}

/** Unique test utterances of a Kit test set. */
export function kitTestPromptsFor(testSetId: string): CandidatePrompt[] {
  return evaluationPromptsFor(testSetId.replace("-kit-topics", "-eval-smoke"))
    .map((p, i) => ({ ...p, id: `${testSetId}-k${i}`, source: "kitTestSet" as PromptSource }));
}

/** Unique user questions extracted from an evaluation test set (single messages only). */
export function evaluationPromptsFor(testSetId: string): CandidatePrompt[] {
  const agent = SEED_AGENTS.find((a) => testSetId.startsWith(`${a.id}-`)) ?? SEED_AGENTS[0];
  const unique = Array.from(new Set([...questionsFor(agent.name), ...QUESTION_BANK.generic]));
  const take = testSetId.endsWith("smoke") ? 6 : 22;
  return unique.slice(0, take).map((text, i) => ({ id: `${testSetId}-q${i}`, text, source: "evaluation" as PromptSource }));
}

type Profile = "steady" | "knowledge" | "tool" | "flaky";

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
const noise = (seed: string) => (hash(seed) % 10_000) / 10_000;

export const PENDING_RUN = (runIndex: number): PromptRunResult => ({
  runIndex, status: "pending", agentMs: null, agentTimeStatus: "pending", agentTimeSource: null,
});

export interface SimulateOptions {
  dataSource?: DataSource;
  /** Microsoft Copilot Harness agents: Run an agent reports the call's Copilot Credits. */
  credits?: boolean;
}

/**
 * Deterministic run result for a prompt profile; Run000 is a little slower (cold start). With Application Insights,
 * about 1 in 10 calls has no telemetry and takes its agent time from the transcript (as the Enrich flow does).
 */
export function simulateRun(text: string, runIndex: number, profile: Profile, options: SimulateOptions = {}): PromptRunResult {
  const { dataSource = "transcripts", credits = false } = options;
  const base = 1500 + (hash(text) % 2500);
  const r = noise(`${text}|${runIndex}`);
  const spike = r > 0.62 && runIndex > 0;
  // Sample conversation id, so Run details can show (synthetic) steps for the run.
  const conversationId = `sample-${hash(text).toString(16)}-${runIndex}`;
  if (profile === "flaky" && runIndex > 0 && r > 0.8) {
    return { ...PENDING_RUN(runIndex), status: r > 0.9 ? "timeout" : "failed", conversationId, error: "Sample error: the agent didn't answer in time." };
  }
  let agent = base * (runIndex === 0 ? 1.7 : 1) * (0.92 + r * 0.16);
  if (profile === "knowledge" && spike) { agent *= 2.4; }
  if (profile === "tool" && spike) { agent *= 2.1; }
  if (profile === "flaky" && spike) { agent *= 1.9; }
  const agentMs = Math.round(agent);
  // Sample reply: the store hours answer, longer when the run searched more (to show Show more and Markdown formatting).
  const reply = spike
    ? "Most stores are open **Monday to Saturday** from 9 AM to 9 PM.\n\n| Store type | Friday and Saturday | Sunday |\n|---|---|---|\n| Standard | 9 AM to 9 PM | 10 AM to 6 PM |\n| Flagship | 9 AM to **10 PM** | 10 AM to 6 PM |\n\n**Before you visit:**\n- Holiday hours can differ.\n- Check the store page for today's hours."
    : "Most stores are open Monday to Saturday from 9 AM to 9 PM and on Sunday from 10 AM to 6 PM.";
  // Agent time comes from the run's data source (the Enrich Agent Time flow has no fallback).
  return {
    runIndex, status: "success", agentMs, agentTimeStatus: "done", agentTimeSource: dataSource, conversationId, reply,
    // Sample credits: more when the run searched more.
    ...(credits ? { credits: Math.round((8 + r * 10) * (spike ? 1.6 : 1) * 10_000) / 10_000 } : {}),
  };
}

const PROFILES: Profile[] = ["knowledge", "steady", "tool", "steady", "steady", "flaky", "steady", "knowledge", "steady", "steady"];

export function profileFor(index: number): Profile {
  return PROFILES[index % PROFILES.length];
}

function buildBenchmark(id: string, agentName: string, startIso: string, intervalMinutes: number, completedRuns: number,
  promptCount: number, dataSource: Benchmark["dataSource"], promptSource: PromptSource): Benchmark {
  const agent = SEED_AGENTS.find((a) => a.name === agentName) ?? SEED_AGENTS[0];
  const copilotHarness = agent.harness === "githubCopilot";
  const start = new Date(startIso).getTime();
  const runs = Array.from({ length: DEFAULT_RUN_COUNT }, (_, index) => ({
    index,
    status: index < completedRuns ? ("complete" as const) : index === completedRuns ? ("running" as const) : ("pending" as const),
    startedOn: index <= completedRuns ? new Date(start + index * intervalMinutes * 60_000).toISOString() : null,
  }));
  const prompts: BenchmarkPrompt[] = recentPromptsFor(agent).slice(0, promptCount).map((p, i) => ({
    index: i, text: p.text, source: promptSource,
    runs: Array.from({ length: DEFAULT_RUN_COUNT }, (_, runIndex) =>
      runIndex < completedRuns
        ? simulateRun(p.text, runIndex, profileFor(i), { dataSource, credits: copilotHarness })
        : PENDING_RUN(runIndex)),
  }));
  const done = completedRuns >= DEFAULT_RUN_COUNT;
  return {
    id, agentId: agentId(agentName), agentName, harness: copilotHarness ? "githubCopilot" : "standard", environmentUrl: agent.environmentUrl, dataSource,
    status: done ? "completed" : "running", startedOn: new Date(start).toISOString(),
    // All prompts sent: the end of the last run.
    completedOn: done ? new Date(start + (DEFAULT_RUN_COUNT - 1) * intervalMinutes * 60_000 + 60_000).toISOString() : null,
    // The runner's last progress save: the end of the previous run.
    updatedOn: done ? null : new Date(start + completedRuns * intervalMinutes * 60_000).toISOString(),
    // Saved by the runner with its first progress save; a placeholder link in the sample data.
    flowRunUrl: completedRuns > 0 ? `https://make.powerautomate.com/environments/sample-environment/flows/sample-runner/runs/${id}` : null,
    runs, prompts,
  };
}

export function seedBenchmarks(): Benchmark[] {
  return [
    buildBenchmark("bm-fourth-coffee", "Fourth Coffee - Insight", "2026-11-03T03:30:00Z", 2, 6, 10, "transcripts", "recent"),
    buildBenchmark("bm-app-insights", "Agent App Insight test", "2026-11-02T03:30:00Z", 60, 9, 8, "appInsights", "recent"),
    buildBenchmark("bm-store-ops", "Store Operations - Insight", "2026-11-01T08:30:00Z", 2, 9, 12, "transcripts", "kitTestSet"),
    buildBenchmark("bm-store-ops-oct", "Store Operations - Insight", "2026-10-06T08:30:00Z", 30, 9, 12, "transcripts", "evaluation"),
    buildBenchmark("bm-shoe-store", "Shoe Store Assistant", "2026-11-04T05:00:00Z", 2, 9, 6, "transcripts", "manual"),
  ];
}

/**
 * Synthetic steps for a sample run (Run details outside Power Apps): MCP servers, 1–3 knowledge searches (more in slow
 * runs), sometimes a tool call, with unattributed time between them and before the reply, within the run's agent time.
 * Runs without an agent time read as "transcript not saved yet".
 */
export function sampleRunSteps(target: RunStepsTarget): RunSteps {
  const total = target.agentMs;
  if (total === null || total === undefined) return { status: "notSaved", totalMs: null, steps: [] };
  const r = noise(target.conversationId);
  const slow = total > 3500;
  type Segment = Omit<RunStep, "id" | "startMs" | "depth" | "finished" | "failed"> & { gap: number };
  // durationMs and gap (the unattributed time before the step) are shares of the total, scaled below.
  const shares: Segment[] = [
    { name: "Work IQ User Preview", typeLabel: "MCP server", kind: "setup", gap: 0.08, durationMs: 0.05, detail: "4 tools", component: "cr_sample.action.WorkIQUserMCP-WorkIQUserPreview" },
    { name: "Dataverse Server", typeLabel: "MCP server", kind: "setup", gap: 0, durationMs: 0.05, detail: "6 tools", component: "cr_sample.action.DataverseMCP-DataverseServer" },
  ];
  for (let i = 0; i < (slow ? 3 : 1); i++) {
    shares.push({
      name: "Search Sources", typeLabel: "Knowledge", kind: "knowledge", gap: i === 0 ? 0.12 : 0.03, durationMs: slow ? 0.17 : 0.22, detail: "2 knowledge sources",
      sources: ["cr_sample.topic.StoreHoursFAQ_a1_Kq8sP2mX7vR4tZ9w", "cr_sample.topic.ProductCatalog_b2_Lw3nY6pQ1cD8fH5j"],
    });
  }
  if (r > 0.5) shares.push({ name: "Orders — GetOrderStatus", typeLabel: "Connector Action", kind: "action", gap: 0.03, durationMs: 0.1, component: "cr_sample.action.Orders-GetOrderStatus" });
  let start = 0;
  const steps = shares.map(({ gap, ...s }, i) => {
    start += Math.round(gap * total);
    const step: RunStep = { ...s, id: `sample-${i}`, startMs: start, durationMs: Math.round(s.durationMs * total), depth: 0, finished: true, failed: false };
    start += step.durationMs;
    return step;
  });
  return { status: "ready", totalMs: total, steps };
}