/**
 * The part of the code app's featureSetupService that the ported features use.
 * The CMR host context has no environment ID, so it comes from Dataverse.
 */
import { MicrosoftDataverseService } from '../../data/services/MicrosoftDataverseService';

const RETRIEVE_CURRENT_ORGANIZATION =
  "RetrieveCurrentOrganization(AccessType=Microsoft.Dynamics.CRM.EndpointAccessType'Default')";

let environmentIdPromise: Promise<string | null> | undefined;

async function loadEnvironmentId(): Promise<string | null> {
  const result = await MicrosoftDataverseService.ListRecordsWithOrganization('current', RETRIEVE_CURRENT_ORGANIZATION);
  if (!result.success) return null;
  const id = (result.data as { Detail?: { EnvironmentId?: unknown } } | undefined)?.Detail?.EnvironmentId;
  return typeof id === 'string' && id ? id : null;
}

/** Current Power Platform environment ID from Dataverse, or null. */
export async function getEnvironmentId(): Promise<string | null> {
  environmentIdPromise ??= loadEnvironmentId().catch(() => null);
  const id = await environmentIdPromise;
  // Don't keep a failed lookup, so the next call can try again.
  if (!id) environmentIdPromise = undefined;
  return id;
}
