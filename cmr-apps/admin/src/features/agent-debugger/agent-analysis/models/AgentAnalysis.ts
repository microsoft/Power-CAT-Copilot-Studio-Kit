// Contract between the screens and the Dataverse service that reads transcripts

export type PathStatus = "completed" | "failed" | "topic" | string;

export interface PathStep {
  name: string;
  status: PathStatus;
  ms: number | null;
  kind: string | null;
}

export interface ToolFailure {
  tool: string;
  error: string;
  /** The service's own words, trimmed. */
  message?: string;
  /** Logged as Completed, but the result was an error. */
  hidden?: boolean;
}

/** Knowledge-search outcomes of one conversation, from KnowledgeTraceData. */
export interface KnowledgeUse {
  /** Turns where knowledge was searched and an answer came back. */
  answered: number;
  /** Turns where knowledge was searched but no answer came back. */
  missed: number;
  /** Readable names of the sources cited, one entry per citing turn. */
  cited: string[];
  /** Source types that failed during a search. */
  failed: string[];
  /** What searches returned: document URLs without the query, titles, and cited source ids. Capped. */
  refs?: string[];
}

/** How a user message was handled when no topic matched it. */
export type Unrecognized = "Unknown intent" | "Fallback" | "Generative answers";

/** One user message and what happened to it. Text is clipped. */
export interface Turn {
  text: string;
  /** Time to the agent's first reply. */
  ms: number | null;
  /**
   * Of `ms`, the time tools, searches, topics and connected agents were running; the rest is the agent planning and
   * writing the answer. Missing for classic agents, whose transcripts don't time their steps.
   */
  stepMs?: number;
  /** First topic or plan step that ran for it. */
  topic: string | null;
  unrecognized?: Unrecognized;
  /** Knowledge was searched and found nothing. */
  noAnswer?: boolean;
  /** The Multiple Topics Matched system topic ran. */
  ambiguous?: boolean;
  failed?: boolean;
  /** The agent's first reply to it, clipped. */
  reply?: string;
}

export interface Feedback {
  reaction: "like" | "dislike";
  comment: string;
  /** The agent reply that was rated, in full, with line breaks. */
  reply: string;
  /** The user message that reply answered. */
  prompt: string;
}

/** The "Multiple topics matched" system topic: what the user said, what was offered, what they picked. */
export interface Ambiguity {
  utterance: string;
  options: string[];
  /** The option picked, or "None of these"; null when the person never answered. */
  picked: string | null;
}

/** Copilot Studio's own session analytics (SessionInfo). */
export interface SessionResult {
  /** Engaged or Unengaged. */
  type: string | null;
  /** Resolved, Escalated, HandOff, Abandoned or None. */
  outcome: string | null;
  /** e.g. UserExit, AgentTransferFromQuestionMaxAttempts, SystemError. */
  reason: string | null;
  turns: number | null;
}

/** Copilot Studio's analytics counted the conversation as engaged. */
export const isEngaged = (c: { session?: SessionResult | null }) => c.session?.type === "Engaged";

/** Per-conversation digest computed from one transcript. Keeps clipped user prompts, not full message history. */
export interface ConversationDigest {
  agent: string;
  id: string;
  /** Full transcript name; the Kit's Agent Debugger opens a conversation by it. */
  transcriptName: string;
  start: string;
  engine: string;
  channel: string | null;
  design: boolean;
  userMsgs: number;
  botMsgs: number;
  toolFailure: boolean;
  consent: boolean;
  failures: ToolFailure[];
  /** Set when the conversation called a connected agent: the id its transcripts are named after. */
  connectedConversation?: string;
  consentConnectors: string[];
  /** Raw ids of the tools, agents and skills called ("toolName|display name" or a plan step id), to match against the agent's setup. */
  calls?: string[];
  path: PathStep[];
  topics: string[];
  replyMs: number[];
  knowledge: KnowledgeUse;
  turns: Turn[];
  /** Copilot Studio's session analytics; null when the agent's harness doesn't classify sessions. */
  session: SessionResult | null;
  /** Escalation was asked for (Escalate topic, EscalationRequested) or the session handed off. */
  escalated: boolean;
  feedback: Feedback[];
  /** CSAT survey rating, 1–5. */
  csat: number | null;
  ambiguous: Ambiguity[];
  durationSec: number | null;
  events: number;
  noise: number;
  /** Entra (AAD) object id of the person who chatted; null on anonymous channels (Direct Line, web chat). Never a name. */
  user?: string | null;
}

/** A count that may be capped by a query limit. Never show `total` without `isCapped`. */
export interface RecordCount {
  total: number;
  isCapped: boolean;
}

export interface AgentSummary {
  agent: string;
  /** Bot id. */
  id: string;
  /** The agent's icon, base64 PNG, when it has one. */
  icon?: string;
  records: number;
  first: string | null;
  last: string | null;
}

export interface AgentList {
  items: AgentSummary[];
  environment: string;
  queryMs: number;
  /** Size of the sample and measured scan timings, for the notes drawer. */
  sample: { conversations: number; records: number; fullScanMs: [number, number] | null; recordsPerPass: [number, number] | null };
}

export interface EnvironmentSummary {
  id: string;
  name: string;
  /** Dataverse org URL, e.g. https://contoso.crm.dynamics.com */
  url: string;
  /** The environment this app is running in. */
  isCurrent: boolean;
}

/** What the analysis needs in the app's own environment: the Dataverse connection reference and the Analyze agent flow. */
export interface SetupStatus {
  environmentId: string;
  environmentName: string;
  /** The Kit's Dataverse connection reference (cat_CopilotStudioAcceleratorDataverse), which the flow uses. */
  connectionReference: { id: string; displayName: string; logicalName: string; connectorId: string; connectionId: string | null; active: boolean } | null;
  flow: { workflowId: string; flowId: string | null; name: string; on: boolean; modifiedOn: string | null } | null;
}

/** Someone else's analysis of an agent that hasn't finished: who started it, and when it last moved. */
export interface OtherRun { by: string; since: string }

/** An existing connection the signed-in person can pick for the connection reference. */
export interface AvailableConnection {
  /** The connection's name in Power Apps, the value a connection reference stores. */
  name: string;
  displayName: string;
  status: string;
  createdBy: string;
  createdTime: string;
}

export interface ScanParams {
  environment: string;
  agent: string;
  /** Start of the analyzed period, ISO. */
  since: string;
  /** End of the analyzed period, ISO. */
  until: string;
}

export interface ScanProgress {
  /** Conversations the run analyzes; 0 while the server is still finding them. */
  planned: number;
  /** Conversations analyzed so far. */
  read: number;
  elapsedMs: number;
}

export interface ScanResult {
  items: ConversationDigest[];
  /** Conversations in the period; past `ANALYSIS.maxConversations` the newest ones are analyzed. */
  recordsInRange: RecordCount;
  /** Conversations in the period that weren't analyzed because of the cap. */
  beyond: number;
}

export interface IAgentAnalysisService {
  listEnvironments(): Promise<EnvironmentSummary[]>;
  /** Every environment, before the access check. Fast; use for names and the default pick. */
  listAllEnvironments(): Promise<EnvironmentSummary[]>;
  /** Triggers the deferred background environment access check immediately (e.g. when the picker opens). */
  checkAllEnvironments?: () => void;
  listAgents(environment: string): Promise<AgentList>;
  /** Lazy base64 PNG icons keyed by bot id, loaded after the agents list renders. */
  listAgentIcons?: (environment: string) => Promise<Map<string, string>>;
  /** Records in this range, before starting an analysis. */
  preview(environment: string, agent: string, since: string, until: string): Promise<{ recordsInRange: RecordCount; lastActivity: string | null }>;
  /** Recent conversations for today's single-conversation picker. */
  listConversations(environment: string, agent: string, since: string, until: string, top: number): Promise<ConversationDigest[]>;
  /** Link that opens the agent, or one of its conversations, in the Agent Debugger's conversation view. */
  debuggerLink(environment: string, agent: string, transcriptName?: string): Promise<string | null>;
  /** The connection reference and the Analyze agent flow in the app's own environment. */
  setupStatus(): Promise<SetupStatus>;
  /** Turns the Analyze agent flow on or off. */
  setFlowOn(on: boolean): Promise<void>;
  /** The existing connections for a connector in the app's environment. */
  connections(connectorId: string): Promise<AvailableConnection[]>;
  /** Points the connection reference at an existing connection. */
  setConnection(connectionReferenceId: string, connectionName: string): Promise<void>;
  /** The team's analyses of the agents in an environment (each agent's latest, whoever ran it), keyed by agent name. */
  savedAnalyses(environment: string): Promise<Map<string, SavedAnalysis>>;
  /** The team's analysis of one agent (its latest, whoever ran it), read fresh; null when no one has analyzed it. */
  analysis(environment: string, agent: string): Promise<SavedAnalysis | null>;
  /** Asks the server to analyze the period; the analysis flow picks it up within seconds. */
  startAnalysis(environment: string, agent: string, since: string, until: string): Promise<SavedAnalysis>;
  /** Analyzes the next older conversations of the agent's published analysis, when it stopped at the cap. */
  continueAnalysis(environment: string, agent: string): Promise<SavedAnalysis>;
  /** Other people's analyses still running in an environment, keyed by agent name; while one runs, no one else can start one. */
  othersRunning(environment: string): Promise<Map<string, OtherRun>>;
  /** Stops the run in progress; the published analysis stays. */
  stopAnalysis(environment: string, agent: string): Promise<void>;
  /** Conversations a run has written so far. */
  countAnalyzed(analysis: SavedAnalysis, run: string): Promise<number>;
  /** A run's conversations with their digest row ids; with `since`, only those written at or after it (to follow a run in progress). `onPage` gets each page as it's read. */
  loadAnalyzed(environment: string, agent: string, analysis: SavedAnalysis, run: string, since?: string,
    onPage?: (rows: { id: string; createdOn: string; digest: ConversationDigest }[]) => void): Promise<{ id: string; createdOn: string; digest: ConversationDigest }[]>;
  /** Records the published run's failure and problem counts for the agents grid; null when no conversation was long enough to analyze. */
  saveCounts(analysis: SavedAnalysis, failed: number | null, issues: number | null): Promise<void>;
  /** Why the published run couldn't analyze some conversations: each reason and how many it applies to, most first. */
  failures(analysis: SavedAnalysis): Promise<[string, number][]>;
  /** Tools, agents, skills and knowledge sources the agent is set up with. */
  agentSetup(environment: string, agent: string): Promise<SetupItem[]>;
}

export type RunStatus = "Running" | "Succeeded" | "Failed" | "Interrupted" | "Cancelled";

/**
 * One person's analysis of one agent (a cat_agentdebuggeranalysis row): the published run the app shows, and the run
 * the server is working on. Each run's conversations are digests in the elastic table, partitioned by this row's id.
 * The team shares analyses: everyone is shown the agent's latest one, whoever ran it.
 */
export interface SavedAnalysis {
  id: string;
  /** Published run; null until the first run finishes. */
  run: string | null;
  /** Period the published run covers, ISO. */
  from: string;
  to: string;
  conversations: number;
  /** Conversations the published run couldn't analyze; each has a reason (see `failures`). */
  notAnalyzed: number;
  conversationsInRange: number;
  /**
   * Set when the period had more conversations than one run covers: older ones, from this start time back, weren't
   * analyzed. "Analyze older conversations" continues the run from here. ISO.
   */
  olderBefore?: string;
  /** When the published run finished, ISO. */
  savedOn: string;
  /** Counted by the app when it opens the run; missing until then. */
  failed?: number;
  issues?: number;
  status: RunStatus;
  message?: string;
  /** Run in progress and its period. */
  pending: { run: string; from: string; to: string } | null;
  /** Last change to the row, ISO; a run that hasn't moved in a long time is treated as interrupted. */
  modifiedOn: string;
  /** Who ran it. Analyses are common to the team: everyone sees the agent's latest one, whoever ran it. */
  by: string;
  /** The signed-in person ran it; only they can stop its run in progress. */
  mine: boolean;
  /** The analyzed agent (bot id): the partition of its digests, one per conversation. */
  botId: string;
}
/** One component of the agent's setup, with what a transcript could call it. */
export interface SetupItem {
  name: string;
  source: "tool" | "agent" | "skill" | "knowledge";
  /** Normalized ids a call may use: schema name and its tail, display names, operation id. */
  keys: string[];
  /** Knowledge: the site or file URL documents start with. */
  url?: string;
  /** Knowledge: an uploaded or linked file's name. */
  file?: string;
  /** An MCP server; its calls name the server's operations, not the server. */
  mcp?: boolean;
}

export class AgentAnalysisError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AgentAnalysisError";
  }
}

export const ANALYSIS = {
  /** Most conversations one run covers, newest first (the analysis flow's cap); older ones can be analyzed after. */
  maxConversations: 10000,
  /** How often the app checks a run in progress. */
  pollMs: 15000,
  /** A run with no change for this long is shown as interrupted. */
  staleMs: 60 * 60 * 1000,
  /** Digests expire this many days after they were written (the digest table's time to live). */
  keepDays: 30,
} as const;

/** Must match ConversationParser.Version in the server plug-in, which writes the digests. */
export const PARSER_VERSION = 12;