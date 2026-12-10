import type { AgentDetailsOption } from "../services/dataverse-agent-service";

export interface DebuggerDeepLinkResolution {
  requestKey: string;
  conversationId: string;
  agent: AgentDetailsOption | null;
  error: string | null;
  incomplete: boolean;
}

/** Normalize Dataverse IDs for deep-link comparisons. */
export function normalizeRecordId(value: string): string {
  return value.trim().replace(/[{}]/g, "").toLowerCase();
}

/** Normalize an environment URL to its origin for discovery and matching. */
export function normalizeEnvironmentUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    return `${url.protocol}//${url.host}`.toLowerCase();
  } catch {
    return value.trim().replace(/\/+$/g, "").toLowerCase();
  }
}

/** Route of the conversation debugger; the analyzer is Agent Debugger's default view. */
export const CONVERSATION_DEBUGGER_HREF = "#/agent-debugger?view=conversation";

/**
 * Whether Agent Debugger opens its analyzer (every agent across its conversations) rather than the conversation
 * debugger. The analyzer is the default; `?view=conversation` or a link to an agent or conversation opens the debugger.
 */
export function opensAnalyzer(params: URLSearchParams): boolean {
  const view = params.get("view")?.trim().toLowerCase();
  if (view === "analyzer") return true;
  if (view === "conversation") return false;
  return !["conversationId", "environmentUrl", "environmentId", "agentId"].some((k) => params.get(k)?.trim());
}

/** An agent's analysis in the analyzer: the environment ID and the agent's name. */
export interface AnalyzerAgent {
  environmentId: string;
  agent: string;
}

/** Route of the analyzer opened on one agent's analysis. */
export function analyzerAgentHref({ environmentId, agent }: AnalyzerAgent): string {
  return `#/agent-debugger?${new URLSearchParams({ view: "analyzer", environment: environmentId, agent })}`;
}

/** The agent an analyzer route opens (`?environment=&agent=`), if any. */
export function analyzerAgentOf(params: URLSearchParams): AnalyzerAgent | null {
  const environmentId = params.get("environment")?.trim() ?? "";
  const agent = params.get("agent")?.trim() ?? "";
  return environmentId && agent ? { environmentId, agent } : null;
}

/** Marks a conversation link with the agent's analysis it was opened from, so the debugger can return to it. */
export function withAnalysisOrigin(params: URLSearchParams, { environmentId, agent }: AnalyzerAgent): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set("fromEnvironment", environmentId);
  next.set("fromAgent", agent);
  return next;
}

/** The agent's analysis a conversation link was opened from, if any. */
export function analysisOriginOf(params: URLSearchParams): AnalyzerAgent | null {
  const environmentId = params.get("fromEnvironment")?.trim() ?? "";
  const agent = params.get("fromAgent")?.trim() ?? "";
  return environmentId && agent ? { environmentId, agent } : null;
}

export interface DebuggerCrumb {
  label: string;
  /** Set only on an item that links somewhere; the last item is the current page. */
  href?: string;
}

/**
 * The breadcrumb items after "Agent Debugger": the agent, then the open conversation. The agent links to its
 * analysis while a conversation is open. A conversation opened from an agent's analysis returns to that analysis.
 */
export function debuggerCrumbs(
  agent: { name: string; environmentId?: string } | null,
  origin: AnalyzerAgent | null,
  conversationId: string,
): DebuggerCrumb[] {
  const fromOrigin = origin && (!agent || agent.name === origin.agent) ? origin : null;
  const name = fromOrigin?.agent ?? agent?.name ?? "";
  const environmentId = fromOrigin?.environmentId ?? agent?.environmentId ?? "";
  const crumbs: DebuggerCrumb[] = [];
  if (name) {
    const href = conversationId && environmentId ? analyzerAgentHref({ environmentId, agent: name }) : undefined;
    crumbs.push({ label: name, href });
  }
  // A transcript name adds "_" and a second ID after the conversation ID; the breadcrumb shows the conversation ID.
  if (conversationId) crumbs.push({ label: conversationId.split("_")[0] });
  return crumbs;
}

/** Resolve Agent Debugger deep-link query parameters against the discovered agents. */
export function resolveDebuggerDeepLink(
  params: URLSearchParams,
  agents: AgentDetailsOption[],
  isEnvironmentLoading: (url: string, environmentId: string) => boolean,
): DebuggerDeepLinkResolution {
  const conversationId = params.get("conversationId")?.trim() ?? "";
  const environmentUrl = normalizeEnvironmentUrl(params.get("environmentUrl") ?? "");
  const environmentId = normalizeRecordId(params.get("environmentId") ?? "");
  const agentId = normalizeRecordId(params.get("agentId") ?? "");
  const idle = { requestKey: "", conversationId, agent: null, error: null, incomplete: false };
  if (!conversationId && !environmentUrl && !environmentId && !agentId) return idle;

  const requestKey = [conversationId, environmentUrl, environmentId, agentId].join("|");
  // The conversation is optional: an agent plus its environment preselects the agent.
  const missing = [
    !environmentUrl && !environmentId && "environmentUrl or environmentId",
    !agentId && "agentId",
  ].filter(Boolean);

  if (missing.length > 0) {
    return {
      ...idle,
      requestKey,
      error: `This Agent Debugger link is incomplete. Select an agent and conversation to continue. Missing: ${missing.join(", ")}.`,
      incomplete: true,
    };
  }
  if (isEnvironmentLoading(environmentUrl, environmentId)) return { ...idle, requestKey };

  const agent = agents.find(candidate =>
    normalizeRecordId(candidate.botId ?? "") === agentId &&
    (environmentUrl
      ? normalizeEnvironmentUrl(candidate.environmentUrl ?? "") === environmentUrl
      : normalizeRecordId(candidate.environmentId ?? "") === environmentId),
  ) ?? null;
  return {
    ...idle,
    requestKey,
    agent,
    error: agent ? null : "The Agent Debugger link does not match an agent in the specified environment.",
  };
}
