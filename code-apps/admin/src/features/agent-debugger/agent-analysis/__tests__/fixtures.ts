import type { ConversationDigest, IAgentAnalysisService, SavedAnalysis, SetupStatus } from "../models/AgentAnalysis";

const now = new Date();
const since = new Date(now.getTime() - 6 * 864e5).toISOString();
export const demoAgent = "Sample support agent with a deliberately long display name";
export const demoEnvironment = { id: "demo", name: "Synthetic records - local only", url: "https://example.invalid", isCurrent: true };

export const conversations: ConversationDigest[] = Array.from({ length: 32 }, (_, i) => ({
  agent: demoAgent, id: `synthetic-conversation-${String(i).padStart(3, "0")}-long-identifier-for-mobile-layout`,
  transcriptName: `synthetic-conversation-${String(i).padStart(3, "0")}-long-identifier-for-mobile-layout`, start: new Date(now.getTime() - (i % 7) * 864e5).toISOString(),
  engine: "Generative", channel: i % 2 ? "msteams" : "directline", design: false, userMsgs: 3, botMsgs: 3,
  toolFailure: i % 3 === 0, consent: false,
  failures: i % 3 === 0 ? [{ tool: "Sample order lookup", error: "SyntheticTimeout", message: "Synthetic example: the order lookup timed out." }] : [],
  consentConnectors: [], calls: ["Sample order lookup"], path: [{ name: "Sample order lookup", status: i % 3 === 0 ? "failed" : "completed", ms: 1200, kind: "tool" }],
  topics: ["Sample order status"], replyMs: [1200, 3200, 12000],
  knowledge: { answered: 1, missed: i % 4 === 0 ? 1 : 0, cited: ["Sample help center"], failed: [] },
  turns: [{ text: "Synthetic example: please check the order status for a deliberately long product description that should be inspectable without clipping its full content.", ms: 1200, topic: "Sample order status", failed: i % 3 === 0, reply: "Synthetic reply only." },
    { text: "Synthetic example: when will it arrive?", ms: 12000, topic: "Sample order status", reply: "Synthetic delivery estimate." }],
  session: { type: "Engaged", outcome: i % 2 ? "Resolved" : "Abandoned", reason: null, turns: 6 },
  escalated: false, feedback: [], csat: null, ambiguous: [], durationSec: 90, events: 12, noise: 0,
  user: `synthetic-user-${i % 8}`,
}));

export const savedAnalysis: SavedAnalysis = {
  id: "synthetic-analysis", run: "synthetic-run", from: since, to: now.toISOString(),
  conversations: conversations.length, notAnalyzed: 2, conversationsInRange: 34,
  savedOn: now.toISOString(), status: "Succeeded", pending: null, modifiedOn: now.toISOString(),
  by: "Sample analyst", mine: true, botId: "synthetic-bot", failed: 11, issues: 20,
};

const setup: SetupStatus = {
  environmentId: "demo", environmentName: demoEnvironment.name,
  connectionReference: { id: "synthetic-reference", displayName: "Sample Dataverse connection", logicalName: "sample_dataverse",
    connectorId: "sample-connector", connectionId: "synthetic-connection", active: true },
  flow: { workflowId: "synthetic-workflow", flowId: null, name: "Sample analysis flow", on: true, modifiedOn: null },
};

/** Fully in-memory service: no connector, Dataverse, or network access. */
export function createFixtureService(scenario: () => string = () => "ready"): IAgentAnalysisService {
  const check = (name: string) => { if (scenario() === `${name}-error`) throw new Error(`Synthetic ${name} request failed.`); };
  const analysis = (): SavedAnalysis => scenario() === "capped"
    ? { ...savedAnalysis, conversationsInRange: 12000, olderBefore: new Date(now.getTime() - 3 * 864e5).toISOString() }
    : savedAnalysis;
  const items = () => scenario() === "empty" ? [] : scenario() === "null"
    ? conversations.map((c) => ({ ...c, channel: null, session: null, user: null, csat: null, replyMs: [], turns: c.turns.map((t) => ({ ...t, ms: null })) }))
    : conversations;
  const blocked = async () => { throw new Error("Synthetic preview: this write action is disabled."); };
  return {
    listEnvironments: async () => { check("environment"); return [demoEnvironment]; },
    listAllEnvironments: async () => { check("environment"); return [demoEnvironment]; },
    listAgents: async () => ({ items: scenario() === "empty" ? [] : Array.from({ length: 28 }, (_, i) => ({
      agent: i ? `Sample agent ${i}` : demoAgent, id: `synthetic-bot-${i}`, records: 34, first: since, last: now.toISOString(),
    })), environment: demoEnvironment.name, queryMs: 1, sample: { conversations: 32, records: 34, fullScanMs: null, recordsPerPass: null } }),
    savedAnalyses: async () => { check("saved"); return new Map([[demoAgent, analysis()]]); },
    analysis: async (_, agent) => agent === demoAgent ? analysis() : null,
    loadAnalyzed: async () => items().map((digest) => ({ id: digest.id, createdOn: now.toISOString(), digest })),
    listConversations: async () => items(),
    preview: async () => { check("count"); return { recordsInRange: { total: scenario() === "capped" ? 12000 : scenario() === "empty" ? 0 : 34, isCapped: scenario() === "capped" }, lastActivity: null }; },
    debuggerLink: async () => "#synthetic-debugger-link",
    setupStatus: async () => { check("setup"); return scenario() === "not-installed" ? { ...setup, connectionReference: null, flow: null } : setup; },
    othersRunning: async () => new Map(),
    agentSetup: async () => [{ name: "Sample order lookup", source: "tool", keys: ["Sample order lookup"] }],
    failures: async () => [["Synthetic transcript could not be parsed.", 2]],
    connections: async () => [], countAnalyzed: async () => 32, saveCounts: async () => undefined,
    startAnalysis: blocked, continueAnalysis: blocked, stopAnalysis: blocked, setConnection: blocked, setFlowOn: blocked,
  };
}
