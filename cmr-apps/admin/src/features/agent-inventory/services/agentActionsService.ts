import { getUser } from '@microsoft/cmr-apps/auth';
import { Cat_agentdetailsesService } from '../../../data/services/Cat_agentdetailsesService';
import { Cat_agentinventoryactionauditsService } from '../../../data/services/Cat_agentinventoryactionauditsService';
import { PowerPlatformforAdminsV2Service } from '../../../data/services/PowerPlatformforAdminsV2Service';
import { listRecords } from '../../../data/services/dataverseTable';
import type { Cat_agentdetailsescat_agentstatuscode } from '../../../data/models/Cat_agentdetailsesModel';
import type { Cat_agentinventoryactionauditscat_actioncode } from '../../../data/models/Cat_agentinventoryactionauditsModel';
import type { AgentInventoryRecord } from '../contracts/types';
import { escapeODataValue } from './syncStatusService';
import type { TenantUser } from './tenantUserService';

export type AgentActionType = 'Reassign' | 'Quarantine' | 'Unquarantine';

export interface AgentActionVariables {
  action: AgentActionType;
  agents: AgentInventoryRecord[];
  /** Target owner — required for Reassign, ignored for quarantine actions. */
  user?: TenantUser | null;
}

export interface AgentActionResult {
  name?: string;
  errorMessage?: string;
}

const API_VERSION = '2024-10-01';

const ACTION_CODE: Record<AgentActionType, Cat_agentinventoryactionauditscat_actioncode> = {
  Reassign: 0,
  Quarantine: 1,
  Unquarantine: 2,
};

const EXECUTION_STATUS = { running: 2, complete: 3, error: 4 } as const;

const AGENT_STATUS = { published: 0, quarantined: 1, draft: 2 } as const satisfies Record<string, Cat_agentdetailsescat_agentstatuscode>;

/** The cloud flow's fallback text when the connector gave no error detail. */
const DEFAULT_ERROR: Record<AgentActionType, string> = {
  Reassign: 'Unable to reassign the agent',
  Quarantine: 'Unable to quarantine the agent',
  Unquarantine: 'Unable to unquarantine the agent',
};

interface PerformedBy {
  name: string;
  email: string;
}

let performedByCache: PerformedBy | null = null;

/** Test hook: forget the cached signed-in user. */
export function resetPerformedByCache(): void {
  performedByCache = null;
}

/**
 * Who ran the action. CMR's user has no email, so it comes from the user's
 * systemuser row. Only a successful lookup is cached.
 */
async function resolvePerformedBy(): Promise<PerformedBy> {
  if (performedByCache) return performedByCache;
  let name = '';
  try {
    const user = await getUser();
    name = user.fullName ?? '';
    const result = await listRecords<{ domainname?: string; internalemailaddress?: string }>('systemusers', {
      select: ['domainname', 'internalemailaddress'],
      filter: `azureactivedirectoryobjectid eq ${user.objectId}`,
      top: 1,
    });
    if (!result.success) return { name, email: '' };
    const row = result.data?.[0];
    performedByCache = { name, email: row?.domainname ?? row?.internalemailaddress ?? '' };
    return performedByCache;
  } catch {
    return { name, email: '' };
  }
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

/** Same order as the flow: body ErrorMessage, then message, then error.message, then the default. */
export function connectorErrorMessage(error: unknown, action: AgentActionType): string {
  const candidates: unknown[] = [error];
  if (error && typeof error === 'object') {
    const body = (error as { body?: unknown }).body;
    if (body) candidates.unshift(body);
  }
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    const source = candidate as { ErrorMessage?: unknown; message?: unknown; error?: { message?: unknown } };
    const message = nonEmptyString(source.ErrorMessage)
      ?? nonEmptyString(source.message)
      ?? nonEmptyString(source.error?.message);
    if (message) return message;
  }
  return DEFAULT_ERROR[action];
}

/** Calls the connector. Returns an error message, or undefined on success. */
async function applyAction(
  action: AgentActionType,
  environmentId: string,
  agentId: string,
  user: TenantUser | null | undefined,
): Promise<string | undefined> {
  if (action === 'Reassign') {
    const result = await PowerPlatformforAdminsV2Service.ReassignCopilotAgent(environmentId, agentId, API_VERSION, {
      NewOwnerAadUserId: user?.id ?? '',
    });
    return result.success ? undefined : connectorErrorMessage(result.error, action);
  }

  const quarantine = action === 'Quarantine';
  const result = quarantine
    ? await PowerPlatformforAdminsV2Service.SetBotAsQuarantined(environmentId, agentId, API_VERSION)
    : await PowerPlatformforAdminsV2Service.SetBotAsUnquarantined(environmentId, agentId, API_VERSION);
  if (!result.success) return connectorErrorMessage(result.error, action);
  if (result.data?.isBotQuarantined !== quarantine) {
    return quarantine
      ? 'The process completed successfully, but the agent was not quarantined.'
      : 'The process completed successfully, but the agent was not unquarantined.';
  }
  return undefined;
}

async function runForAgent(
  action: AgentActionType,
  name: string,
  agent: AgentInventoryRecord,
  user: TenantUser | null | undefined,
  performedBy: PerformedBy,
): Promise<string | undefined> {
  const agentId = agent.agentId;
  const environmentId = agent.environmentId ?? '';
  const auditId = crypto.randomUUID();

  const created = await Cat_agentinventoryactionauditsService.create({
    cat_agentinventoryactionauditid: auditId,
    cat_name: name,
    cat_actioncode: ACTION_CODE[action],
    cat_actionperformedbyemail: performedBy.email,
    cat_actionperformedbyname: performedBy.name,
    cat_agentid: agentId,
    cat_environmentid: environmentId,
    cat_executionstatuscode: EXECUTION_STATUS.running,
    cat_parameters: action === 'Reassign' && user
      ? JSON.stringify({ Adid: user.id, Email: user.userPrincipalName, Name: user.displayName })
      : '',
  });
  if (!created.success) {
    throw new Error(created.error?.message ?? 'Unable to record the agent action.');
  }

  let errorMessage: string | undefined;
  try {
    const details = await Cat_agentdetailsesService.getAll({
      select: ['cat_agentdetailsid', 'cat_publisheddate'],
      filter: `cat_agentid eq '${escapeODataValue(agentId)}' and cat_environmentid eq '${escapeODataValue(environmentId)}'`,
      top: 1,
    });
    const row = details.success ? details.data?.[0] : undefined;
    if (!details.success) {
      errorMessage = details.error?.message ?? 'Unable to load the agent from the inventory.';
    } else if (!row) {
      errorMessage = 'The agent was not found in the inventory.';
    } else {
      const actionError = await applyAction(action, environmentId, agentId, user);
      if (actionError) {
        errorMessage = actionError;
      } else {
        const fields = action === 'Reassign'
          ? { cat_agentowner: user?.displayName ?? '', cat_agentowneremail: user?.userPrincipalName ?? '' }
          : {
              cat_agentstatuscode: action === 'Quarantine'
                ? AGENT_STATUS.quarantined
                : row.cat_publisheddate ? AGENT_STATUS.published : AGENT_STATUS.draft,
            };
        const updated = await Cat_agentdetailsesService.update(row.cat_agentdetailsid, fields);
        if (!updated.success) {
          errorMessage = `The action was applied, but the inventory record could not be updated: ${updated.error?.message ?? 'Unknown error'}`;
        }
      }
    }
  } catch (error) {
    errorMessage = error instanceof Error && error.message ? error.message : DEFAULT_ERROR[action];
  }

  const finished = await Cat_agentinventoryactionauditsService.update(auditId, {
    cat_errormessage: errorMessage ?? '',
    cat_executionstatuscode: errorMessage ? EXECUTION_STATUS.error : EXECUTION_STATUS.complete,
  });
  if (!finished.success) {
    return `The action finished, but its status could not be saved: ${finished.error?.message ?? 'Unknown error'}`;
  }
  return undefined;
}

/**
 * Performs a governance action (reassign / quarantine / unquarantine) on one or
 * more agents. CMR apps can't run the "Agent Inventory | Agent Actions" cloud
 * flow, so this does the flow's work here: it writes an audit row per agent,
 * calls the Power Platform for Admins V2 connector and updates the inventory.
 * It waits for every agent, so the completion tracker settles on its first poll.
 */
export async function runAgentAction({
  action,
  agents,
  user,
}: AgentActionVariables): Promise<AgentActionResult> {
  if (action === 'Reassign' && !user) {
    throw new Error('Select a new owner before reassigning the agent.');
  }
  const name = `${agents.length > 1 ? 'AgentInventoryActionBulk' : 'AgentInventoryAction'} - ${crypto.randomUUID()}`;
  const performedBy = await resolvePerformedBy();

  const auditFailures: string[] = [];
  for (const agent of agents) {
    const auditFailure = await runForAgent(action, name, agent, user, performedBy);
    if (auditFailure) auditFailures.push(auditFailure);
  }

  if (auditFailures.length > 0) {
    console.warn('[AgentInventory] Some agent action statuses could not be saved.', auditFailures.length);
    // A row left at Running never settles the completion tracker, so fail the mutation instead.
    throw new Error(auditFailures[0]);
  }
  return { name };
}