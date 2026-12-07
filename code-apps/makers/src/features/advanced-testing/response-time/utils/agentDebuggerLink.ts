/**
 * Link from a run to the Agent Debugger in the Admin app (Copilot Agent Kit for Admins) of the environment this app
 * runs in — never another environment's.
 *
 * The Admin app reads `deeplink` from its play URL and routes to it; the Agent Debugger reads `conversationId`,
 * `environmentUrl` and `agentId` from that route, selects the agent and conversation and starts the analysis.
 * `mda_org_url` / `mda_app_id` keep the Admin app's model-driven navigation working (passed on when this app was
 * opened from the Kit's model-driven app).
 */

/** The current environment's Admin app (`services/dataverse/agentDebuggerApp.ts`). */
export interface AgentDebuggerApp {
  /** `https://apps.powerapps.com/play/e/<environment>/app/<app>` */
  playUrl: string;
  tenantId?: string;
  mdaOrgUrl?: string;
  mdaAppId?: string;
}

export interface AgentDebuggerTarget {
  conversationId: string;
  environmentUrl: string;
  botId: string;
}

/** Agent Debugger URL for one conversation, or null when the Admin app, conversation, environment or agent is missing. */
export function buildAgentDebuggerUrl(target: Partial<AgentDebuggerTarget>, app: AgentDebuggerApp | null | undefined): string | null {
  const conversationId = target.conversationId?.trim();
  const environmentUrl = target.environmentUrl?.trim().replace(/\/+$/, "");
  const botId = target.botId?.trim();
  if (!app || !conversationId || !environmentUrl || !botId) return null;

  const route = new URLSearchParams({ conversationId, environmentUrl, agentId: botId });
  const url = new URL(app.playUrl);
  if (app.tenantId) url.searchParams.set("tenantId", app.tenantId);
  url.searchParams.set("deeplink", `/agent-debugger?${route.toString()}`);
  if (app.mdaOrgUrl && app.mdaAppId) {
    url.searchParams.set("mda_org_url", app.mdaOrgUrl);
    url.searchParams.set("mda_app_id", app.mdaAppId);
  }
  url.searchParams.set("hideNavBar", "true");
  return url.toString();
}

/**
 * The Admin app's play URL from its `canvasapps.appopenuri` (`…/play/e/<env>/app/<app>?tenantId=…`): play URL and
 * tenant. Null when it isn't an apps.powerapps.com play URL.
 */
export function parseAdminAppUri(appOpenUri: string | null | undefined): Pick<AgentDebuggerApp, "playUrl" | "tenantId"> | null {
  if (!appOpenUri) return null;
  try {
    const url = new URL(appOpenUri);
    if (url.protocol !== "https:" || !/^\/play\/e\/[^/]+\/app\/[^/]+$/i.test(url.pathname)) return null;
    return { playUrl: `${url.origin}${url.pathname}`, tenantId: url.searchParams.get("tenantId") ?? undefined };
  } catch {
    return null;
  }
}
