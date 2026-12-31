/* eslint-disable react-refresh/only-export-components */
/**
 * FilterContext - Provider + hook for the Conversation KPIs page.
 *
 * Uses useReducer for predictable transitions. All tabs read this context
 * via useFilterContext. Configurations are loaded inside the provider
 * via useConfigurations so consumers don't need to wire them per-tab.
 */

import React, {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useMemo,
} from "react";
import type {
  FilterState,
  FilterContextType,
  DateFilter,
} from "../contracts/types";
import { getDefaultFilters, getDateFilter } from "./FilterState";
import { useConfigurations } from "../hooks/useConfigurations";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../hooks/queryKeys";
import { clearConversationKpiCaches } from "../services/ConversationKpiPluginService";
import { CopilotKpiService } from "../services/CopilotKpiService";

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

type FilterAction =
  | { type: "SET_CONFIG"; payload: string }
  | { type: "SET_DATE_RANGE"; payload: string }
  | { type: "SET_CUSTOM_DATES"; payload: { start?: string; end?: string } }
  | { type: "REFRESH" }
  | { type: "RESET" };

/** Applied filters (drive data) plus the date choices shown in the bar. */
interface InternalFilterState extends FilterState {
  draftDateRange: string;
  draftCustomStartDate: string;
  draftCustomEndDate: string;
}

function createInitialState(): InternalFilterState {
  const defaults = getDefaultFilters();
  return {
    ...defaults,
    draftDateRange: defaults.dateRange,
    draftCustomStartDate: defaults.customStartDate,
    draftCustomEndDate: defaults.customEndDate,
  };
}

/**
 * Applies the draft date choice once it is complete: any preset range, or a
 * custom range with both dates set and start ≤ end. Otherwise the previous
 * applied range (and the data already on screen) is kept.
 */
function applyDraftDates(state: InternalFilterState): InternalFilterState {
  const { draftDateRange, draftCustomStartDate, draftCustomEndDate } = state;
  const ready =
    draftDateRange !== "custom" ||
    (!!draftCustomStartDate &&
      !!draftCustomEndDate &&
      draftCustomStartDate <= draftCustomEndDate);
  if (!ready) return state;
  return {
    ...state,
    dateRange: draftDateRange,
    customStartDate: draftDateRange === "custom" ? draftCustomStartDate : state.customStartDate,
    customEndDate: draftDateRange === "custom" ? draftCustomEndDate : state.customEndDate,
  };
}

function filterReducer(state: InternalFilterState, action: FilterAction): InternalFilterState {
  switch (action.type) {
    case "SET_CONFIG":
      return { ...state, selectedConfigId: action.payload };
    case "SET_DATE_RANGE":
      return applyDraftDates({ ...state, draftDateRange: action.payload });
    case "SET_CUSTOM_DATES":
      return applyDraftDates({
        ...state,
        draftCustomStartDate: action.payload.start ?? state.draftCustomStartDate,
        draftCustomEndDate: action.payload.end ?? state.draftCustomEndDate,
      });
    case "REFRESH":
      return { ...state, refreshNonce: state.refreshNonce + 1 };
    case "RESET":
      return createInitialState();
    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const FilterContext = createContext<FilterContextType | undefined>(undefined);

interface FilterProviderProps {
  children: React.ReactNode;
}

export function FilterProvider({ children }: FilterProviderProps) {
  const [state, dispatch] = useReducer(filterReducer, undefined, createInitialState);

  const setSelectedConfigId = useCallback(
    (id: string) => dispatch({ type: "SET_CONFIG", payload: id }),
    []
  );
  const setDateRange = useCallback(
    (range: string) => dispatch({ type: "SET_DATE_RANGE", payload: range }),
    []
  );
  const setCustomStartDate = useCallback(
    (date: string) => dispatch({ type: "SET_CUSTOM_DATES", payload: { start: date } }),
    []
  );
  const setCustomEndDate = useCallback(
    (date: string) => dispatch({ type: "SET_CUSTOM_DATES", payload: { end: date } }),
    []
  );

  // Depends only on the APPLIED date values, so choosing a date in the bar
  // doesn't change the data range until the selection is complete.
  const { dateRange, customStartDate, customEndDate } = state;
  const computeDateFilter = useCallback(
    (): DateFilter => getDateFilter({ ...getDefaultFilters(), dateRange, customStartDate, customEndDate }),
    [dateRange, customStartDate, customEndDate]
  );

  const queryClient = useQueryClient();
  const refresh = useCallback(() => {
    // Service caches hold fetched Dataverse rows by scope; drop them and the
    // cached chunk / progress queries so every dataset is fetched again.
    clearConversationKpiCaches();
    CopilotKpiService.clearCache();
    const configurationsKey = queryKeys.agentConfigurations();
    queryClient.removeQueries({
      queryKey: queryKeys.all,
      predicate: (query) => query.queryKey[1] !== configurationsKey[1],
    });
    void queryClient.invalidateQueries({ queryKey: configurationsKey });
    dispatch({ type: "REFRESH" });
  }, [queryClient]);

  const configQuery = useConfigurations();
  const configurations = useMemo(() => configQuery.data ?? [], [configQuery.data]);

  const value = useMemo<FilterContextType>(
    () => ({
      ...state,
      setSelectedConfigId,
      setDateRange,
      setCustomStartDate,
      setCustomEndDate,
      configurations,
      loadingConfigurations: configQuery.isLoading,
      configurationsError: configQuery.isError,
      getDateFilter: computeDateFilter,
      refresh,
    }),
    [
      state,
      setSelectedConfigId,
      setDateRange,
      setCustomStartDate,
      setCustomEndDate,
      configurations,
      configQuery.isLoading,
      configQuery.isError,
      computeDateFilter,
      refresh,
    ]
  );

  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

/** Hook to read the conversation-kpis filter context. */
export function useFilterContext(): FilterContextType {
  const ctx = useContext(FilterContext);
  if (!ctx) {
    throw new Error("useFilterContext must be used within a FilterProvider");
  }
  return ctx;
}
