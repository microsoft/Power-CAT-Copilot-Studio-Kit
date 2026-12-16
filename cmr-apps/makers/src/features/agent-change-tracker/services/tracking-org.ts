/**
 * Resolution of the tracking-store organization for the Agent Change Tracker.
 *
 * The two tracking tables (cat_agenttrackingconfiguration and the elastic
 * cat_agentchangehistoryelastic) live in the SAME environment this app is
 * deployed to. The Dataverse connector accepts the sentinel organization
 * `"current"` for the host environment, which is the convention already used
 * elsewhere in this app (see shared/services/copilotStudioUrl.ts). Using it
 * keeps the feature portable with no bootstrap step and no dependency on the
 * SDK surfacing an org URL.
 *
 * Cross-org *agent source* reads still target the agent's own environment
 * (config.environmentUrl); only the tracking store follows the app host.
 */

import { getContext } from '@microsoft/cmr-apps/app';
import { MicrosoftDataverseService } from '../../../data/services/MicrosoftDataverseService';

/** Sentinel the Dataverse connector resolves to the app's own environment. */
export const CURRENT_ORG = 'current';

let cachedEnvironmentId: string | undefined;
let cachedOrgWebUrl: Promise<string> | undefined;

const RETRIEVE_CURRENT_ORGANIZATION =
  "RetrieveCurrentOrganization(AccessType=Microsoft.Dynamics.CRM.EndpointAccessType'Default')";

/**
 * Host name of an environment URL, ignoring scheme, path, case and the `.api.`
 * Web API host, so `https://org.api.crm.dynamics.com/` matches `https://org.crm.dynamics.com`.
 */
export function orgHost(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split(/[/?#]/)[0]
    .replace('.api.crm', '.crm');
}

/** Whether two environment URLs point to the same Dataverse organization. */
export function isSameOrg(a: string, b: string): boolean {
  const hostA = orgHost(a);
  return Boolean(hostA) && hostA === orgHost(b);
}

/** Read the WebApplication endpoint from a RetrieveCurrentOrganization response. */
export function webApplicationUrl(data: unknown): string {
  const record = (data ?? {}) as Record<string, unknown>;
  const detail = (record.Detail ?? record.detail) as Record<string, unknown> | undefined;
  const endpoints = (detail?.Endpoints ?? detail?.endpoints) as Record<string, unknown> | undefined;
  const keys = endpoints?.Keys ?? endpoints?.keys;
  const values = endpoints?.Values ?? endpoints?.values;
  if (!Array.isArray(keys) || !Array.isArray(values)) return '';
  const index = keys.findIndex((key) => key === 'WebApplication');
  const url = index >= 0 ? values[index] : undefined;
  return typeof url === 'string' ? url.trim().replace(/\/+$/g, '') : '';
}

/**
 * Resolve the web URL of the environment the app is deployed to (the central
 * tracking environment). Resolves to an empty string when it can't be read.
 */
export function resolveTrackingOrgWebUrl(): Promise<string> {
  cachedOrgWebUrl ??= MicrosoftDataverseService.ListRecordsWithOrganization(
    CURRENT_ORG,
    RETRIEVE_CURRENT_ORGANIZATION,
  )
    .then((result) => (result.success ? webApplicationUrl(result.data) : ''))
    .catch(() => '')
    .then((url) => {
      if (!url) cachedOrgWebUrl = undefined;
      return url;
    });
  return cachedOrgWebUrl;
}

/**
 * Organization identifier for every tracking-store call. Always the host
 * environment, so it never has to be resolved asynchronously.
 */
export function getTrackingOrgUrl(): string {
  return CURRENT_ORG;
}

/**
 * Resolve and cache the id of the environment the app is deployed to. Used to
 * stamp `cat_environmentid` on rows the app writes. Never throws: outside a
 * Power Apps host the SDK context is unavailable and this resolves to an empty
 * string, which is written as null.
 */
export async function initTrackingEnvironmentId(): Promise<string> {
  if (cachedEnvironmentId !== undefined) return cachedEnvironmentId;
  try {
    const ctx = await getContext();
    cachedEnvironmentId = ctx.app.environmentId ?? '';
  } catch {
    cachedEnvironmentId = '';
  }
  return cachedEnvironmentId;
}

/**
 * Synchronous accessor for the host environment id cached by
 * {@link initTrackingEnvironmentId}. Empty string until that has resolved.
 */
export function getTrackingEnvironmentId(): string {
  return cachedEnvironmentId ?? '';
}
