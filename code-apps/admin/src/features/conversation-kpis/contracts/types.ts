/**
 * Conversation KPIs - TypeScript contracts
 *
 * Feature-specific types for the Conversation KPIs page. Mirrors the
 * Agent Insights Hub patterns but isolated so the two features don't
 * cross-depend.
 */

import type React from "react";

// ---------------------------------------------------------------------------
// Filter State
// ---------------------------------------------------------------------------

export interface FilterState {
  selectedConfigId: string;
  dateRange: string;
  customStartDate: string;
  customEndDate: string;
  /** Incremented by a manual refresh so every dataset reloads. */
  refreshNonce: number;
}

export interface DateFilter {
  startDate: Date;
  endDate: Date;
}

export interface FilterContextType extends FilterState {
  /**
   * Date choices as shown in the filter bar. `dateRange` / `customStartDate`
   * / `customEndDate` above are the APPLIED values that drive data; a custom
   * range is applied only once both dates are set (start ≤ end), so the
   * previous results stay on screen while the user is still picking.
   */
  draftDateRange: string;
  draftCustomStartDate: string;
  draftCustomEndDate: string;
  setSelectedConfigId: (id: string) => void;
  setDateRange: (range: string) => void;
  setCustomStartDate: (date: string) => void;
  setCustomEndDate: (date: string) => void;
  configurations: AgentConfiguration[];
  loadingConfigurations: boolean;
  configurationsError: boolean;
  getDateFilter: () => DateFilter;
  /** Discards cached data and reloads every dataset for the current filters. */
  refresh: () => void;
}

// ---------------------------------------------------------------------------
// Entity types
// ---------------------------------------------------------------------------

/** Minimal projection of active Conversation KPI configurations for the Agent slicer. */
export interface AgentConfiguration {
  cat_copilotconfigurationid: string;
  cat_name: string;
  cat_agentname?: string;
  cat_copilotid?: string;
  cat_configurationtypescodes?: string;
  statecode?: number;
  /**
   * Pre-encoded slicer value carrying ALL ids that share this row's
   * display label, so the OData filter layer can scope KPIs across
   * every config version / copilot id that resolves to the same agent
   * name (PBI parity — its `Agent` slicer column collapses duplicates
   * by display string, not by cat_copilotid). Format:
   *   `g:<copilotId1>,<copilotId2>|<cfgId1>,<cfgId2>`
   * The `|` separates copilot-ids (filtered on `cat_copilotid`) from
   * orphan cfg-ids (filtered on `_cat_copilotconfigurationid_value`).
   * Empty when the row has no usable identifiers.
   */
  groupValue?: string;
}

/** Daily aggregate row from cat_transcriptmetrics. */
export interface TranscriptMetrics {
  cat_transcriptmetricsid: string;
  cat_agentid?: string;
  cat_agentname?: string;
  cat_conversationdate: string;
  cat_channelid?: string;
  cat_datasourcecode?: number;
  cat_totalconversations?: number;
  cat_sessioncount?: number;
  cat_engagedcount?: number;
  cat_unengagedcount?: number;
  cat_resolvedcount?: number;
  cat_escalatedcount?: number;
  cat_abandonedcount?: number;
  cat_totalturns?: number;
  cat_csatcount?: number;
  cat_csatscore?: number;
  cat_feedbacklikecount?: number;
  cat_feedbackdislikecount?: number;
  _cat_agentconfiguration_value?: string;
}

// ---------------------------------------------------------------------------
// Aggregates (computed in browser)
// ---------------------------------------------------------------------------

export interface KpiSeriesPoint {
  date: string;            // ISO yyyy-mm-dd
  conversations: number;
  sessions: number;
  turns: number;
  users: number;
  csat: number;
  engagementRate: number;
  resolutionRate: number;
  escalationRate: number;
  abandonRate: number;
  // Daily counts behind the rates. Surfaced so KPI-card sparklines can plot
  // numerator counts instead of daily rates: with sparse traffic, daily rates
  // spike to 100% on any day that had a single session, making the spark
  // look noisy even when the window rate rounds to 0.0%. Counts give the same
  // visual semantics as Conversations/Sessions/Turns cards.
  engagedCount: number;
  resolvedCount: number;
  escalatedCount: number;
  abandonedCount: number;
  csatRespondents: number;
}

export interface ConversationKpiAggregates {
  conversations: number;
  sessions: number;
  turns: number;
  users: number;
  csat: number;
  csatHasData: boolean;
  engagementRate: number;
  resolutionRate: number;
  escalationRate: number;
  abandonRate: number;
  likeRate: number;
  dislikeRate: number;
  feedbackTotal: number;
  series: KpiSeriesPoint[];
}

// ---------------------------------------------------------------------------
// Plugin detail row types (each detail tab maps to one of these)
// ---------------------------------------------------------------------------

export type GlobalOutcome = "Engaged" | "Resolved" | "Escalated" | "Abandoned" | "Unengaged" | string;
export type FeedbackReaction = "Like" | "Dislike" | "None" | string;

export interface ConversationRow {
  conversationId: string;
  agent: string;
  /**
   * Channel the conversation originated on (e.g. "pva-studio",
   * "pva-autonomous", "msteams"). Matches the PBI Conversations table's
   * `Channel ID` column.
   */
  channelId?: string;
  aadObjectId?: string;
  conversationDate: string;
  globalOutcome: GlobalOutcome;
  sessions: number;
  turns: number;
  csat?: number;
  kpiUrl?: string;
}

export interface IntentCandidateRow {
  intentCandidateId: string;
  title: string;
  ambiguousUtterance: string;
  conversationId: string;
  kpiUrl?: string;
  /** ISO date of the parent conversation; used to list newest first. */
  conversationDate?: string;
}

export interface TraversedComponentRow {
  componentName: string;
  trigger: string;
  outcome: GlobalOutcome;
  sessionId: string;
  conversationId: string;
  kpiUrl?: string;
  /** ISO date of the parent conversation; used to list newest first. */
  conversationDate?: string;
  // Raw componentId from the traversed-component JSON event (lowercased).
  // Empty string when the event had no componentId field. Surfaced
  // primarily for diagnostics — the RRD aggregator uses it to identify
  // events whose lookup missed against the Components universe so the
  // PBI-vs-app blank-topic discrepancy can be reverse-engineered from
  // the browser console.
  componentId?: string;
}

export interface UnrecognizedUtteranceRow {
  utterance: string;
  sessionId: string;
  startTimeUtc: string;
  usedGenerativeAnswer: boolean;
  usedAiKnowledge: boolean;
  status: string;
  outcome: GlobalOutcome;
  kpiUrl?: string;
}

export interface GenerativeAnswerRow {
  sessionId: string;
  userQuery: string;
  generatedAnswer: string;
  usedAiKnowledge: boolean;
  startTimeUtc: string;
  outcome: GlobalOutcome;
  kpiUrl?: string;
}

export interface FeedbackRow {
  conversationId: string;
  agent: string;
  userMessage: string;
  agentMessage: string;
  reaction: FeedbackReaction;
  reactionEmoji?: string;
  feedbackText?: string;
  startTimeUtc: string;
  outcome: GlobalOutcome;
  kpiUrl?: string;
}

export interface UserPromptRow {
  conversationId: string;
  agent: string;
  conversationDate: string;
  userMessage: string;
  agentResponse: string;
  kpiUrl?: string;
}

export interface KnowledgeSourceRow {
  knowledgeSourceName: string;
  /**
   * Plugin-emitted `Knowledge Source Type` (e.g. "File", "Topic",
   * "Web"). Empty string when the event payload omits the field. PBI's
   * "Most cited files" pie filters to Type = "File" — mirror that.
   */
  knowledgeSourceType: string;
  /**
   * Count of events where the file was Available to answer the user's
   * query (the agent saw it in its knowledge index). Mirrors the
   * `Available = true` rows on the underlying knowledge-source event.
   */
  availableAppearances: number;
  /**
   * Count of events where the agent actually Used the file (looked it
   * up while answering). Mirrors `Used = true`. Drives PBI's
   * `_Measures.Active Knowledge Files` when distinct-counted per file.
   */
  usedAppearances: number;
  /**
   * Count of events where the file was explicitly Cited in the agent's
   * answer. Drives PBI's `Top 5 Knowledge File Citations` pie and
   * `_Measures.Cited Knowledge Files` when distinct-counted per file.
   */
  citations: number;
  /**
   * Count of events where the file was Available to the agent for the
   * query but did NOT make it into the citations (Available = true AND
   * Cited = false). Drives PBI's `Top Available Not Cited File
   * Appearances` table.
   */
  notCitedAppearances: number;
}

export interface NotCitedKnowledgeFileRow {
  fileName: string;
  appearances: number;
  agent: string;
}

export interface ActiveKnowledgeByAgentRow {
  agent: string;
  /**
   * Distinct knowledge files the agent actually used or referenced while
   * answering (i.e. appeared in the knowledge-source list with any
   * activity). Mirrors PBI's `_Measures.Active Knowledge Files`.
   */
  activeFiles: number;
  /**
   * Distinct knowledge files explicitly cited in the agent's responses
   * (subset of `activeFiles` where `citations > 0`). Mirrors PBI's
   * `_Measures.Cited Knowledge Files` — the second series in the
   * "Active vs cited files by agent" grouped column chart.
   */
  citedFiles: number;
}

export interface TrackedVariableRow {
  conversationId: string;
  kpiUrl?: string;
  name: string;
  value: string;
}

// ---------------------------------------------------------------------------
// Tools tab
// ---------------------------------------------------------------------------

/**
 * Canonical tool-step buckets emitted by the Conversation KPI plugin for
 * the `cat_toolexecutions` ntext column. Mirrors the `Step Type` values:
 *   - "Mcp"          → MCP server call (e.g. Microsoft Learn Docs MCP)
 *   - "Code"         → Code interpreter step
 *   - "Action"       → Connector action (e.g. Office 365, SharePoint)
 *   - "Reasoning"    → Generative orchestrator reasoning step
 *   - "CustomPrompt" → Maker-defined prompt
 *   - "Other"        → Built-in tool (CaptureContextTool / SendMessageTool / etc.)
 */
export type ToolStepType =
  | "Mcp"
  | "Code"
  | "Action"
  | "Reasoning"
  | "CustomPrompt"
  | "Other"
  | string;

/**
 * Canonical execution-status buckets emitted by the plugin. `Skipped`
 * appears when the orchestrator decides not to run the tool; `Incomplete`
 * when the tool started but did not finish.
 */
export type ToolExecutionStatus =
  | "Succeeded"
  | "Failed"
  | "Incomplete"
  | "Skipped"
  | string;

/**
 * One row per JSON array element in `cat_toolexecutions`. Used by the
 * Tools tab — drives the detail grid plus every aggregate visual
 * (top-tools bar, step-type donut, status donut, KPI cards). All
 * conversation-level context (`conversationId`, `agent`,
 * `conversationDate`, `outcome`) is attached by the
 * `RealConversationKpiPluginService.contextFor` helper so the grid can
 * filter / sort by these PBI-parity columns.
 */
export interface ToolExecutionRow {
  /** Synthetic session identifier produced by the plugin. */
  sessionId: string;
  /**
   * Tool / action / MCP-server / step identifier as emitted by the
   * orchestrator. Examples:
   *   - "MCP:cr123_agentA.action.MicrosoftDataverse-DataverseMCPServerDeprecated:read_query"
   *   - "cr123_agentB.action.Office365Outlook-SendEmail"
   *   - "P:CaptureContextTool"
   *   - "Code" | "Reasoning"
   */
  componentId: string;
  /**
   * Display-friendly tool name derived from `componentId`. Strips the
   * leading prefix ("MCP:", "P:") and unwraps the `{agentId}.action.`
   * envelope to "{ConnectorService}-{ActionName}". Falls back to the raw
   * component id for unrecognized shapes.
   */
  toolName: string;
  /** Categorical bucket for the step type. */
  stepType: ToolStepType;
  /** Execution duration in seconds. `null` when the orchestrator never recorded a value (e.g. for an Incomplete step). */
  executionTimeSeconds: number | null;
  /** Outcome of the tool invocation. */
  status: ToolExecutionStatus;
  /** Free-form error string when `status === "Failed"`; `null` otherwise. */
  failureMessage: string | null;
  conversationId: string;
  agent: string;
  conversationDate: string;
  outcome: GlobalOutcome;
  kpiUrl?: string;
}

export interface ComponentsPerformanceRow {
  componentName: string;
  sessions: number;
  resolutionRate: number;
  escalationRate: number;
  csat: number;
}

/**
 * One row per calendar day in scope. `users` is the count of distinct
 * `cat_userid` values observed on that day; derived from the cat_copilotkpis
 * sample (capped at COPILOT_KPI_MAX_ROWS most-recent rows) so the value is a
 * lower bound when the scope exceeds the cap. Mirrors the PBI
 * `Users over time` line measure (`DistinctCount(cat_userid)` per Date).
 */
export interface UsersByDateRow {
  date: string;   // ISO yyyy-mm-dd
  users: number;
}

// ---------------------------------------------------------------------------
// Component-prop types
// ---------------------------------------------------------------------------

export interface KpiCardProps {
  label: string;
  value: string;
  series?: { date: string; value: number }[];
  variant?: "neutral" | "positive" | "warning" | "negative";
  tooltip?: string;
  loading?: boolean;
  icon?: React.ReactElement;
}

export interface ChartCardProps {
  title: string;
  tooltip?: string;
  children: React.ReactNode;
  minHeight?: string;
  /** Optional right-aligned content (e.g. a small slicer). */
  toolbar?: React.ReactNode;
  /**
   * Optional secondary label rendered immediately below the title in a
   * dimmer caption style. Used for PBI-style subtitles such as
   * "Top 5 files by citation count" / "Distinct files used or cited".
   */
  subtitle?: string;
  /**
   * When true, the chart body is replaced by a centered spinner. Use this
   * while the underlying React Query is in flight so the section signals
   * "loading in background" instead of looking like an empty visual.
   */
  isLoading?: boolean;
  /**
   * When true, the Card is laid out as a flex column with the body set
   * to `flex: 1 1 auto`, so the visual fills any extra vertical space
   * granted by a parent grid row instead of leaving blank padding below.
   * Opt-in (default false) so other tabs keep their natural sizing.
   */
  fillHeight?: boolean;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const DATE_RANGE_OPTIONS = [
  { value: "last7days", label: "Last 7 days", daysBack: 7 },
  { value: "last30days", label: "Last 30 days", daysBack: 30 },
  { value: "last90days", label: "Last 90 days", daysBack: 90 },
  { value: "last180days", label: "Last 180 days", daysBack: 180 },
  { value: "last365days", label: "Last 365 days", daysBack: 365 },
  { value: "custom", label: "Custom range", daysBack: null },
] as const;

/**
 * Mandatory chart color palette (10 slots, slot order is significant).
 * Source: `docs/fluent-ui-v9/Controls/Chart.md` → "MUST USE THE FOLLOWING
 * Chart Colors". EVERY chart in this feature must source its colors
 * from this constant — no hex literals in tabs / wrappers.
 *
 * Slot 1: #637CEF    Slot 6: #3A96DD
 * Slot 2: #E3008C    Slot 7: #CA5010
 * Slot 3: #2AA0A4    Slot 8: #57811B
 * Slot 4: #9373C0    Slot 9: #B146C2
 * Slot 5: #13A10E    Slot 10: #AE8C00
 */
export const CHART_PALETTE = [
  "#637CEF",
  "#E3008C",
  "#2AA0A4",
  "#9373C0",
  "#13A10E",
  "#3A96DD",
  "#CA5010",
  "#57811B",
  "#B146C2",
  "#AE8C00",
] as const;

export const CHART_COLORS = {
  // Brand-tinted slots used by sidebar KPI sparklines and the
  // "default series" fallback. Both map to palette slots so we never
  // emit a non-palette hex from any chart wrapper.
  brand: CHART_PALETTE[0],       // #637CEF (slot 1)
  brandAlt: CHART_PALETTE[5],    // #3A96DD (slot 6)
  // Outcome semantics — chosen from the palette to keep meaning while
  // staying inside the mandated 10-color set.
  //   Resolved   → green   (slot 5  #13A10E)
  //   Escalated  → orange  (slot 7  #CA5010)
  //   Abandoned  → magenta (slot 2  #E3008C)
  //   Engaged    → blue    (slot 6  #3A96DD)
  //   Unengaged  → teal    (slot 3  #2AA0A4)
  resolved: CHART_PALETTE[4],
  escalated: CHART_PALETTE[6],
  abandoned: CHART_PALETTE[1],
  engaged: CHART_PALETTE[5],
  unengaged: CHART_PALETTE[2],
  csat: CHART_PALETTE[4],        // green (matches "good rating")
  like: CHART_PALETTE[4],        // green
  dislike: CHART_PALETTE[6],     // orange
  neutral: CHART_PALETTE[2],     // teal
} as const;

export const OUTCOME_COLORS: Record<string, string> = {
  Resolved: CHART_COLORS.resolved,
  Escalated: CHART_COLORS.escalated,
  Abandoned: CHART_COLORS.abandoned,
  Engaged: CHART_COLORS.engaged,
  Unengaged: CHART_COLORS.unengaged,
};

export const REACT_QUERY_STALE_TIME = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_PAGE_SIZE = 20;
