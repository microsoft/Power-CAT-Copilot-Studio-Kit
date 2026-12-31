/**
 * FilterBar - Agent + Date slicers (the two PBI slicers).
 *
 * Reads / writes the shared FilterProvider state. Renders inline; the
 * containing tab decides where to place it (we keep it near the top of
 * the page in the shell).
 *
 */

import React, { useMemo, useState, useCallback } from "react";
import {
  makeStyles,
  tokens,
  Button,
  Caption1,
  Combobox,
  Option,
  Select,
  Label,
  Tooltip,
  mergeClasses,
} from "@fluentui/react-components";
import { DatePicker } from "@fluentui/react-datepicker-compat";
import { ArrowClockwise20Regular } from "@fluentui/react-icons";
import { useFilterContext } from "../context/FilterContext";
import { DATE_RANGE_OPTIONS } from "../contracts/types";

/** Local calendar date as YYYY-MM-DD (the filter's stored format). */
function toDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Parses YYYY-MM-DD as a local date; null when empty. */
function fromDateString(value: string): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

const useStyles = makeStyles({
  bar: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    flexWrap: "wrap",
    minHeight: "32px",
    marginBottom: tokens.spacingVerticalM,
  },
  group: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
  },
  agentGroup: {
    flex: "1 1 420px",
    maxWidth: "560px",
  },
  dateGroup: {
    flex: "0 1 260px",
  },
  customDateGroup: {
    flex: "0 1 210px",
  },
  label: { whiteSpace: "nowrap" },
  control: {
    minWidth: 0,
    width: "100%",
  },
  agentControl: {
    minWidth: "320px",
    width: "100%",
    "@media (max-width: 639px)": {
      minWidth: 0,
    },
  },
  dateControl: {
    minWidth: "200px",
    width: "100%",
    "@media (max-width: 639px)": {
      minWidth: 0,
    },
  },
  dateInput: {
    minWidth: "140px",
    width: "100%",
    "@media (max-width: 639px)": {
      minWidth: 0,
    },
  },
  responsiveGroup: {
    "@media (max-width: 639px)": {
      flexBasis: "100%",
      maxWidth: "none",
    },
  },
  refresh: {
    marginLeft: "auto",
    flexShrink: 0,
  },
  pendingHint: {
    color: tokens.colorNeutralForeground3,
  },
});

const FilterBar: React.FC = () => {
  const styles = useStyles();
  const {
    selectedConfigId,
    setSelectedConfigId,
    draftDateRange: dateRange,
    setDateRange,
    draftCustomStartDate: customStartDate,
    draftCustomEndDate: customEndDate,
    setCustomStartDate,
    setCustomEndDate,
    configurations,
    loadingConfigurations,
    refresh,
  } = useFilterContext();

  const agentOptions = useMemo(
    () => [
      { value: "all", label: "All agents" },
      // PBI parity: the `Agent` slicer column on Conversation KPIs is
      // sourced from the FormattedValue of `_cat_copilotconfigurationid_value`
      // — a string — so PBI shows one row per distinct display label
      // (collapsing across config versions AND across distinct
      // cat_copilotid values that happen to share a label).
      // `c.groupValue` carries the union of every sibling row's
      // identifiers so picking this option scopes KPIs across all
      // matching configs / agents. Fallback to single-row tagged value
      // for legacy rows that don't yet carry a groupValue.
      ...configurations.map((c) => ({
        value:
          c.groupValue
          ?? (c.cat_copilotid
            ? `a:${c.cat_copilotid}`
            : `c:${c.cat_copilotconfigurationid}`),
        label: c.cat_agentname ?? c.cat_name,
      })),
    ],
    [configurations]
  );

  const selectedAgentLabel = useMemo(() => {
    const found = agentOptions.find((o) => o.value === selectedConfigId);
    return found?.label ?? "All agents";
  }, [agentOptions, selectedConfigId]);

  const [agentQuery, setAgentQuery] = useState("");
  const [agentOpen, setAgentOpen] = useState(false);

  const filteredOptions = useMemo(() => {
    if (!agentQuery) return agentOptions;
    const q = agentQuery.toLowerCase();
    return agentOptions.filter((o) => o.label.toLowerCase().includes(q));
  }, [agentOptions, agentQuery]);

  const handleAgentSelect = useCallback(
    (_: unknown, d: { optionValue?: string }) => {
      if (d.optionValue) setSelectedConfigId(d.optionValue);
      setAgentQuery("");
    },
    [setSelectedConfigId]
  );

  // Local calendar date (YYYY-MM-DD). `toISOString()` would give the UTC
  // date, which is yesterday for part of the day in UTC+ time zones.
  const now = new Date();
  const today = toDateString(now);
  // A custom range applies only once both dates are set (see FilterContext).
  const customRangePending =
    dateRange === "custom" &&
    (!customStartDate || !customEndDate || customStartDate > customEndDate);
  // 10-year floor on the custom-range pickers. We deliberately do NOT clamp
  // to "now - 365 days" — dev / preview tenants frequently hold conversation
  // data that is older than a year (e.g. seeded 2024 rows for testing) and
  // the user must be able to pick those dates to surface that data.
  const maxPast = (() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 10);
    return d.toISOString().split("T")[0];
  })();

  return (
    <div className={styles.bar}>
      <div className={mergeClasses(styles.group, styles.agentGroup, styles.responsiveGroup)}>
        <Label className={styles.label} size="small" htmlFor="ckpi-agent">Agent</Label>
        <Combobox
          id="ckpi-agent"
          aria-label="Filter by agent"
          placeholder={loadingConfigurations ? "Loading agents..." : "Search agents..."}
          freeform
          value={agentOpen ? agentQuery : selectedAgentLabel}
          selectedOptions={[selectedConfigId]}
          onOptionSelect={handleAgentSelect}
          onChange={(e) => setAgentQuery((e.target as HTMLInputElement).value)}
          onOpenChange={(_, d) => {
            setAgentOpen(d.open);
            if (d.open) setAgentQuery("");
          }}
          className={mergeClasses(styles.control, styles.agentControl)}
          size="small"
          appearance="outline"
        >
          {filteredOptions.map((opt) => (
            <Option key={opt.value} value={opt.value}>{opt.label}</Option>
          ))}
        </Combobox>
      </div>

      <div className={mergeClasses(styles.group, styles.dateGroup, styles.responsiveGroup)}>
        <Label className={styles.label} size="small" htmlFor="ckpi-date">Date</Label>
        <Select
          id="ckpi-date"
          aria-label="Filter by date range"
          value={dateRange}
          onChange={(_, d) => {
            // Custom range starts with To = the picker's maximum (today);
            // the user can change it.
            if (d.value === "custom" && dateRange !== "custom") {
              setCustomEndDate(today);
            }
            setDateRange(d.value);
          }}
          className={mergeClasses(styles.control, styles.dateControl)}
          size="small"
          appearance="outline"
        >
          {DATE_RANGE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </Select>
      </div>

      {dateRange === "custom" && (
        <>
          {/* Fluent DatePicker: choosing a month or year only navigates the
              calendar; a date is set only when the user picks a day. */}
          <div className={mergeClasses(styles.group, styles.customDateGroup, styles.responsiveGroup)}>
            <Label className={styles.label} size="small" htmlFor="ckpi-from">From</Label>
            <DatePicker
              id="ckpi-from"
              value={fromDateString(customStartDate)}
              onSelectDate={(date) => {
                const value = date ? toDateString(date) : "";
                setCustomStartDate(value);
                if (value && customEndDate && value > customEndDate) setCustomEndDate(value);
              }}
              formatDate={(date) => (date ? toDateString(date) : "")}
              placeholder="yyyy-mm-dd"
              minDate={fromDateString(maxPast) ?? undefined}
              maxDate={fromDateString(customEndDate || today) ?? undefined}
              className={styles.dateInput}
              size="small"
              appearance="outline"
              aria-label="Start date"
              aria-describedby={customRangePending ? "ckpi-range-pending" : undefined}
            />
          </div>
          <div className={mergeClasses(styles.group, styles.customDateGroup, styles.responsiveGroup)}>
            <Label className={styles.label} size="small" htmlFor="ckpi-to">To</Label>
            <DatePicker
              id="ckpi-to"
              value={fromDateString(customEndDate)}
              onSelectDate={(date) => setCustomEndDate(date ? toDateString(date) : "")}
              formatDate={(date) => (date ? toDateString(date) : "")}
              placeholder="yyyy-mm-dd"
              minDate={fromDateString(customStartDate || maxPast) ?? undefined}
              maxDate={fromDateString(today) ?? undefined}
              className={styles.dateInput}
              size="small"
              appearance="outline"
              aria-label="End date"
              aria-describedby={customRangePending ? "ckpi-range-pending" : undefined}
            />
          </div>
          {customRangePending && (
            <Caption1 id="ckpi-range-pending" className={styles.pendingHint}>
              Select both From and To dates to apply. Showing the previous selection.
            </Caption1>
          )}
        </>
      )}

      <Tooltip content="Reload the latest data from Dataverse" relationship="description">
        <Button
          className={styles.refresh}
          appearance="subtle"
          size="small"
          icon={<ArrowClockwise20Regular />}
          onClick={refresh}
        >
          Refresh
        </Button>
      </Tooltip>
    </div>
  );
};

export default React.memo(FilterBar);
