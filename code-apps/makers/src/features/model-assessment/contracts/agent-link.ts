/**
 * Deep link to one agent's side panel in Model Assessment:
 * `/advanced-testing/model-assessment?environmentUrl=<Dataverse URL>&agentId=<Copilot Studio agent ID>`.
 * Without `environmentUrl`, the agent is looked up in the Kit environment.
 */

const AGENT_ID = 'agentId';
const ENVIRONMENT_URL = 'environmentUrl';

export interface AgentLink {
  /** Copilot Studio agent (bot) ID. */
  agentId: string;
  /** Dataverse URL of the agent's environment, such as `https://contoso.crm.dynamics.com`. */
  environmentUrl?: string;
}

/** The agent link in the page's query string, if it has one. */
export function readAgentLink(params: URLSearchParams): AgentLink | undefined {
  const agentId = params.get(AGENT_ID)?.trim();
  if (!agentId) return undefined;
  const environmentUrl = params.get(ENVIRONMENT_URL)?.trim();
  return environmentUrl ? { agentId, environmentUrl } : { agentId };
}

/** The query string without the agent link, so the page does not open the agent again. */
export function withoutAgentLink(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(AGENT_ID);
  next.delete(ENVIRONMENT_URL);
  return next;
}

function urlHost(value: string | undefined): string {
  const url = value?.trim();
  if (!url) return '';
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).host.toLowerCase();
  } catch {
    return '';
  }
}

/** Whether two Dataverse URLs are the same environment; ignores the scheme, path, and letter case. */
export function sameEnvironmentUrl(a: string | undefined, b: string | undefined): boolean {
  const host = urlHost(a);
  return host !== '' && host === urlHost(b);
}
