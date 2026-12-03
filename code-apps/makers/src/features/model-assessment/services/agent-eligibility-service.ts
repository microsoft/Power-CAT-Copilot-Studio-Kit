/**
 * Decides which agents Model Assessment shows: agents in any environment the
 * maker can access with an active Copilot Studio evaluation test set named with
 * MODELCHECK or a pipeline-enabled Kit Agent Configuration for that environment.
 * Eligible agents are tracked automatically, and each agent's engine is kept
 * consistent with what is set up, so makers never add or remove agents by hand.
 */

import { listDataverseRows } from '../../../shared/services/dataversePaging';
import {
  ENTITY_SET,
  type AgentEnginesVM,
  type KitSettingsVM,
  type TrackedAgentVM,
} from '../contracts/model-assessment';
import {
  addTrackedAgent,
  agentIconUrl,
  environmentItem,
  listAgentsInEnvironment,
  type DiscoveredAgent,
} from './agent-discovery-service';
import {
  CURRENT_ORG,
  kitConfigurationTargets,
  listAgentEnvironments,
  sameId,
  settleWithLimit,
  type AgentEnvironment,
} from './agent-environments';
import { saveKitSettings, updateTrackedAgent } from './model-assessment-service';

/** Environments read at the same time. */
const ENVIRONMENT_CONCURRENCY = 4;

export interface EligibleAgent extends Omit<DiscoveredAgent, 'harness'>, AgentEnginesVM {
  kitConfigurationIds: string[];
  environment: AgentEnvironment;
}

export interface KitConfigurationRow {
  id: string;
  schema: string;
  environmentId?: string;
  dataverseUrl?: string;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/** Pipeline-enabled Kit Agent Configurations; they live in the Kit environment. */
export async function listKitConfigurations(): Promise<KitConfigurationRow[]> {
  const rows = await listDataverseRows(CURRENT_ORG, ENTITY_SET.kitConfiguration, {
    select: 'cat_copilotconfigurationid,cat_agentidentifier,cat_environmentid,cat_dataverseurl',
    filter: 'cat_ispipelineenabled eq true and statecode eq 0',
    orderby: 'createdon desc',
  });
  return rows.flatMap((row) => {
    const id = text(row['cat_copilotconfigurationid']);
    const schema = text(row['cat_agentidentifier'])?.toLowerCase();
    return id && schema
      ? [{ id, schema, environmentId: text(row['cat_environmentid']), dataverseUrl: text(row['cat_dataverseurl']) }]
      : [];
  });
}

/** Eligible agents in one environment. */
export async function listEligibleAgents(
  environment: AgentEnvironment,
  kitConfigurations: readonly KitConfigurationRow[],
): Promise<EligibleAgent[]> {
  const [bots, evaluationSets] = await Promise.all([
    listAgentsInEnvironment(environment.organization),
    // Evaluation test sets are type-19 components without a parent; their cases have one.
    listDataverseRows(environment.organization, 'botcomponents', {
      select: '_parentbotid_value',
      filter: "componenttype eq 19 and statecode eq 0 and _parentbotcomponentid_value eq null"
        + " and contains(name,'MODELCHECK')",
    }),
  ]);
  const withEvaluations = new Set(evaluationSets.map((row) => String(row['_parentbotid_value'] ?? '').toLowerCase()));
  const configsBySchema = new Map<string, string[]>();
  for (const configuration of kitConfigurations) {
    if (!kitConfigurationTargets(configuration, environment)) continue;
    configsBySchema.set(configuration.schema, [...(configsBySchema.get(configuration.schema) ?? []), configuration.id]);
  }
  return bots.flatMap((bot) => {
    const harness = bot.harness ?? false;
    const kitConfigurationIds = harness ? [] : configsBySchema.get(bot.schema.toLowerCase()) ?? [];
    const copilot = withEvaluations.has(bot.botId.toLowerCase());
    const kit = kitConfigurationIds.length > 0;
    return copilot || kit ? [{ ...bot, harness, copilot, kit, kitConfigurationIds, environment }] : [];
  });
}

/** Engine settings to save so the agent uses an engine it has; undefined when nothing changes. */
export function engineFix(saved: KitSettingsVM | undefined, agent: EligibleAgent): KitSettingsVM | undefined {
  const enabled = saved?.enabled ?? false;
  const onlyConfiguration = agent.kitConfigurationIds.length === 1 ? agent.kitConfigurationIds[0] : undefined;
  if (enabled && !agent.kit) return { enabled: false };
  if (!enabled && agent.kit && !agent.copilot) {
    return { enabled: true, configurationId: saved?.configurationId ?? onlyConfiguration };
  }
  if (enabled && !saved?.configurationId && onlyConfiguration) {
    return { enabled: true, configurationId: onlyConfiguration };
  }
  return undefined;
}

export interface EligibleAgentState {
  engines: AgentEnginesVM;
  /** Agent icon (data URL). */
  iconUrl?: string;
}

export interface EligibilitySync {
  /** Per tracked-agent id (lowercase); only eligible agents are present. */
  agents: Record<string, EligibleAgentState>;
  /** Names of environments whose agents could not be read. */
  unavailableEnvironments: string[];
  /** Tracked agents were added or updated, so the tracked data must be re-read. */
  changed: boolean;
}

const agentKey = (environmentId: string | undefined, botId: string) =>
  `${(environmentId ?? '').toLowerCase()}|${botId.toLowerCase()}`;

/** The tracked agent's environment ID; agents tracked without one are in the Kit environment. */
function trackedEnvironmentId(agent: TrackedAgentVM, currentId: string): string {
  return agent.environmentId?.trim() || currentId;
}

/** Whether the tracked row is missing environment columns the agent's environment has. */
function needsEnvironment(agent: TrackedAgentVM, environment: AgentEnvironment): boolean {
  return (Boolean(environment.id) && !sameId(agent.environmentId, environment.id))
    || (Boolean(environment.url) && !agent.environmentUrl)
    || (Boolean(environment.name) && !agent.environmentName);
}

export async function syncEligibleAgents(tracked: readonly TrackedAgentVM[]): Promise<EligibilitySync> {
  const [environments, kitConfigurations] = await Promise.all([listAgentEnvironments(), listKitConfigurations()]);
  const currentId = environments.find((environment) => environment.current)?.id ?? '';
  const settled = await settleWithLimit(
    environments,
    ENVIRONMENT_CONCURRENCY,
    (environment) => listEligibleAgents(environment, kitConfigurations),
  );
  const eligible = settled.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
  const unavailableEnvironments = settled.flatMap((result, index) =>
    result.status === 'rejected' ? [environments[index].name] : []);

  const trackedByKey = new Map(tracked.flatMap((agent) => agent.copilotAgentId
    ? [[agentKey(trackedEnvironmentId(agent, currentId), agent.copilotAgentId), agent] as const]
    : []));
  const agents: Record<string, EligibleAgentState> = {};
  let changed = false;
  await Promise.allSettled(eligible.map(async (agent) => {
    const iconUrl = agentIconUrl(agent.iconBase64);
    const state: EligibleAgentState = {
      engines: { copilot: agent.copilot, kit: agent.kit, harness: agent.harness },
      ...(iconUrl ? { iconUrl } : {}),
    };
    const existing = trackedByKey.get(agentKey(agent.environment.id, agent.botId));
    if (!existing) {
      const result = await addTrackedAgent(agent, engineFix(undefined, agent), agent.environment);
      if (result.success) {
        changed = true;
        if (result.id) agents[result.id.toLowerCase()] = state;
      }
      return;
    }
    agents[existing.id.toLowerCase()] = state;
    const fix = engineFix(existing.kit, agent);
    if (fix) {
      await saveKitSettings(existing.id, fix);
      changed = true;
    }
    if (needsEnvironment(existing, agent.environment)) {
      await updateTrackedAgent(existing.id, environmentItem(agent.environment));
      changed = true;
    }
  }));
  return { agents, unavailableEnvironments, changed };
}
