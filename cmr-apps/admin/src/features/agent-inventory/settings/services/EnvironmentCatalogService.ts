import { PowerPlatformforAdminsService } from '../../../../data/services/PowerPlatformforAdminsService';
import type { Environment } from '../../../../data/models/PowerPlatformforAdminsModel';
import type { EnvironmentCatalogItem } from '../contracts/types';

const API_VERSION = '2018-10-01';

/** The same fields the "Agent Inventory | Environment Data Load" flow returned. */
interface FlowEnvironment {
  Id?: string;
  Name?: string;
  Type?: string;
  State?: string;
  Geo?: string;
  Url?: string;
}

/** Mirrors the flow's Select step. Teams environments have the SKU "NotSpecified". */
export function toFlowEnvironment(env: Environment): FlowEnvironment {
  const properties = env.properties;
  const sku = properties?.environmentSku;
  return {
    Id: env.name,
    Name: properties?.displayName,
    Type: sku === 'NotSpecified' ? 'Teams' : sku,
    State: properties?.linkedEnvironmentMetadata?.instanceState,
    Geo: properties?.azureRegionHint,
    Url: properties?.linkedEnvironmentMetadata?.instanceUrl,
  };
}

function toCatalogItem(env: FlowEnvironment): EnvironmentCatalogItem | null {
  const id = env.Id?.trim();
  if (!id) return null;
  return {
    id,
    name: env.Name?.trim() || id,
    type: env.Type?.trim() || 'Unknown',
    region: env.Geo?.trim() || 'Unknown',
    url: env.Url?.trim() || '',
  };
}

export class EnvironmentCatalogService {
  /**
   * List tenant environments with the Power Platform for Admins connector, the
   * same call the "Agent Inventory | Environment Data Load" cloud flow made.
   * Like the flow, it skips environments whose Dataverse instance isn't Ready.
   */
  static async list(): Promise<EnvironmentCatalogItem[]> {
    const result = await PowerPlatformforAdminsService.Get_AdminEnvironment(API_VERSION);
    if (!result.success) {
      throw new Error(result.error?.message ?? 'Unable to load tenant environments.');
    }

    return (result.data?.value ?? [])
      .map(toFlowEnvironment)
      .filter((env) => env.State === 'Ready')
      .map(toCatalogItem)
      .filter((item): item is EnvironmentCatalogItem => item !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}