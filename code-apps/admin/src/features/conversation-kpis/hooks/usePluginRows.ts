/**
 * usePluginRows - Generic React Query hook over the ConversationKpi plugin
 * service. The `kind` argument selects which detail tab's rows to fetch.
 */

import { useCallback, useMemo } from "react";
import { queryKeys } from "./queryKeys";
import { useFilterContext } from "../context/FilterContext";
import { pluginService } from "../services/ConversationKpiPluginService";
import type {
  IConversationKpiPluginService,
  PluginResult,
  PluginScope,
} from "../services/ConversationKpiPluginService";
import { useProgressiveRows } from "./useProgressiveRows";
import type { ProgressiveDateChunk } from "../utils/progressiveDateRange";

const CUMULATIVE_REPLACEMENT_KINDS = new Set<PluginListMethod>([
  "listNotCitedKnowledgeFiles",
  "listActiveKnowledgeByAgent",
  "listComponentsPerformance",
]);

type PluginListMethod = {
  [K in keyof IConversationKpiPluginService]: IConversationKpiPluginService[K] extends (
    scope: PluginScope
  ) => Promise<PluginResult<unknown>>
    ? K
    : never;
}[keyof IConversationKpiPluginService];

const EMPTY_ROWS: unknown[] = [];

/**
 * `data?.rows` with a stable empty-array fallback, so memoised consumers
 * don't recompute on every render while a query has no data yet.
 */
export function rowsOf<T>(data: { rows: T[] } | undefined): T[] {
  return data?.rows ?? (EMPTY_ROWS as T[]);
}

/** Generic accessor for any plugin-rows endpoint. */
export function usePluginRows<TRow>(
  kind: PluginListMethod,
  options: { enabled?: boolean } = {},
) {
  const { selectedConfigId, dateRange, getDateFilter, refreshNonce } =
    useFilterContext();
  const targetRange = useMemo(
    () => getDateFilter(),
    [getDateFilter],
  );
  const fetchChunk = useCallback(
    async (
      chunk: ProgressiveDateChunk,
      _cumulative: boolean,
      segments: ProgressiveDateChunk[],
    ) => {
      const scope: PluginScope = {
        configurationId: selectedConfigId,
        startDate: chunk.startIso,
        endDate: chunk.endIso,
        segments:
          segments.length > 1
            ? segments.map((segment) => ({
                startDate: segment.startIso,
                endDate: segment.endIso,
              }))
            : undefined,
      };
      const method = pluginService[kind] as (
        s: PluginScope
      ) => Promise<PluginResult<TRow>>;
      return method.call(pluginService, scope);
    },
    [kind, selectedConfigId],
  );
  const getRowKey = useCallback(
    (row: TRow) => JSON.stringify(row),
    [],
  );
  const mergeResults = useCallback(
    (
      existing: PluginResult<TRow>,
      incoming: PluginResult<TRow>,
      rows: TRow[],
    ): PluginResult<TRow> => ({
      rows,
      isMock: existing.isMock || incoming.isMock,
      truncated: !!existing.truncated || !!incoming.truncated,
      diagnostic: incoming.diagnostic ?? existing.diagnostic,
    }),
    [],
  );
  return useProgressiveRows<TRow, PluginResult<TRow>>({
    cacheKey: [
      ...queryKeys.all,
      "plugin",
      kind,
      selectedConfigId,
      refreshNonce,
    ],
    targetRange,
    isCustomRange: dateRange === "custom",
    fetchChunk,
    getRowKey,
    mergeResults,
    mergeMode: CUMULATIVE_REPLACEMENT_KINDS.has(kind)
      ? "replace"
      : "append",
    singleRequest: kind === "listTrackedVariables",
    enabled: options.enabled ?? true,
  });
}
