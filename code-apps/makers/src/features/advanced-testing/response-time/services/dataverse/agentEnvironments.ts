/**
 * Environments for the Agents grid's environment picker: every environment with Dataverse the signed-in user can open,
 * from the Power Apps for Makers connector (Get-Environments, as Power Shield lists them). Agents are then read live
 * from the chosen environment's bots table (agentBots.ts); the Kit agent inventory isn't used.
 */
import { PowerAppsforMakersService } from "../../../../../generated/services/PowerAppsforMakersService";
import type { AgentEnvironment } from "../../models/types";
import { normalizeOrgUrl } from "./dataverseGateway";
import { DataverseError, describeServiceFailure, inContext } from "./dataverseErrors";

const API_VERSION = "2022-11-01";
const MAX_ENVIRONMENTS = 250;

interface EnvironmentsResponse {
  value?: {
    name?: string;
    properties?: { displayName?: string; provisioningState?: string; linkedEnvironmentMetadata?: { instanceUrl?: string } };
  }[];
}

/** Environments with a Dataverse URL that finished provisioning, by name. Exported for unit tests. */
export function toAgentEnvironments(response: unknown): AgentEnvironment[] {
  const items = (response as EnvironmentsResponse | undefined)?.value ?? [];
  return items
    .flatMap((e): AgentEnvironment[] => {
      const url = normalizeOrgUrl(e.properties?.linkedEnvironmentMetadata?.instanceUrl ?? "");
      if (!e.name || !/^https:\/\/[^/]+$/i.test(url) || (e.properties?.provisioningState && e.properties.provisioningState !== "Succeeded")) return [];
      return [{ id: e.name, name: e.properties?.displayName || e.name, url }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadEnvironments(): Promise<AgentEnvironment[]> {
  let result: Awaited<ReturnType<typeof PowerAppsforMakersService.Get_Environments>>;
  try {
    result = await PowerAppsforMakersService.Get_Environments(API_VERSION, MAX_ENVIRONMENTS);
  } catch (error) {
    throw inContext(error, "The environments couldn't be loaded.");
  }
  if (!result.success) {
    const err = result.error as unknown as { message?: string } | string | undefined;
    const raw = (typeof err === "string" ? err : err?.message) ?? "";
    const { reason, retryable } = describeServiceFailure(raw);
    throw new DataverseError(`The environments couldn't be loaded. ${reason}`, { details: raw || undefined, retryable, reason });
  }
  return toAgentEnvironments(result.data);
}
