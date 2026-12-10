import { getContext } from '@microsoft/power-apps/app';
import { buildCopilotStudioAgentUrl } from '../../agent-change-tracker/services/agent-links';
import type { AgentEnvironmentRef } from './agent-environments';

const COPILOT_STUDIO_COMMERCIAL_HOST = 'https://copilotstudio.microsoft.com';
const COPILOT_STUDIO_PREVIEW_HOST = 'https://copilotstudio.preview.microsoft.com';

/** Copilot Studio URL of the agent; `environment` is omitted for agents in the Kit environment. */
export async function getAssessmentAgentUrl(
  agentId: string,
  environment: AgentEnvironmentRef = {},
): Promise<string> {
  const organization = environment.organization ?? 'current';
  const environmentId = organization === 'current'
    ? (await getContext()).app.environmentId
    : environment.environmentId;
  const url = await buildCopilotStudioAgentUrl({
    agentId,
    environmentId,
    environmentUrl: organization,
  });
  if (!url) throw new Error('The agent or environment identifier is unavailable.');
  // Commercial agents open in the Copilot Studio preview portal; sovereign-cloud hosts are kept.
  const previewUrl = url.startsWith(`${COPILOT_STUDIO_COMMERCIAL_HOST}/`)
    ? COPILOT_STUDIO_PREVIEW_HOST + url.slice(COPILOT_STUDIO_COMMERCIAL_HOST.length)
    : url;
  return previewUrl.replace(/\/overview$/, '');
}
