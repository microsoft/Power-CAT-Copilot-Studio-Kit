/**
 * ConversationKpiPluginService - Abstraction for the per-row detail data
 * surfaced on each detail tab (Conversations, Topics, Fallback, Generative
 * Answers, Feedback, User Prompts, Knowledge Files).
 *
 * In production these rows come from the ConversationKpi plugin endpoints
 * registered alongside the Copilot Studio Kit solution. This file ships a
 * mock implementation so the UI can be developed and demoed before the
 * plugin endpoints are wired. The mock returns clearly-labelled placeholder
 * rows AND emits an `isMock: true` flag on the result so the UI can render
 * a banner.
 *
 * To switch to the real implementation later:
 *  1. Implement `RealConversationKpiPluginService` against the actual endpoint
 *  2. Replace the `pluginService` export below with the real instance
 *  3. Drop the mock banner from the tab components
 */

import type {
  ConversationRow,
  IntentCandidateRow,
  TraversedComponentRow,
  UnrecognizedUtteranceRow,
  GenerativeAnswerRow,
  FeedbackRow,
  UserPromptRow,
  KnowledgeSourceRow,
  NotCitedKnowledgeFileRow,
  ActiveKnowledgeByAgentRow,
  TrackedVariableRow,
  ToolExecutionRow,
  ComponentsPerformanceRow,
  UsersByDateRow,
} from "../contracts/types";

// ---------------------------------------------------------------------------
// Public contract
// ---------------------------------------------------------------------------

export interface PluginScope {
  configurationId: string | "all";
  startDate: string; // ISO date
  endDate: string;   // ISO date
  /**
   * Optional bounded sub-ranges that exactly compose `startDate..endDate`.
   * When present, the service assembles the range from per-segment cached
   * batches instead of issuing one large request for the whole range.
   */
  segments?: Array<{ startDate: string; endDate: string }>;
}

export interface PluginResult<T> {
  rows: T[];
  /** True when no real plugin endpoint is wired and these are mock rows. */
  isMock: boolean;
  /**
   * True when the underlying Dataverse table held more rows than the
   * per-scope fetch cap. Tabs can surface a banner so users know the slice
   * is the most-recent N rows rather than the full table.
   */
  truncated?: boolean;
  /**
   * Optional one-line diagnostic that tabs can render alongside an empty
   * result so the user can tell whether the fetch returned zero rows or
   * the parser dropped them. Free-form string; intended for human reading,
   * not parsing. Always safe to ignore.
   */
  diagnostic?: string;
}

export interface IConversationKpiPluginService {
  listConversations(scope: PluginScope): Promise<PluginResult<ConversationRow>>;
  listIntentCandidates(scope: PluginScope): Promise<PluginResult<IntentCandidateRow>>;
  listTraversedComponents(scope: PluginScope): Promise<PluginResult<TraversedComponentRow>>;
  listUnrecognizedUtterances(scope: PluginScope): Promise<PluginResult<UnrecognizedUtteranceRow>>;
  listGenerativeAnswers(scope: PluginScope): Promise<PluginResult<GenerativeAnswerRow>>;
  listFeedback(scope: PluginScope): Promise<PluginResult<FeedbackRow>>;
  listUserPrompts(scope: PluginScope): Promise<PluginResult<UserPromptRow>>;
  listKnowledgeSources(scope: PluginScope): Promise<PluginResult<KnowledgeSourceRow>>;
  listNotCitedKnowledgeFiles(scope: PluginScope): Promise<PluginResult<NotCitedKnowledgeFileRow>>;
  listActiveKnowledgeByAgent(scope: PluginScope): Promise<PluginResult<ActiveKnowledgeByAgentRow>>;
  listTrackedVariables(scope: PluginScope): Promise<PluginResult<TrackedVariableRow>>;
  /**
   * Tools tab. One row per tool / action / MCP
   * server call / generative reasoning step the agent performed during a
   * conversation in scope. Sourced from the `cat_toolexecutions` ntext
   * column on cat_copilotkpi.
   */
  listToolExecutions(scope: PluginScope): Promise<PluginResult<ToolExecutionRow>>;
  listComponentsPerformance(scope: PluginScope): Promise<PluginResult<ComponentsPerformanceRow>>;
  listUsersByDate(scope: PluginScope): Promise<PluginResult<UsersByDateRow>>;
}

// ---------------------------------------------------------------------------
// Mock implementation
// ---------------------------------------------------------------------------

const AGENTS = ["Contoso HR Bot", "Field Service Agent", "IT Help Desk"];
const OUTCOMES = ["Engaged", "Resolved", "Escalated", "Abandoned"];
const COMPONENTS = [
  "Greeting", "Reset password", "Submit ticket", "Lookup employee",
  "FAQ knowledge", "Handoff to agent", "Order status", "Onboarding",
];

const SAMPLE_QUESTIONS = [
  "How do I reset my password?",
  "Where can I find my W-2?",
  "What's the holiday calendar?",
  "I need to escalate this issue.",
  "Can you check my ticket status?",
  "How do I install the VPN client?",
  "What are the office hours?",
  "Where do I submit expenses?",
];

const SAMPLE_ANSWERS = [
  "You can reset your password at https://aka.ms/reset.",
  "Your W-2 is available in the HR portal under 'Tax Documents'.",
  "The full calendar is in the employee handbook on page 4.",
  "I've created a ticket and routed it to a live agent.",
  "Your ticket status is 'In Progress' — assigned to Tier 2.",
  "Follow the IT setup guide at https://aka.ms/vpn-setup.",
  "Our help desk is open 9am–6pm local time, Mon–Fri.",
  "Expense submission lives in the Finance portal.",
];

function pick<T>(arr: T[], i: number): T {
  return arr[i % arr.length];
}

function makeGuid(seed: number): string {
  const h = (seed * 2654435761).toString(16).padStart(8, "0").slice(-8);
  return `${h}-mock-mock-mock-${h}${h.slice(0, 4)}`;
}

function dateInRange(scope: PluginScope, i: number): string {
  const start = new Date(scope.startDate);
  const end = new Date(scope.endDate);
  const span = Math.max(1, (end.getTime() - start.getTime()) / 86_400_000);
  const offset = (i * 1.3) % span;
  const d = new Date(start.getTime() + offset * 86_400_000);
  return d.toISOString();
}

export class MockConversationKpiPluginService implements IConversationKpiPluginService {
  async listConversations(scope: PluginScope): Promise<PluginResult<ConversationRow>> {
    const rows: ConversationRow[] = Array.from({ length: 24 }, (_, i) => ({
      conversationId: makeGuid(i + 1),
      agent: pick(AGENTS, i),
      aadObjectId: makeGuid(i + 100),
      conversationDate: dateInRange(scope, i),
      globalOutcome: pick(OUTCOMES, i),
      sessions: 1 + (i % 4),
      turns: 3 + ((i * 7) % 12),
      csat: 3 + ((i % 5) * 0.4),
      kpiUrl: "#",
    }));
    return { rows, isMock: true };
  }

  async listIntentCandidates(): Promise<PluginResult<IntentCandidateRow>> {
    const titles = ["Password reset", "Open ticket", "Update profile", "Knowledge lookup", "Status check"];
    const rows: IntentCandidateRow[] = Array.from({ length: 12 }, (_, i) => ({
      intentCandidateId: makeGuid(i + 200),
      title: pick(titles, i),
      ambiguousUtterance: pick(SAMPLE_QUESTIONS, i),
      conversationId: makeGuid(i + 1),
      kpiUrl: "#",
    }));
    return { rows, isMock: true };
  }

  async listTraversedComponents(): Promise<PluginResult<TraversedComponentRow>> {
    const triggers = ["User message", "Adaptive card", "Topic redirect", "Event trigger"];
    const rows: TraversedComponentRow[] = Array.from({ length: 14 }, (_, i) => ({
      componentName: pick(COMPONENTS, i),
      trigger: pick(triggers, i),
      outcome: pick(OUTCOMES, i),
      sessionId: makeGuid(i + 300),
      conversationId: makeGuid(i + 1),
      kpiUrl: "#",
    }));
    return { rows, isMock: true };
  }

  async listUnrecognizedUtterances(scope: PluginScope): Promise<PluginResult<UnrecognizedUtteranceRow>> {
    const statuses = ["Unhandled", "Recovered", "Escalated"];
    const rows: UnrecognizedUtteranceRow[] = Array.from({ length: 18 }, (_, i) => ({
      utterance: pick(SAMPLE_QUESTIONS, i + 3),
      sessionId: makeGuid(i + 400),
      startTimeUtc: dateInRange(scope, i),
      usedGenerativeAnswer: i % 2 === 0,
      usedAiKnowledge: i % 3 === 0,
      status: pick(statuses, i),
      outcome: pick(OUTCOMES, i),
      kpiUrl: "#",
    }));
    return { rows, isMock: true };
  }

  async listGenerativeAnswers(scope: PluginScope): Promise<PluginResult<GenerativeAnswerRow>> {
    const rows: GenerativeAnswerRow[] = Array.from({ length: 14 }, (_, i) => ({
      sessionId: makeGuid(i + 500),
      userQuery: pick(SAMPLE_QUESTIONS, i + 1),
      generatedAnswer: pick(SAMPLE_ANSWERS, i + 1),
      usedAiKnowledge: i % 2 === 1,
      startTimeUtc: dateInRange(scope, i),
      outcome: pick(OUTCOMES, i),
      kpiUrl: "#",
    }));
    return { rows, isMock: true };
  }

  async listFeedback(scope: PluginScope): Promise<PluginResult<FeedbackRow>> {
    const reactions = ["Like", "Like", "Dislike", "None"];
    const emojis = ["👍", "👍", "👎", "—"];
    const comments = ["Helpful!", "Great answer", "Not what I asked", undefined];
    const rows: FeedbackRow[] = Array.from({ length: 16 }, (_, i) => ({
      conversationId: makeGuid(i + 1),
      agent: pick(AGENTS, i),
      userMessage: pick(SAMPLE_QUESTIONS, i + 2),
      agentMessage: pick(SAMPLE_ANSWERS, i + 2),
      reaction: pick(reactions, i),
      reactionEmoji: pick(emojis, i),
      feedbackText: pick(comments, i),
      startTimeUtc: dateInRange(scope, i),
      outcome: pick(OUTCOMES, i),
      kpiUrl: "#",
    }));
    return { rows, isMock: true };
  }

  async listUserPrompts(scope: PluginScope): Promise<PluginResult<UserPromptRow>> {
    const rows: UserPromptRow[] = Array.from({ length: 20 }, (_, i) => ({
      conversationId: makeGuid(i + 1),
      agent: pick(AGENTS, i),
      conversationDate: dateInRange(scope, i),
      userMessage: pick(SAMPLE_QUESTIONS, i),
      agentResponse: pick(SAMPLE_ANSWERS, i),
      kpiUrl: "#",
    }));
    return { rows, isMock: true };
  }

  async listKnowledgeSources(): Promise<PluginResult<KnowledgeSourceRow>> {
    const sources = ["HR Handbook.pdf", "IT Setup Guide.docx", "Expense Policy.pdf", "Onboarding Wiki", "Product FAQ.html"];
    const rows: KnowledgeSourceRow[] = sources.map((knowledgeSourceName, i) => {
      const citations = 120 - i * 18;
      const notCitedAppearances = 30 + i * 8;
      return {
        knowledgeSourceName,
        knowledgeSourceType: "File",
        // Available = every time the file surfaced as a possible source
        // (cited turns + not-cited turns).
        availableAppearances: citations + notCitedAppearances,
        // Used = the agent looked at the file. Mock value: cited turns
        // plus roughly half the not-cited appearances (the agent looked
        // but didn't quote).
        usedAppearances: citations + Math.floor(notCitedAppearances / 2),
        citations,
        notCitedAppearances,
      } satisfies KnowledgeSourceRow;
    });
    return { rows, isMock: true };
  }

  async listNotCitedKnowledgeFiles(): Promise<PluginResult<NotCitedKnowledgeFileRow>> {
    const files = ["Legacy Wiki Snapshot.md", "2019 Travel Policy.pdf", "Test KB Article.html", "Draft Onboarding.docx", "Archived FAQ.pdf"];
    const rows: NotCitedKnowledgeFileRow[] = files.map((fileName, i) => ({
      fileName,
      appearances: 40 + (i * 12),
      agent: pick(AGENTS, i),
    }));
    return { rows, isMock: true };
  }

  async listActiveKnowledgeByAgent(): Promise<PluginResult<ActiveKnowledgeByAgentRow>> {
    const rows: ActiveKnowledgeByAgentRow[] = AGENTS.map((agent, i) => ({
      agent,
      activeFiles: 14 - i * 3,
      // Cited is always a subset of active — keep mock values comfortably
      // below so the grouped chart shows two clearly distinct bars.
      citedFiles: Math.max(0, Math.floor((14 - i * 3) * 0.4)),
    }));
    return { rows, isMock: true };
  }

  async listTrackedVariables(): Promise<PluginResult<TrackedVariableRow>> {
    const variables = [
      { name: "userIntent", value: "passwordReset" },
      { name: "employeeId", value: "E-21438" },
      { name: "region", value: "EMEA" },
      { name: "productName", value: "Surface Laptop 7" },
      { name: "userIntent", value: "orderStatus" },
      { name: "tier", value: "Premium" },
    ];
    const rows: TrackedVariableRow[] = variables.map((v, i) => ({
      conversationId: makeGuid(i + 1),
      kpiUrl: "#",
      name: v.name,
      value: v.value,
    }));
    return { rows, isMock: true };
  }

  async listToolExecutions(scope: PluginScope): Promise<PluginResult<ToolExecutionRow>> {
    const stepTypes = ["Mcp", "Code", "Action", "Reasoning", "CustomPrompt", "Other"];
    const statuses = ["Succeeded", "Succeeded", "Succeeded", "Failed", "Incomplete", "Skipped"];
    const tools = [
      "MicrosoftDataverse-DataverseMCPServerDeprecated:read_query",
      "Office365Outlook-SendEmail",
      "SharePoint-SendanHTTPrequesttoSharePoint",
      "MicrosoftLearnDocsMCP-MicrosoftLearnDocsMCP:search",
      "CaptureContextTool",
      "SendMessageTool",
      "PromptSummarizeWikiResults",
      "WorkIQCalendarMCP-WorkIQCalendarPreview:ListMeetings",
      "Office365Users-GetuserprofileV2",
      "MicrosoftTeams-Postmessageinachatorchannel",
    ];
    const rows: ToolExecutionRow[] = Array.from({ length: 28 }, (_, i) => {
      const stepType = pick(stepTypes, i);
      const status = pick(statuses, i + (i % 3));
      const toolName = pick(tools, i);
      const prefix = stepType === "Mcp" ? "MCP:" : stepType === "CustomPrompt" || stepType === "Other" ? "P:" : "";
      const componentId =
        stepType === "Code" || stepType === "Reasoning"
          ? stepType
          : `${prefix}cr123_agent.action.${toolName}`;
      return {
        sessionId: makeGuid(i + 800),
        componentId,
        toolName,
        stepType,
        executionTimeSeconds:
          status === "Skipped" ? null : Number((0.3 + (i % 9) * 0.45).toFixed(3)),
        status,
        failureMessage:
          status === "Failed"
            ? pick(["BadGateway", "Unauthorized", "Timeout", "NotFound"], i)
            : null,
        conversationId: makeGuid(i + 1),
        agent: pick(AGENTS, i),
        conversationDate: dateInRange(scope, i),
        outcome: pick(OUTCOMES, i),
        kpiUrl: "#",
      } satisfies ToolExecutionRow;
    });
    return { rows, isMock: true };
  }

  async listComponentsPerformance(): Promise<PluginResult<ComponentsPerformanceRow>> {
    const rows: ComponentsPerformanceRow[] = COMPONENTS.map((componentName, i) => ({
      componentName,
      sessions: 12_438 - i * 1_500,
      resolutionRate: 0.94 - i * 0.07,
      escalationRate: 0.011 + i * 0.04,
      csat: 4.6 - i * 0.12,
    }));
    return { rows, isMock: true };
  }

  async listUsersByDate(scope: PluginScope): Promise<PluginResult<UsersByDateRow>> {
    // Generate a synthetic per-day user series: ~25 +/- 15 users per day,
    // spread evenly across the scope. Lets the Users-by-date line chart
    // render plausibly in mock mode without bursting unrealistically.
    const start = new Date(scope.startDate);
    const end = new Date(scope.endDate);
    const span = Math.max(
      1,
      Math.round((end.getTime() - start.getTime()) / 86_400_000),
    );
    const rows: UsersByDateRow[] = [];
    for (let i = 0; i <= span; i++) {
      const d = new Date(start.getTime() + i * 86_400_000);
      const date = d.toISOString().slice(0, 10);
      // Smooth-ish series with a mild mid-range bump.
      const wave = Math.sin((i / Math.max(span, 1)) * Math.PI);
      const users = Math.max(0, Math.round(20 + wave * 30 + ((i * 7) % 11)));
      rows.push({ date, users });
    }
    return { rows, isMock: true };
  }
}

// ---------------------------------------------------------------------------
// Default export — Real Dataverse implementation, no silent mock fallback.
//
// Per product decision: tabs MUST show real cat_copilotkpi rows, never the
// illustrative mock placeholders. If the live fetch errors or times out we
// re-throw so React Query (usePluginRows) can retry with exponential
// backoff — leaving the tab in its loading state until real data lands.
// The mock implementation above is kept only for tests and ad-hoc design
// previews.
// ---------------------------------------------------------------------------

import { RealConversationKpiPluginService } from "./RealConversationKpiPluginService";
import { withTimeout } from "./withTimeout";

/**
 * Last-resort guard for a call that never settles. Each Dataverse page
 * request already has its own timeout (see CopilotKpiService), so this
 * outer bound only needs to cover a whole bounded chunk, including time
 * spent waiting for a free request slot behind other chunks.
 */
const REAL_TIMEOUT_MS = 600_000;

class RealOnlyConversationKpiPluginService implements IConversationKpiPluginService {
  private real = new RealConversationKpiPluginService();

  clearCache(): void {
    this.real.clearCache();
  }

  private async callReal<T>(
    realFn: (s: PluginScope) => Promise<PluginResult<T>>,
    scope: PluginScope,
  ): Promise<PluginResult<T>> {
    try {
      // A successful empty result is NOT a failure; pass it through so the
      // tab renders its own empty state instead of looping forever.
      return await withTimeout(realFn.call(this.real, scope), REAL_TIMEOUT_MS);
    } catch (err) {
      // Surface the underlying error so the user can see WHY in DevTools.
      // The promise still rejects — React Query retries automatically.
      const msg = (err as Error)?.message ?? String(err);
       
      console.warn("[ConversationKpiPluginService] live Dataverse fetch failed — will retry:", msg);
      throw err;
    }
  }

  listConversations(scope: PluginScope) {
    return this.callReal(this.real.listConversations, scope);
  }
  listIntentCandidates(scope: PluginScope) {
    return this.callReal(this.real.listIntentCandidates, scope);
  }
  listTraversedComponents(scope: PluginScope) {
    return this.callReal(this.real.listTraversedComponents, scope);
  }
  listUnrecognizedUtterances(scope: PluginScope) {
    return this.callReal(this.real.listUnrecognizedUtterances, scope);
  }
  listGenerativeAnswers(scope: PluginScope) {
    return this.callReal(this.real.listGenerativeAnswers, scope);
  }
  listFeedback(scope: PluginScope) {
    return this.callReal(this.real.listFeedback, scope);
  }
  listUserPrompts(scope: PluginScope) {
    return this.callReal(this.real.listUserPrompts, scope);
  }
  listKnowledgeSources(scope: PluginScope) {
    return this.callReal(this.real.listKnowledgeSources, scope);
  }
  listNotCitedKnowledgeFiles(scope: PluginScope) {
    return this.callReal(this.real.listNotCitedKnowledgeFiles, scope);
  }
  listActiveKnowledgeByAgent(scope: PluginScope) {
    return this.callReal(this.real.listActiveKnowledgeByAgent, scope);
  }
  listTrackedVariables(scope: PluginScope) {
    return this.callReal(this.real.listTrackedVariables, scope);
  }
  listToolExecutions(scope: PluginScope) {
    return this.callReal(this.real.listToolExecutions, scope);
  }
  listComponentsPerformance(scope: PluginScope) {
    return this.callReal(this.real.listComponentsPerformance, scope);
  }
  listUsersByDate(scope: PluginScope) {
    return this.callReal(this.real.listUsersByDate, scope);
  }
}

const realOnlyPluginService = new RealOnlyConversationKpiPluginService();

export const pluginService: IConversationKpiPluginService = realOnlyPluginService;

/** Drops every cached Dataverse batch so the next requests fetch fresh rows. */
export function clearConversationKpiCaches(): void {
  realOnlyPluginService.clearCache();
}
