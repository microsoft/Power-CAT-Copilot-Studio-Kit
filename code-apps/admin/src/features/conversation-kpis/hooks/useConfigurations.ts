/**
 * useConfigurations - Loads active Conversation KPI agent configurations
 * for the Agent slicer.
 *
 * Used inside FilterProvider so consumers don't need to wire this hook
 * per-tab. ONLY surfaces real Dataverse rows — on error or timeout the
 * query is retried indefinitely with exponential backoff and the
 * slicer stays in its loading state until real configurations arrive.
 */

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "./queryKeys";
import { AgentConfigService } from "../services/AgentConfigService";
import type { AgentConfiguration } from "../contracts/types";
import { REACT_QUERY_STALE_TIME } from "../contracts/types";
import { withTimeout } from "../services/withTimeout";

const FETCH_TIMEOUT_MS = 120_000;

export function useConfigurations() {
  return useQuery<AgentConfiguration[]>({
    queryKey: queryKeys.agentConfigurations(),
    queryFn: () => withTimeout(AgentConfigService.getActiveConfigs(), FETCH_TIMEOUT_MS),
    staleTime: REACT_QUERY_STALE_TIME,
    retry: Infinity,
    retryDelay: (attempt) => Math.min(30_000, 1000 * 2 ** attempt),
  });
}
