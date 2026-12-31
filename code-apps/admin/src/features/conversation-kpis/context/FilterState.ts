/**
 * FilterState - Defaults and date-range resolver.
 *
 * Mirrors the Agent Insights Hub pattern: factory (not module-level constant)
 * so default dates are computed fresh each time. Filter shape is intentionally
 * smaller — Conversation KPIs only exposes Agent + Date slicers per PBI.
 */

import type { FilterState, DateFilter } from "../contracts/types";
import { DATE_RANGE_OPTIONS } from "../contracts/types";

/** Creates a fresh default FilterState. */
export function getDefaultFilters(): FilterState {
  return {
    selectedConfigId: "all",
    dateRange: "last30days",
    customStartDate: "",
    customEndDate: "",
    refreshNonce: 0,
  };
}

/** Parses a `YYYY-MM-DD` date-input value as a local calendar date. */
function parseLocalDate(value: string, endOfDay: boolean): Date {
  const [year, month, day] = value.split("-").map(Number);
  return endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day);
}

/** Resolve concrete start/end Date from the current filter state. */
export function getDateFilter(state: FilterState): DateFilter {
  const now = new Date();
  const endDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  );

  if (state.dateRange === "custom") {
    const start = state.customStartDate
      ? parseLocalDate(state.customStartDate, false)
      : new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);
    const end = state.customEndDate
      ? parseLocalDate(state.customEndDate, true)
      : endDate;
    return { startDate: start, endDate: end };
  }

  const option = DATE_RANGE_OPTIONS.find((o) => o.value === state.dateRange);
  const daysBack = option?.daysBack ?? 30;
  // Subtract (daysBack - 1) so "Last 7 days" = today + 6 prior days = 7 days.
  const startDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - (daysBack - 1)
  );

  return { startDate, endDate };
}
