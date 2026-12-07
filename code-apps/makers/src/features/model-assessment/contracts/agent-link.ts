/**
 * Deep link to one agent's side panel in Model Assessment:
 * `/advanced-testing/model-assessment?environmentId=<Power Platform environment ID>&agentId=<Copilot Studio agent ID>`.
 * Without `environmentId`, the agent is looked up in the Kit environment.
 */

const AGENT_ID = 'agentId';
const ENVIRONMENT_ID = 'environmentId';

export interface AgentLink {
  /** Copilot Studio agent (bot) ID. */
  agentId: string;
  /** Power Platform environment ID of the agent's environment. */
  environmentId?: string;
}

/** The agent link in the page's query string, if it has one. */
export function readAgentLink(params: URLSearchParams): AgentLink | undefined {
  const agentId = params.get(AGENT_ID)?.trim();
  if (!agentId) return undefined;
  const environmentId = params.get(ENVIRONMENT_ID)?.trim();
  return environmentId ? { agentId, environmentId } : { agentId };
}

/** The query string without the agent link, so the page does not open the agent again. */
export function withoutAgentLink(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(AGENT_ID);
  next.delete(ENVIRONMENT_ID);
  return next;
}
