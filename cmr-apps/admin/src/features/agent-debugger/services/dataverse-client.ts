import { getClient, type IOperationResult } from "@microsoft/cmr-apps/data";
import dataSources from "../../../../generated/dataSources";

let cachedClient: ReturnType<typeof getClient> | undefined;

export function getDataverseClient(): ReturnType<typeof getClient> {
  cachedClient ??= getClient(dataSources);
  return cachedClient;
}

export function escapeODataStringLiteral(value: string): string {
  return value.replace(/'/g, "''");
}
export interface DataverseOrganization {
  Url?: string;
  FriendlyName?: string;
}

/** The CMR generator skips this connector operation, so call it by name. */
export function getOrganizations(): Promise<IOperationResult<{ value?: DataverseOrganization[] }>> {
  return getDataverseClient().executeAsync<void, { value?: DataverseOrganization[] }>({
    connectorOperation: { tableName: "commondataserviceforapps", operationName: "GetOrganizations" },
  });
}