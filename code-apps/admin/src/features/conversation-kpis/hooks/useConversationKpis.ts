/**
 * useConversationKpis — Loads per-conversation `cat_copilotkpis` rows
 * scoped to the current filters and aggregates them into the 9-KPI
 * sidebar shape.
 *
 * The sidebar previously read from `cat_transcriptmetrics`, a daily
 * rollup that pre-sums counts across agent / channel / datasource
 * dimensions. That table double-counts conversations whenever the same
 * conversation contributes to more than one rollup bucket (different
 * channels, different datasources, ...), producing dramatically inflated
 * counts vs. the published PBI dashboard. PBI itself drives every
 * sidebar measure directly off `cat_copilotkpis` (one row per
 * conversation), so this hook now does the same. The result matches the
 * PBI dashboard exactly.
 *
 * Consumers receive: `{ aggregates, isLoading, isError, range, isMock }`.
 *
 * The hook ONLY returns real Dataverse data. It loads bounded date chunks
 * newest-first, retries each failed chunk twice, and preserves successfully
 * loaded partial data. `isMock` is kept on the return shape for type
 * compatibility but is always `false`.
 */

import { useCallback, useMemo } from "react";
import { queryKeys } from "./queryKeys";
import { CopilotKpiService } from "../services/CopilotKpiService";
import type { FilterState, ConversationKpiAggregates } from "../contracts/types";
import type { Cat_copilotkpis } from "../../../generated/models/Cat_copilotkpisModel";
import { getDateFilter, getDefaultFilters } from "../context/FilterState";
import { aggregateKpisFromCopilotKpis } from "../utils/kpiCalculations";
import { useProgressiveRows } from "./useProgressiveRows";
import type { ProgressiveDateChunk } from "../utils/progressiveDateRange";

export function useConversationKpis(filters: FilterState) {
  // CRITICAL: memoise the date filter on the primitive filter fields so
  // the returned `startDate` / `endDate` Date object references are
  // stable across renders. `getDateFilter` constructs fresh `new Date(...)`
  // values every call, and Date objects don't have value-based equality
  // (`new Date(2025,5,1) !== new Date(2025,5,1)`). If we used the raw
  // result directly as a `useMemo` dependency below, the aggregator's
  // memo would NEVER hit \u2014 every parent re-render (chart hover, resize,
  // sibling tab mount) would re-parse `cat_sessionsdetails` for every
  // row and recompute downstream chart series, which on a 5000-row scope
  // freezes the tab. Memoising once here, and using the stable refs as
  // memo deps everywhere else, is the regression fix.
  const { dateRange, customStartDate, customEndDate } = filters;
  const targetRange = useMemo(
    () => getDateFilter({ ...getDefaultFilters(), dateRange, customStartDate, customEndDate }),
    [dateRange, customStartDate, customEndDate],
  );
  const configId = filters.selectedConfigId ?? "all";
  // Page requests are individually time-bounded and shared with the
  // Conversations tab inside CopilotKpiService.getMetadataOnly.
  const fetchChunk = useCallback(
    (chunk: ProgressiveDateChunk) =>
      CopilotKpiService.getMetadataOnly({
        configurationId: configId,
        startDate: chunk.startIso,
        endDate: chunk.endIso,
      }),
    [configId],
  );
  const getRowKey = useCallback(
    (row: Cat_copilotkpis) =>
      row.cat_copilotkpiid ??
      `${row.cat_conversationid ?? ""}|${row.cat_conversationdate ?? ""}`,
    [],
  );
  const progressive = useProgressiveRows({
    cacheKey: [...queryKeys.all, "transcripts", configId, filters.refreshNonce],
    targetRange,
    isCustomRange: filters.dateRange === "custom",
    fetchChunk,
    getRowKey,
  });

  const rows = useMemo(
    () => progressive.data?.rows ?? [],
    [progressive.data?.rows],
  );
  const aggregateRange = progressive.progress.loadedRange ?? targetRange;

  const aggregates = useMemo<ConversationKpiAggregates>(
    () => aggregateKpisFromCopilotKpis(rows, aggregateRange),
    [rows, aggregateRange],
  );

  return {
    aggregates,
    rows,
    isLoading: progressive.isLoading,
    isFetching: progressive.isFetching,
    isError: progressive.isError,
    error: progressive.error,
    progress: progressive.progress,
    isMock: false,
    range: aggregateRange,
    requestedRange: targetRange,
  };
}
