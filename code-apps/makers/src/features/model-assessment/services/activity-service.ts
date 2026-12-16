/**
 * Reads a run's activity counts from Application Insights through the Kit
 * custom API cat_ExecuteAppInsightsQueryWithConfig. The API reads the agent
 * configuration's Application Insights credentials on the server, so no secret
 * reaches the browser and no flow is needed.
 */

import { MicrosoftDataverseService } from '../../../generated/services/MicrosoftDataverseService';
import { listDataverseRows } from '../../../shared/services/dataversePaging';
import {
  activitiesKql,
  activityWindow,
  ACTIVITY_ROW_LIMIT,
  countActivities,
  isValidSchemaName,
  parseActivityResponse,
  type RunActivitiesVM,
} from '../contracts/activities';
import { ENTITY_SET, type EvaluationRunVM } from '../contracts/model-assessment';
import { CURRENT_ORG, kitConfigurationTargets } from './agent-environments';

export const APP_INSIGHTS_QUERY_ACTION = 'cat_ExecuteAppInsightsQueryWithConfig';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ActivityAgent {
  /** Copilot Studio bot id (cat_copilotagentid). */
  botId?: string;
  schema?: string;
  environmentId?: string;
  environmentUrl?: string;
  /** The agent is in the Kit environment. */
  current: boolean;
  /** The agent's Kit configuration, preferred when it has Application Insights details. */
  kitConfigurationId?: string;
}

export interface AppInsightsConfiguration {
  id: string;
  name: string;
}

type Row = Record<string, unknown>;
const str = (row: Row, key: string) => {
  const v = row[key];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};

/**
 * The agent's active Kit configuration with an Application Insights application
 * id: matched by bot id or schema name in the agent's environment, the agent's
 * Kit configuration first, else the newest.
 */
export async function findAppInsightsConfiguration(agent: ActivityAgent): Promise<AppInsightsConfiguration | undefined> {
  const botId = agent.botId?.trim().toLowerCase();
  const match = [
    botId && GUID.test(botId) ? `cat_copilotid eq '${botId}'` : undefined,
    isValidSchemaName(agent.schema) ? `cat_agentidentifier eq '${agent.schema}'` : undefined,
  ].filter(Boolean);
  if (match.length === 0) return undefined;
  const rows = await listDataverseRows(CURRENT_ORG, ENTITY_SET.kitConfiguration, {
    select: 'cat_copilotconfigurationid,cat_name,cat_environmentid,cat_dataverseurl,cat_azureappinsightsapplicationid,createdon',
    filter: `statecode eq 0 and cat_azureappinsightsapplicationid ne null and (${match.join(' or ')})`,
    orderby: 'createdon desc',
  });
  const environment = { id: agent.environmentId, url: agent.environmentUrl, current: agent.current };
  const candidates = rows.filter((row) => str(row, 'cat_copilotconfigurationid')
    && str(row, 'cat_azureappinsightsapplicationid')
    && kitConfigurationTargets({
      environmentId: str(row, 'cat_environmentid'),
      dataverseUrl: str(row, 'cat_dataverseurl'),
    }, environment));
  const preferred = agent.kitConfigurationId?.toLowerCase();
  const row = candidates.find((r) => str(r, 'cat_copilotconfigurationid')!.toLowerCase() === preferred) ?? candidates[0];
  return row
    ? { id: str(row, 'cat_copilotconfigurationid')!, name: str(row, 'cat_name') ?? '' }
    : undefined;
}

function errorText(error: unknown): string {
  let text = '';
  if (typeof error === 'string') text = error;
  else if (error instanceof Error) text = error.message;
  else {
    const message = (error as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string') text = message;
  }
  // Plug-in failures carry a stack trace; its first line says what went wrong.
  const first = text.split(/\r?\n/)[0].trim();
  return first.length > 300 ? `${first.slice(0, 297)}...` : first;
}

/** Activity counts of one Copilot Studio evaluation run. */
export async function getRunActivities(
  configurationId: string,
  schema: string,
  run: Pick<EvaluationRunVM, 'id' | 'createdOn' | 'startedOn' | 'completedOn'>,
): Promise<RunActivitiesVM> {
  const window = activityWindow(run);
  if (!window) throw new Error("The run's start or end time is missing.");
  if (!GUID.test(configurationId)) throw new Error('The agent configuration is not valid.');
  let response: Awaited<ReturnType<typeof MicrosoftDataverseService.PerformUnboundActionWithOrganization>>;
  try {
    response = await MicrosoftDataverseService.PerformUnboundActionWithOrganization(CURRENT_ORG, APP_INSIGHTS_QUERY_ACTION, {
      cat_CopilotConfigurationId: configurationId,
      cat_AppInsightsQuery: activitiesKql(schema, window),
    });
  } catch (error) {
    throw new Error(`Application Insights couldn't be queried. ${errorText(error)}`.trim());
  }
  if (!response.success) {
    throw new Error(`Application Insights couldn't be queried. ${errorText(response.error)}`.trim());
  }
  const rows = parseActivityResponse(response.data?.['cat_AppInsightsResponse']);
  return {
    runId: run.id,
    counts: countActivities(rows),
    ...(rows.length >= ACTIVITY_ROW_LIMIT ? { truncated: true } : {}),
  };
}
