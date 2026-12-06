/**
 * Environments the maker can pick in Model Assessment: every Dataverse
 * environment the maker can access. The Kit environment (where the app runs and
 * the assessment data lives) uses the connector's `'current'` organization
 * sentinel; other environments use their Dataverse URL.
 */

import { MicrosoftDataverseService } from '../../../generated/services/MicrosoftDataverseService';

export const CURRENT_ORG = 'current';

export interface AgentEnvironment {
  /** Power Platform environment ID. */
  id: string;
  name: string;
  /** Dataverse URL, as GetOrganizations returns it. */
  url?: string;
  /** Organization for Dataverse connector calls: `'current'` for the Kit environment. */
  organization: string;
  /** The Kit environment the app runs in. */
  current: boolean;
}

/** An agent's environment; omitted for agents in the Kit environment. */
export interface AgentEnvironmentRef {
  /** Dataverse organization: `'current'` for the Kit environment. */
  organization?: string;
  environmentId?: string;
}

interface EnvironmentsResponse {
  value?: Array<{
    name?: string;
    properties?: {
      displayName?: string;
      linkedEnvironmentMetadata?: { instanceUrl?: string };
    };
  }>;
}

export const sameId = (a: string | undefined, b: string | undefined): boolean =>
  Boolean(a?.trim() && b?.trim() && a.trim().toLowerCase() === b.trim().toLowerCase());

export function canonicalUrl(value: string | undefined | null): string {
  return value?.trim().toLowerCase().replace(/\/+$/, '') ?? '';
}

let currentEnvironmentId: Promise<string> | undefined;

/** ID of the Kit environment, or an empty string when the host does not provide it. */
export function getCurrentEnvironmentId(): Promise<string> {
  // Loaded on demand so services that never need the host context do not load the host SDK.
  currentEnvironmentId ??= import('@microsoft/power-apps/app')
    .then(({ getContext }) => getContext())
    .then((context) => context.app?.environmentId?.trim() ?? '')
    .catch(() => '');
  return currentEnvironmentId;
}

/**
 * Organization for an agent's Dataverse calls. Agents without an environment
 * (tracked before cross-environment support) and agents in the Kit environment
 * use `'current'`.
 */
export function agentOrganization(
  agent: { environmentId?: string; environmentUrl?: string },
  currentId: string,
): string {
  const url = agent.environmentUrl?.trim();
  if (!url || !agent.environmentId || sameId(agent.environmentId, currentId)) return CURRENT_ORG;
  return url;
}

/**
 * Whether a Kit Agent Configuration points at an environment: by environment ID,
 * else by Dataverse URL. A configuration with neither targets the Kit environment.
 */
export function kitConfigurationTargets(
  configuration: { environmentId?: string; dataverseUrl?: string },
  environment: { id?: string; url?: string; current: boolean },
): boolean {
  if (configuration.environmentId?.trim()) return sameId(configuration.environmentId, environment.id);
  const url = canonicalUrl(configuration.dataverseUrl);
  if (url) return url === canonicalUrl(environment.url);
  return environment.current;
}

/** Unmatched organizations are resolved in parallel, so the reads are limited. */
const ENVIRONMENT_ID_CONCURRENCY = 4;

/**
 * Power Platform environment ID of a Dataverse organization, read from the
 * organization itself; undefined when it cannot be read.
 */
async function readEnvironmentId(organizationUrl: string): Promise<string | undefined> {
  const result = await MicrosoftDataverseService.ListRecordsWithOrganization(
    organizationUrl,
    "RetrieveCurrentOrganization(AccessType=Microsoft.Dynamics.CRM.EndpointAccessType'Default')",
  );
  const data = result.data as { Detail?: { EnvironmentId?: unknown }; detail?: { EnvironmentId?: unknown } } | undefined;
  const id = result.success ? (data?.Detail ?? data?.detail)?.EnvironmentId : undefined;
  return typeof id === 'string' && id.trim() ? id.trim() : undefined;
}

/**
 * Every environment with Dataverse the maker can access, Kit environment first.
 * Organizations are matched to the environment list by Dataverse URL; the list is
 * capped, so the environment ID of an organization it misses is read from the
 * organization. When the organizations cannot be read, only the Kit environment
 * is returned.
 */
export async function listAgentEnvironments(): Promise<AgentEnvironment[]> {
  const [currentId, organizations, environments] = await Promise.all([
    getCurrentEnvironmentId(),
    MicrosoftDataverseService.GetOrganizations().catch(() => undefined),
    import('../../../generated/services/PowerAppsforMakersService')
      .then(({ PowerAppsforMakersService }) => PowerAppsforMakersService.Get_Environments('2022-11-01', 250))
      .catch(() => undefined),
  ]);
  const byUrl = new Map<string, { id: string; name?: string }>();
  for (const environment of (environments?.data as EnvironmentsResponse | undefined)?.value ?? []) {
    const url = canonicalUrl(environment.properties?.linkedEnvironmentMetadata?.instanceUrl);
    if (url && environment.name) byUrl.set(url, { id: environment.name, name: environment.properties?.displayName });
  }

  const withUrl = (organizations?.data?.value ?? []).flatMap((organization) =>
    organization.Url ? [{ url: organization.Url, friendlyName: organization.FriendlyName }] : []);
  const unmatched = withUrl.filter((organization) => !byUrl.has(canonicalUrl(organization.url)));
  const resolved = await settleWithLimit(unmatched, ENVIRONMENT_ID_CONCURRENCY,
    (organization) => readEnvironmentId(organization.url));
  unmatched.forEach((organization, index) => {
    const outcome = resolved[index];
    if (outcome.status === 'fulfilled' && outcome.value) {
      byUrl.set(canonicalUrl(organization.url), { id: outcome.value });
    }
  });

  const seen = new Set<string>();
  const list: AgentEnvironment[] = [];
  for (const organization of withUrl) {
    const match = byUrl.get(canonicalUrl(organization.url));
    if (!match || seen.has(match.id.toLowerCase())) continue;
    seen.add(match.id.toLowerCase());
    const current = sameId(match.id, currentId);
    list.push({
      id: match.id,
      name: organization.friendlyName?.trim() || match.name?.trim() || organization.url,
      url: organization.url,
      organization: current ? CURRENT_ORG : organization.url,
      current,
    });
  }
  if (!list.some((environment) => environment.current)) {
    list.push({ id: currentId, name: 'Current environment', organization: CURRENT_ORG, current: true });
  }
  return list.sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name));
}

/** Runs `task` for each item, at most `limit` at a time, keeping each outcome. */
export async function settleWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: 'fulfilled', value: await task(items[index]) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
