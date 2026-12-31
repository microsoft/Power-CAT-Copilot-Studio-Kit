/**
 * useKpiDetails - Server-side paging state for the KPI Details View.
 *
 * Dataverse returns a cursor (skip token) per page, so previously visited
 * page tokens are kept to support "Previous page". Any change to search,
 * sort or page size restarts paging at page 1 with a fresh token stack.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { KpiDetailsService, findMatchingAgentIds } from "../services/KpiDetailsService";
import {
  DEFAULT_KPI_DETAILS_QUERY,
  type KpiDetailsQuery,
  type KpiDetailsSortKey,
  type SortDirection,
} from "../models/kpiDetailsTypes";

const SEARCH_DEBOUNCE_MS = 400;
const STALE_TIME_MS = 5 * 60 * 1000;
const AGENT_NAMES_STALE_TIME_MS = 30 * 60 * 1000;

interface PagingState {
  query: KpiDetailsQuery;
  pageIndex: number;
  /** `pageTokens[i]` is the cursor that loads page `i` (page 0 has none). */
  pageTokens: Array<string | undefined>;
}

const INITIAL_PAGING: PagingState = {
  query: DEFAULT_KPI_DETAILS_QUERY,
  pageIndex: 0,
  pageTokens: [undefined],
};

/** Paging, sorting and search state plus the current page of records. */
export function useKpiDetails() {
  const [searchInput, setSearchInput] = useState("");
  const [paging, setPaging] = useState<PagingState>(INITIAL_PAGING);
  const { query, pageIndex, pageTokens } = paging;

  const updateQuery = useCallback((patch: Partial<KpiDetailsQuery>) => {
    setPaging((current) => {
      const next = { ...current.query, ...patch };
      const unchanged = (Object.keys(patch) as Array<keyof KpiDetailsQuery>).every(
        (key) => current.query[key] === next[key],
      );
      return unchanged ? current : { query: next, pageIndex: 0, pageTokens: [undefined] };
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(
      () => updateQuery({ search: searchInput.trim() }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [searchInput, updateQuery]);

  const agentNames = useQuery({
    queryKey: ["kpi-details", "agent-names"],
    queryFn: () => KpiDetailsService.getAgentNames(),
    staleTime: AGENT_NAMES_STALE_TIME_MS,
  });

  // Agents whose display name contains the search text; the record search
  // matches either the conversation or one of these agents.
  const matchingAgentIds = useMemo(
    () => findMatchingAgentIds(query.search, agentNames.data),
    [query.search, agentNames.data],
  );

  const pageToken = pageTokens[pageIndex];
  const result = useQuery({
    queryKey: ["kpi-details", query, matchingAgentIds.join(","), pageIndex, pageToken ?? null],
    queryFn: () => KpiDetailsService.getPage(query, pageToken, matchingAgentIds),
    staleTime: STALE_TIME_MS,
    placeholderData: keepPreviousData,
    // A search waits for agent names so agent matches are included from the start.
    enabled: !query.search || agentNames.isFetched,
  });

  const nextPageToken = result.isPlaceholderData ? undefined : result.data?.nextPageToken;

  const goToNextPage = useCallback(() => {
    if (!nextPageToken) return;
    setPaging((current) => {
      // Ignore a click that raced with a search/sort reset: the token belongs
      // to the query and page that were on screen when it was produced.
      if (current.query !== query || current.pageIndex !== pageIndex) return current;
      const tokens = current.pageTokens.slice(0, current.pageIndex + 1);
      tokens.push(nextPageToken);
      return { ...current, pageIndex: current.pageIndex + 1, pageTokens: tokens };
    });
  }, [nextPageToken, query, pageIndex]);

  const rows = useMemo(() => {
    const pageRows = result.data?.rows ?? [];
    const names = agentNames.data;
    if (!names) return pageRows;
    return pageRows.map((row) =>
      row.agent || !row.agentId ? row : { ...row, agent: names.get(row.agentId) ?? "" },
    );
  }, [result.data?.rows, agentNames.data]);

  const goToPreviousPage = useCallback(() => {
    setPaging((current) =>
      current.pageIndex === 0 ? current : { ...current, pageIndex: current.pageIndex - 1 },
    );
  }, []);

  const setSort = useCallback(
    (sortKey: KpiDetailsSortKey, sortDirection: SortDirection) =>
      updateQuery({ sortKey, sortDirection }),
    [updateQuery],
  );

  const setPageSize = useCallback(
    (pageSize: number) => updateQuery({ pageSize }),
    [updateQuery],
  );

  return {
    searchInput,
    setSearchInput,
    query,
    pageIndex,
    rows,
    hasNextPage: !!nextPageToken,
    isLoading: result.isPending,
    isFetching: result.isFetching,
    error: result.error,
    refetch: result.refetch,
    agentNamesError: agentNames.error,
    refetchAgentNames: agentNames.refetch,
    goToNextPage,
    goToPreviousPage,
    setSort,
    setPageSize,
  };
}
