import { PowerPlatformforAdminsV2Service } from '../../../data/services/PowerPlatformforAdminsV2Service';

const API_VERSION = '2024-10-01';

/**
 * Normalised quarantine state for an agent, derived from the raw status the
 * "Agent Inventory | Agent Data for Actions" flow used to return:
 * - `quarantined` — "quarantine" (agent is currently quarantined)
 * - `active`      — "unquarantine" (agent is not quarantined)
 * - `unavailable` — "notapplicable": the connector call failed, so no
 *   governance action can be offered.
 */
export type AgentQuarantineState = 'quarantined' | 'active' | 'unavailable';

export interface AgentQuarantineStatus {
  state: AgentQuarantineState;
  /** Raw status value ("quarantine" / "unquarantine" / "notapplicable"), retained for diagnostics. */
  raw: string;
}

export interface AgentQuarantineStatusInput {
  agentId: string;
  environmentId: string;
}

/**
 * Loads the live quarantine status for a single agent with the Power Platform
 * for Admins V2 connector, the same call the "Agent Inventory | Agent Data for
 * Actions" cloud flow made. Like the flow, any connector failure resolves to
 * "notapplicable" (`unavailable`), so the caller hides the governance action
 * rather than surfacing an error.
 */
export async function getAgentQuarantineStatus({
  agentId,
  environmentId,
}: AgentQuarantineStatusInput): Promise<AgentQuarantineStatus> {
  try {
    const result = await PowerPlatformforAdminsV2Service.GetBotQuarantineStatus(environmentId, agentId, API_VERSION);
    if (!result.success) {
      return { state: 'unavailable', raw: 'notapplicable' };
    }
    return result.data?.isBotQuarantined
      ? { state: 'quarantined', raw: 'quarantine' }
      : { state: 'active', raw: 'unquarantine' };
  } catch {
    return { state: 'unavailable', raw: 'notapplicable' };
  }
}