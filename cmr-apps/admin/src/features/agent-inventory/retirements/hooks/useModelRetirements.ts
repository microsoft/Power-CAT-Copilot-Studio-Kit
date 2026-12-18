import { useEffect, useMemo, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAllAgents } from '../../hooks/useAllAgents';
import { AgentInventoryUsageService } from '../../services/AgentInventoryUsageService';
import { agentInventoryKeys } from '../../hooks/queryKeys';
import { ModelRetirementService } from '../services/ModelRetirementService';
import {
  fromIsoDate,
  buildCatalogRows,
  buildImpactRows,
  isScanRunning,
  latestScan,
  summarize,
} from '../services/retirementLogic';
import type { RetirementAgentInfo, RetirementCatalogEntry } from '../contracts/types';
import type { NotificationGroup } from '../services/retirementLogic';
import { EMAIL_TEMPLATE_VERSION, URGENT_DAYS, USAGE_LOOKBACK_DAYS } from '../retirementConfig';
import { resolveModelAssessmentBase } from '../services/modelAssessmentLinkService';

const SCAN_POLL_MS = 5_000;

export function useRetirementCatalog() {
  return useQuery({
    queryKey: agentInventoryKeys.retirementCatalog(),
    queryFn: () => ModelRetirementService.listCatalog(),
    refetchOnWindowFocus: false,
  });
}

export function useRetirementImpacts() {
  return useQuery({
    queryKey: agentInventoryKeys.retirementImpacts(),
    queryFn: () => ModelRetirementService.listImpacts(),
    refetchOnWindowFocus: false,
  });
}

/** Minimal inventory read, only when the main agent query fails (older Kit schema). */
function useFallbackAgents(enabled: boolean) {
  return useQuery({
    queryKey: [...agentInventoryKeys.retirementsRoot(), 'agents-fallback'] as const,
    queryFn: () => ModelRetirementService.listAgentsFallback(),
    refetchOnWindowFocus: false,
    retry: 1,
    enabled,
  });
}

export function useRetirementNotifications(enabled = true) {
  return useQuery({
    queryKey: agentInventoryKeys.retirementNotifications(),
    queryFn: () => ModelRetirementService.listNotifications(),
    refetchOnWindowFocus: false,
    enabled,
  });
}

/** Recent scans; polls while a scan is running so the page refreshes when it completes. */
export function useRetirementScans() {
  return useQuery({
    queryKey: agentInventoryKeys.retirementScans(),
    queryFn: () => ModelRetirementService.listRecentScans(),
    refetchOnWindowFocus: false,
    refetchInterval: (query) =>
      isScanRunning(latestScan(query.state.data ?? []), new Date()) ? SCAN_POLL_MS : false,
  });
}

/**
 * Everything the Model retirements page and the dashboard strip need, joined and summarised.
 * Owner and environment come from Agent Details; usage comes from recent Agent Usage History,
 * with inventory and scan snapshots as fallbacks when there are no matching history rows.
 */
/**
 * @param asOfDate yyyy-mm-dd "preview date" (defaults to today). Urgency, Past/Closed and
 *                 the cards are worked out as of this date.
 */
export function useModelRetirements(asOfDate?: string) {
  const catalogQuery = useRetirementCatalog();
  const impactsQuery = useRetirementImpacts();
  const scansQuery = useRetirementScans();
  const agentsQuery = useAllAgents();
  const usageStart = useMemo(() => {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - USAGE_LOOKBACK_DAYS);
    return start;
  }, []);
  const usageKey = agentInventoryKeys.usage(usageStart.toISOString());
  const usageQuery = useQuery({
    queryKey: usageKey,
    queryFn: () => AgentInventoryUsageService.listSince(usageStart),
    refetchOnWindowFocus: false,
  });
  // The main inventory query fails on environments with an older Kit (missing Agent Details
  // columns). Read a minimal agent list in that case, or while the main list has no rows.
  const mainAgentsOk = agentsQuery.isSuccess && (agentsQuery.data?.length ?? 0) > 0;
  const fallbackAgentsQuery = useFallbackAgents(!mainAgentsOk);

  const model = useMemo(() => {
    const asOf = asOfDate ? fromIsoDate(asOfDate) : new Date();
    const agents: RetirementAgentInfo[] = !mainAgentsOk
      ? fallbackAgentsQuery.data ?? []
      : (agentsQuery.data ?? []).map((agent) => ({
        id: agent.id,
        agentId: agent.agentId,
        environmentId: agent.environmentId,
        location: agent.location,
        published: agent.published === 'yes' ? true : agent.published === 'no' ? false : undefined,
        name: agent.name,
        environmentName: agent.environmentName,
        environmentType: agent.environmentType,
        status: agent.status,
        owner: agent.owner,
        ownerEmail: agent.ownerEmail,
        credits: agent.aggregateCredits,
        lastUsageDate: agent.lastUsageDate,
        poweredBy: agent.poweredBy,
      }));
    const catalog = catalogQuery.data ?? [];
    const impacts = impactsQuery.data ?? [];
    const impactRows = buildImpactRows(impacts, catalog, agents, asOf, URGENT_DAYS, usageQuery.data);
    const catalogRows = buildCatalogRows(catalog, impacts, asOf);
    const scan = latestScan(scansQuery.data ?? []);
    return {
      impactRows,
      catalogRows,
      summary: summarize(impactRows, catalogRows),
      latestScan: scan,
      scanRunning: isScanRunning(scan, new Date()),
      inventoryCount: agents.length,
    };
  }, [asOfDate, mainAgentsOk, agentsQuery.data, fallbackAgentsQuery.data, catalogQuery.data, impactsQuery.data, scansQuery.data, usageQuery.data]);

  // When a running scan completes, reload the catalog and impacts it changed.
  const queryClient = useQueryClient();
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !model.scanRunning) {
      void queryClient.invalidateQueries({ queryKey: agentInventoryKeys.retirementImpacts() });
      void queryClient.invalidateQueries({ queryKey: agentInventoryKeys.retirementCatalog() });
    }
    wasRunning.current = model.scanRunning;
  }, [model.scanRunning, queryClient]);

  return {
    ...model,
    isLoading: catalogQuery.isLoading || impactsQuery.isLoading || usageQuery.isLoading,
    isError: catalogQuery.isError || impactsQuery.isError,
    error: catalogQuery.error ?? impactsQuery.error,
    usageError: usageQuery.isError ? usageQuery.error : undefined,
    refetch: async () => {
      await Promise.all([catalogQuery.refetch(), impactsQuery.refetch(), scansQuery.refetch(), usageQuery.refetch()]);
    },
  };
}

function useInvalidateRetirements() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: agentInventoryKeys.retirementsRoot() });
}

export function useStartRetirementScan() {
  const invalidate = useInvalidateRetirements();
  return useMutation({
    mutationFn: () => ModelRetirementService.startScan(),
    onSuccess: () => invalidate(),
  });
}

export function useConfirmRetirement() {
  const invalidate = useInvalidateRetirements();
  return useMutation({
    mutationFn: (entry: RetirementCatalogEntry) => ModelRetirementService.confirm(entry),
    onSuccess: () => invalidate(),
  });
}

export function useDismissRetirement() {
  const invalidate = useInvalidateRetirements();
  return useMutation({
    mutationFn: ({ entry, reason }: { entry: RetirementCatalogEntry; reason: string }) =>
      ModelRetirementService.dismiss(entry, reason),
    onSuccess: () => invalidate(),
  });
}

/** Records owner notifications (one per owner group) and marks the impacts Notified. */
export function useSendRetirementNotifications() {
  const invalidate = useInvalidateRetirements();
  return useMutation({
    mutationFn: (groups: NotificationGroup[]) => ModelRetirementService.recordNotifications(groups.map((group) => ({
      recipient: group.recipient,
      subject: group.subject,
      body: group.htmlBody,
      dedupeKey: group.dedupeKey,
      templateVersion: EMAIL_TEMPLATE_VERSION,
      impactIds: group.rows.map((row) => row.id),
    }))),
    onSuccess: () => invalidate(),
  });
}

/**
 * Model Assessment base link for this environment, found at runtime (no hardcoded ids).
 * Empty string when the Kit app hosting Model Assessment is not found.
 */
export function useModelAssessmentBase() {
  return useQuery({
    queryKey: ['agent-inventory', 'retirements', 'model-assessment-base'],
    queryFn: resolveModelAssessmentBase,
    staleTime: Infinity,
    retry: false,
  });
}
