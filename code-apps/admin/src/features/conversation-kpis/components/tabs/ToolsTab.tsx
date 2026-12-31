/**
 * ToolsTab - Mirrors the live PBI Tools page exactly:
 *
 *   Row 1 (2 bars)    : "Top 5 Any Type Tool Execution Count" (by Tool)
 *                       and "Top 5 Failed Tool Execution Count" (by Tool
 *                       Name, with Unique Failure Messages tooltip).
 *   Row 2 (2 bars)    : "Max Tool Duration Seconds" (by Tool Name, with
 *                       Agents for Tool tooltip) and Agent x Status
 *                       grouped bar (3 series: Successful / Failed /
 *                       Incomplete Tool Execution Count).
 *   Row 3 (pivot)     : 5-level pivot table - Tool Name -> Execution
 *                       Status -> Agent Name -> Conversation ID -> KPI
 *                       URL, value = Tool Execution Count. Failure
 *                       Message rendered inline on the row when present.
 *   Row 4 (trend)     : "Failed Tool Execution Count" by Date (column).
 *
 * The (optional) Outcome slicer at the top filters every visual on the
 * page - same semantics as PBI's "filter on this page" slicer.
 *
 * All aggregation is client-side from the existing `listToolExecutions`
 * plugin payload, so no contract changes are required.
 */

import React, { useMemo, useState, useCallback } from "react";
import {
  makeStyles,
  tokens,
  Select,
  Card,
  CardHeader,
  Subtitle2,
  Tooltip,
  Spinner,
  mergeClasses,
} from "@fluentui/react-components";
import InfoTooltip from "../InfoTooltip";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import type { ToolExecutionRow } from "../../contracts/types";
import { CHART_PALETTE } from "../../contracts/types";
import ChartCard from "../ChartCard";
import FluentHorizontalBarChart from "../charts/FluentHorizontalBarChart";
import FluentHorizontalStackedBarChart from "../charts/FluentHorizontalStackedBarChart";
import FluentLineChart from "../charts/FluentLineChart";
import PluginPendingBanner from "../PluginPendingBanner";
import KpiUrlLink from "../KpiUrlLink";
import PivotExpandButton from "../PivotExpandButton";

// Brand colors used across the Tools page. All four are sourced from the
// mandatory Fluent-UI-v9 chart palette (`docs/fluent-ui-v9/Controls/Chart.md`)
// so this tab never emits a hex literal outside the 10-slot set:
//   PBI_BLUE       → slot 6  (#3A96DD) — generic categorical "count" bar
//   PBI_SUCCESS    → slot 5  (#13A10E) — Succeeded
//   PBI_FAILED     → slot 7  (#CA5010) — Failed
//   PBI_INCOMPLETE → slot 10 (#AE8C00) — Incomplete (amber-ish slot)
const PBI_BLUE = CHART_PALETTE[5];
const PBI_SUCCESS = CHART_PALETTE[4];
const PBI_FAILED = CHART_PALETTE[6];
const PBI_INCOMPLETE = CHART_PALETTE[9];

const useStyles = makeStyles({
  chartRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
    alignItems: "stretch",
    "@media (max-width: 1100px)": { gridTemplateColumns: "1fr" },
  },
  slicerRow: {
    display: "flex",
    justifyContent: "flex-end",
    marginBottom: tokens.spacingVerticalM,
  },
  outcomeSelect: { minWidth: "200px" },
  fullRow: {
    marginBottom: tokens.spacingVerticalM,
  },
  // -------- pivot card styles (same look-and-feel as TopicsTab) --------
  card: {
    width: "100%",
    minHeight: "320px",
    display: "flex",
    flexDirection: "column",
  },
  headerRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    width: "100%",
  },
  body: {
    padding: tokens.spacingVerticalM,
    flex: 1,
    overflow: "auto",
    minHeight: 0,
  },
  loaderOverlay: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    minHeight: "320px",
  },
  emptyState: {
    padding: tokens.spacingVerticalXXL,
    textAlign: "center",
    color: tokens.colorNeutralForeground3,
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: tokens.fontSizeBase300,
  },
  th: {
    textAlign: "end",
    fontWeight: tokens.fontWeightSemibold,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground2,
    whiteSpace: "nowrap",
  },
  thFirst: {
    textAlign: "start",
    minWidth: "260px",
  },
  td: {
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke3}`,
    textAlign: "end",
    verticalAlign: "top",
  },
  tdLabel: {
    textAlign: "start",
    width: "100%",
  },
  tdLabelL2: {
    paddingLeft: `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalL})`,
  },
  tdLabelL3: {
    paddingLeft: `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalS})`,
  },
  tdLabelL4: {
    paddingLeft: `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalS})`,
  },
  tdLabelL5: {
    paddingLeft: `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL})`,
  },
  expandSpacer: {
    display: "inline-block",
    width: "20px",
    marginRight: tokens.spacingHorizontalXS,
  },
  rowParent: { backgroundColor: tokens.colorNeutralBackground2 },
  totalRow: {
    backgroundColor: tokens.colorNeutralBackground3,
    fontWeight: tokens.fontWeightSemibold,
  },
  totalCell: { fontWeight: tokens.fontWeightSemibold },
  convIdMono: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
  },
  failureMsgInline: {
    display: "block",
    marginTop: "2px",
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorPaletteRedForeground1,
    fontStyle: "italic",
  },
});

/** Compact a long tool name so the bar-chart Y axis stays readable. */
function shortToolLabel(toolName: string, max = 36): string {
  if (!toolName) return "(unknown)";
  if (toolName.length <= max) return toolName;
  return toolName.slice(0, max - 1) + "\u2026";
}

// ---------------------------------------------------------------------------
// 5-level pivot - Tool Name -> Status -> Agent -> Conv ID -> KPI URL
// ---------------------------------------------------------------------------

interface PivotLeaf {
  kpiUrl: string;
  count: number;
  /** First non-empty failure message observed for this leaf. */
  failureMessage: string | null;
}

interface PivotConv {
  conversationId: string;
  count: number;
  failureMessage: string | null;
  kpiUrls: PivotLeaf[];
}

interface PivotAgent {
  agent: string;
  count: number;
  failureMessage: string | null;
  conversations: PivotConv[];
}

interface PivotStatus {
  status: string;
  count: number;
  failureMessage: string | null;
  agents: PivotAgent[];
}

interface PivotTool {
  toolName: string;
  count: number;
  failureMessage: string | null;
  statuses: PivotStatus[];
}

function aggregatePivot(rows: ToolExecutionRow[]): {
  tools: PivotTool[];
  grandTotal: number;
} {
  // 5-deep nested aggregation. We also remember the FIRST non-empty
  // failure message for every node so the PBI "Failure Message" tooltip
  // can be surfaced inline on the row.
  const m = new Map<
    string,
    Map<
      string,
      Map<
        string,
        Map<string, Map<string, { count: number; failureMessage: string | null }>>
      >
    >
  >();
  for (const r of rows) {
    const tn = (r.toolName ?? "").trim() || "(unknown)";
    const st = (r.status ?? "").trim() || "(unknown)";
    const ag = (r.agent ?? "").trim() || "\u2014";
    const cv = (r.conversationId ?? "").trim() || "\u2014";
    const url = (r.kpiUrl ?? "").trim() || "\u2014";
    const fm = r.failureMessage?.trim() || null;
    let lvl1 = m.get(tn);
    if (!lvl1) {
      lvl1 = new Map();
      m.set(tn, lvl1);
    }
    let lvl2 = lvl1.get(st);
    if (!lvl2) {
      lvl2 = new Map();
      lvl1.set(st, lvl2);
    }
    let lvl3 = lvl2.get(ag);
    if (!lvl3) {
      lvl3 = new Map();
      lvl2.set(ag, lvl3);
    }
    let lvl4 = lvl3.get(cv);
    if (!lvl4) {
      lvl4 = new Map();
      lvl3.set(cv, lvl4);
    }
    const existing = lvl4.get(url);
    if (existing) {
      existing.count += 1;
      if (!existing.failureMessage && fm) existing.failureMessage = fm;
    } else {
      lvl4.set(url, { count: 1, failureMessage: fm });
    }
  }

  const pickMsg = (a: string | null, b: string | null) => a ?? b ?? null;
  const tools: PivotTool[] = [];
  let grand = 0;
  for (const [toolName, m1] of m) {
    const statuses: PivotStatus[] = [];
    let toolCount = 0;
    let toolMsg: string | null = null;
    for (const [status, m2] of m1) {
      const agents: PivotAgent[] = [];
      let stCount = 0;
      let stMsg: string | null = null;
      for (const [agent, m3] of m2) {
        const convs: PivotConv[] = [];
        let agCount = 0;
        let agMsg: string | null = null;
        for (const [cv, m4] of m3) {
          const kpiUrls: PivotLeaf[] = [];
          let cvCount = 0;
          let cvMsg: string | null = null;
          for (const [url, leaf] of m4) {
            kpiUrls.push({
              kpiUrl: url,
              count: leaf.count,
              failureMessage: leaf.failureMessage,
            });
            cvCount += leaf.count;
            cvMsg = pickMsg(cvMsg, leaf.failureMessage);
          }
          kpiUrls.sort((a, b) => b.count - a.count);
          convs.push({
            conversationId: cv,
            count: cvCount,
            failureMessage: cvMsg,
            kpiUrls,
          });
          agCount += cvCount;
          agMsg = pickMsg(agMsg, cvMsg);
        }
        convs.sort((a, b) => b.count - a.count);
        agents.push({
          agent,
          count: agCount,
          failureMessage: agMsg,
          conversations: convs,
        });
        stCount += agCount;
        stMsg = pickMsg(stMsg, agMsg);
      }
      agents.sort((a, b) => b.count - a.count);
      statuses.push({
        status,
        count: stCount,
        failureMessage: stMsg,
        agents,
      });
      toolCount += stCount;
      toolMsg = pickMsg(toolMsg, stMsg);
    }
    statuses.sort((a, b) => b.count - a.count);
    tools.push({
      toolName,
      count: toolCount,
      failureMessage: toolMsg,
      statuses,
    });
    grand += toolCount;
  }
  tools.sort((a, b) => b.count - a.count);
  return { tools, grandTotal: grand };
}

// ---------------------------------------------------------------------------
// Pivot card shell (used only for the 5-level pivot below)
// ---------------------------------------------------------------------------

interface PivotCardProps {
  title: string;
  tooltip?: string;
  isLoading?: boolean;
  isEmpty?: boolean;
  children: React.ReactNode;
}

const PivotCard: React.FC<PivotCardProps> = ({
  title,
  tooltip,
  isLoading,
  isEmpty,
  children,
}) => {
  const styles = useStyles();
  return (
    <Card className={styles.card}>
      <CardHeader
        header={
          <div className={styles.headerRow}>
            <Subtitle2>{title}</Subtitle2>
            {tooltip ? <InfoTooltip content={tooltip} subject={title} /> : null}
          </div>
        }
      />
      <div className={styles.body}>
        {isLoading ? (
          <div className={styles.loaderOverlay}>
            <Spinner size="small" />
          </div>
        ) : isEmpty ? (
          <div className={styles.emptyState}>No tool executions in scope.</div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
};

// ---------------------------------------------------------------------------
// Tab
// ---------------------------------------------------------------------------

const ToolsTab: React.FC = () => {
  const styles = useStyles();
  const query = usePluginRows<ToolExecutionRow>("listToolExecutions");
  const allRows = rowsOf(query.data);
  const isMock = query.data?.isMock ?? false;
  const truncated = query.data?.truncated ?? false;
  const isLoading = query.isLoading || query.isPending;

  // Outcome slicer (cross-filters every visual - PBI parity).
  const [outcomeFilter, setOutcomeFilter] = useState<string>("all");
  const outcomeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      const o = (r.outcome ?? "").trim();
      if (o) set.add(o);
    }
    return ["all", ...Array.from(set).sort()];
  }, [allRows]);
  const rows = useMemo(() => {
    if (outcomeFilter === "all") return allRows;
    return allRows.filter((r) => r.outcome === outcomeFilter);
  }, [allRows, outcomeFilter]);

  // -----------------------------------------------------------------------
  // (1) Top 5 tools - horizontal bar by Tool. Sorted ascending so the
  // largest bar renders at the TOP of the chart (HorizontalBarChartWithAxis
  // plots the first array item at the bottom of the Y axis).
  // -----------------------------------------------------------------------
  const topToolsItems = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const key = r.toolName || r.componentId || "(unknown)";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .reverse()
      .map(([name, count]) => ({
        y: shortToolLabel(name),
        x: count,
        color: PBI_BLUE,
        legend: name,
      }));
  }, [rows]);

  // -----------------------------------------------------------------------
  // (2) Top 5 Failed Tool Execution Count - barChart, tooltip = Unique
  // Failure Messages for the tool.
  // -----------------------------------------------------------------------
  const topFailedToolsItems = useMemo(() => {
    const counts = new Map<string, number>();
    const messages = new Map<string, Set<string>>();
    for (const r of rows) {
      if (r.status !== "Failed") continue;
      const key = r.toolName || r.componentId || "(unknown)";
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const msg = r.failureMessage?.trim();
      if (msg) {
        let set = messages.get(key);
        if (!set) {
          set = new Set();
          messages.set(key, set);
        }
        set.add(msg);
      }
    }
    return Array.from(counts.entries())
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .reverse()
      .map(([name, count]) => {
        const msgs = Array.from(messages.get(name) ?? []);
        const tooltipText =
          msgs.length === 0
            ? name
            : `${name} - Unique failures: ${msgs.slice(0, 3).join(" | ")}${msgs.length > 3 ? ` (+${msgs.length - 3} more)` : ""}`;
        return {
          y: shortToolLabel(name),
          x: count,
          // PBI "Top failed tools" uses the same brand blue as the other
          // tool bars - the chart conveys the "failed" semantic through
          // its title alone, not through color.
          color: PBI_BLUE,
          // legend appears in the bar callout - we use it to surface
          // the "Unique Failure Messages" tooltip from PBI.
          legend: tooltipText,
        };
      });
  }, [rows]);

  // -----------------------------------------------------------------------
  // (3) Max Tool Duration Seconds - barChart by Tool Name, tooltip =
  // Agents for Tool (distinct agent names that invoked the tool).
  // -----------------------------------------------------------------------
  const maxDurationItems = useMemo(() => {
    const maxByTool = new Map<string, number>();
    const agentsByTool = new Map<string, Set<string>>();
    for (const r of rows) {
      if (r.executionTimeSeconds == null || isNaN(r.executionTimeSeconds)) continue;
      const key = r.toolName || r.componentId || "(unknown)";
      const prev = maxByTool.get(key) ?? -Infinity;
      if (r.executionTimeSeconds > prev) {
        maxByTool.set(key, r.executionTimeSeconds);
      }
      const ag = r.agent?.trim();
      if (ag) {
        let set = agentsByTool.get(key);
        if (!set) {
          set = new Set();
          agentsByTool.set(key, set);
        }
        set.add(ag);
      }
    }
    return Array.from(maxByTool.entries())
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .reverse()
      .map(([name, secs]) => {
        const ags = Array.from(agentsByTool.get(name) ?? []);
        const tooltipText =
          ags.length === 0
            ? name
            : `${name} - Agents: ${ags.slice(0, 3).join(", ")}${ags.length > 3 ? ` (+${ags.length - 3} more)` : ""}`;
        return {
          y: shortToolLabel(name),
          x: Number(secs.toFixed(3)),
          color: PBI_BLUE,
          legend: tooltipText,
        };
      });
  }, [rows]);

  // -----------------------------------------------------------------------
  // (4) Agent x Status grouped bar - 3 series (Successful / Failed /
  // Incomplete Tool Execution Count). Matches PBI exactly.
  // -----------------------------------------------------------------------
  const STATUS_SERIES = useMemo(
    () => [
      { legend: "Succeeded", color: PBI_SUCCESS },
      { legend: "Failed", color: PBI_FAILED },
      { legend: "Incomplete", color: PBI_INCOMPLETE },
    ],
    [],
  );
  const agentStatusData = useMemo(() => {
    const map = new Map<
      string,
      { Succeeded: number; Failed: number; Incomplete: number }
    >();
    for (const r of rows) {
      const agent = r.agent?.trim() || "\u2014";
      let row = map.get(agent);
      if (!row) {
        row = { Succeeded: 0, Failed: 0, Incomplete: 0 };
        map.set(agent, row);
      }
      // PBI counts Succeeded as "Succeeded" and treats Skipped as
      // Incomplete - same convention as cat_transcriptmetrics.
      if (r.status === "Succeeded") row.Succeeded += 1;
      else if (r.status === "Failed") row.Failed += 1;
      else row.Incomplete += 1;
    }
    return Array.from(map.entries())
      .sort(
        ([, a], [, b]) =>
          b.Succeeded + b.Failed + b.Incomplete -
          (a.Succeeded + a.Failed + a.Incomplete),
      )
      .slice(0, 10)
      .map(([name, vals]) => ({
        // Full agent name - the custom stacked-bar component renders the
        // label above the bar (not on a Y axis), so we don't need to
        // pre-truncate to fit a narrow gutter.
        name,
        values: {
          Succeeded: vals.Succeeded,
          Failed: vals.Failed,
          Incomplete: vals.Incomplete,
        },
      }));
  }, [rows]);

  // -----------------------------------------------------------------------
  // (5) 5-level pivot - Tool Name -> Status -> Agent -> Conv ID -> KPI URL
  // -----------------------------------------------------------------------
  const { tools: pivotTools, grandTotal: pivotGrand } = useMemo(
    () => aggregatePivot(rows),
    [rows],
  );
  // Composite-key expansion map.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = useCallback((key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  // -----------------------------------------------------------------------
  // (6) Tool failures over time - LINE chart with real Date X-axis so the
  // chart auto-formats month-year ticks (PBI parity). Each point is
  // a UTC day-bucketed count of failed tool executions.
  // -----------------------------------------------------------------------
  const failedByDateSeries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (r.status !== "Failed") continue;
      const dRaw = r.conversationDate;
      if (!dRaw) continue;
      const d = new Date(dRaw);
      if (isNaN(d.getTime())) continue;
      // Truncate to YYYY-MM-DD so all executions on the same day bucket.
      const key = d.toISOString().slice(0, 10);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const points = Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, count]) => ({
        x: new Date(day + "T00:00:00Z"),
        y: count,
      }));
    if (points.length === 0) return [];
    return [
      {
        legend: "Failed tool executions",
        color: PBI_BLUE,
        data: points,
      },
    ];
  }, [rows]);

  return (
    <div>
      <PluginPendingBanner isMock={isMock} truncated={truncated} />

      {/* Outcome slicer - cross-filters everything below */}
      <div className={styles.slicerRow}>
        <Select
          className={styles.outcomeSelect}
          size="small"
          aria-label="Filter by outcome"
          value={outcomeFilter}
          onChange={(_, d) => setOutcomeFilter(d.value)}
        >
          {outcomeOptions.map((o) => (
            <option key={o} value={o}>
              {o === "all" ? "All outcomes" : o}
            </option>
          ))}
        </Select>
      </div>

      {/* Row 1 - Top 5 tools (left) + Top failed tools (right) */}
      <div className={styles.chartRow}>
        <ChartCard
          title="Top 5 tools"
          tooltip="The 5 most-used tools, actions, MCP server endpoints or generative reasoning steps across conversations in scope."
          isLoading={isLoading}
        >
          <FluentHorizontalBarChart
            chartTitle="Top 5 tools"
            items={topToolsItems}
            hideLegend
            height={260}
          />
        </ChartCard>

        <ChartCard
          title="Top failed tools"
          tooltip="The 5 tools with the most failed executions. Hover a bar to see the distinct failure messages."
          isLoading={isLoading}
        >
          <FluentHorizontalBarChart
            chartTitle="Top failed tools"
            items={topFailedToolsItems}
            hideLegend
            height={260}
          />
        </ChartCard>
      </div>

      {/* Row 2 - Slowest tools (left) + Agent execution health (right) */}
      <div className={styles.chartRow}>
        <ChartCard
          title="Slowest tools"
          tooltip="Longest single execution of each tool, in seconds. Hover a bar to see which agents used that tool."
          isLoading={isLoading}
        >
          <FluentHorizontalBarChart
            chartTitle="Slowest tools"
            items={maxDurationItems}
            hideLegend
            height={260}
          />
        </ChartCard>

        <ChartCard
          title="Agent execution health"
          tooltip="Tool executions per agent, split by status: Succeeded, Failed and Incomplete (includes Skipped)."
          isLoading={isLoading}
        >
          <FluentHorizontalStackedBarChart
            chartTitle="Agent execution health"
            rows={agentStatusData}
            series={STATUS_SERIES}
            barHeight={14}
          />
        </ChartCard>
      </div>

      {/* Row 3 - 5-level pivot table */}
      <div className={styles.fullRow}>
        <PivotCard
          title="Tool execution details"
          tooltip="Tool executions by tool. Expand a tool to drill into status, agent, conversation and KPI URL. Failure messages appear on the last level. The value column is the number of executions."
          isLoading={isLoading}
          isEmpty={!isLoading && pivotTools.length === 0}
        >
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={mergeClasses(styles.th, styles.thFirst)} scope="col">
                  Tool &middot; Status &middot; Agent &middot; Conversation &middot; KPI URL
                </th>
                <th className={styles.th} scope="col">Tool Execution Count</th>
              </tr>
            </thead>
            <tbody>
              {pivotTools.map((t) => {
                const k1 = `t::${t.toolName}`;
                const o1 = !!expanded[k1];
                return (
                  <React.Fragment key={k1}>
                    <tr className={styles.rowParent}>
                      <td className={mergeClasses(styles.td, styles.tdLabel)}>
                        <PivotExpandButton
                          expanded={o1}
                          label={t.toolName}
                          onClick={() => toggle(k1)}
                        />
                        {t.toolName}
                        {t.failureMessage ? (
                          <span className={styles.failureMsgInline}>
                            Failure: {t.failureMessage}
                          </span>
                        ) : null}
                      </td>
                      <td className={styles.td}>{t.count.toLocaleString()}</td>
                    </tr>
                    {o1
                      ? t.statuses.map((s, si) => {
                          const k2 = `s::${t.toolName}|${s.status}`;
                          const o2 = !!expanded[k2];
                          return (
                            <React.Fragment key={`${k1}-${si}`}>
                              <tr>
                                <td
                                  className={mergeClasses(
                                    styles.td,
                                    styles.tdLabel,
                                    styles.tdLabelL2,
                                  )}
                                >
                                  <PivotExpandButton
                                    expanded={o2}
                                    label={s.status}
                                    onClick={() => toggle(k2)}
                                  />
                                  {s.status}
                                </td>
                                <td className={styles.td}>
                                  {s.count.toLocaleString()}
                                </td>
                              </tr>
                              {o2
                                ? s.agents.map((a, ai) => {
                                    const k3 = `a::${t.toolName}|${s.status}|${a.agent}`;
                                    const o3 = !!expanded[k3];
                                    return (
                                      <React.Fragment key={`${k2}-${ai}`}>
                                        <tr>
                                          <td
                                            className={mergeClasses(
                                              styles.td,
                                              styles.tdLabel,
                                              styles.tdLabelL3,
                                            )}
                                          >
                                            <PivotExpandButton
                                              expanded={o3}
                                              label={a.agent}
                                              onClick={() => toggle(k3)}
                                            />
                                            {a.agent}
                                          </td>
                                          <td className={styles.td}>
                                            {a.count.toLocaleString()}
                                          </td>
                                        </tr>
                                        {o3
                                          ? a.conversations.map((c, ci) => {
                                              const k4 = `c::${t.toolName}|${s.status}|${a.agent}|${c.conversationId}`;
                                              const o4 = !!expanded[k4];
                                              return (
                                                <React.Fragment
                                                  key={`${k3}-${ci}`}
                                                >
                                                  <tr>
                                                    <td
                                                      className={mergeClasses(
                                                        styles.td,
                                                        styles.tdLabel,
                                                        styles.tdLabelL4,
                                                      )}
                                                    >
                                                      <PivotExpandButton
                                                        expanded={o4}
                                                        label={c.conversationId}
                                                        onClick={() => toggle(k4)}
                                                      />
                                                      <Tooltip
                                                        content={c.conversationId}
                                                        relationship="description"
                                                        withArrow
                                                      >
                                                        <span
                                                          className={
                                                            styles.convIdMono
                                                          }
                                                        >
                                                          {c.conversationId}
                                                        </span>
                                                      </Tooltip>
                                                    </td>
                                                    <td className={styles.td}>
                                                      {c.count.toLocaleString()}
                                                    </td>
                                                  </tr>
                                                  {o4
                                                    ? c.kpiUrls.map(
                                                        (leaf, li) => (
                                                          <tr
                                                            key={`${k4}-${li}`}
                                                          >
                                                            <td
                                                              className={mergeClasses(
                                                                styles.td,
                                                                styles.tdLabel,
                                                                styles.tdLabelL5,
                                                              )}
                                                            >
                                                              <span
                                                                className={
                                                                  styles.expandSpacer
                                                                }
                                                                aria-hidden
                                                              />
                                                              {leaf.kpiUrl &&
                                                              leaf.kpiUrl !==
                                                                "\u2014" ? (
                                                                <KpiUrlLink
                                                                  href={leaf.kpiUrl}
                                                                  ariaLabel="Open KPI record"
                                                                />
                                                              ) : (
                                                                "\u2014"
                                                              )}
                                                              {leaf.failureMessage ? (
                                                                <span
                                                                  className={
                                                                    styles.failureMsgInline
                                                                  }
                                                                >
                                                                  Failure:{" "}
                                                                  {
                                                                    leaf.failureMessage
                                                                  }
                                                                </span>
                                                              ) : null}
                                                            </td>
                                                            <td
                                                              className={
                                                                styles.td
                                                              }
                                                            >
                                                              {leaf.count.toLocaleString()}
                                                            </td>
                                                          </tr>
                                                        ),
                                                      )
                                                    : null}
                                                </React.Fragment>
                                              );
                                            })
                                          : null}
                                      </React.Fragment>
                                    );
                                  })
                                : null}
                            </React.Fragment>
                          );
                        })
                      : null}
                  </React.Fragment>
                );
              })}
              <tr className={styles.totalRow}>
                <td
                  className={mergeClasses(
                    styles.td,
                    styles.tdLabel,
                    styles.totalCell,
                  )}
                >
                  <span className={styles.expandSpacer} aria-hidden />
                  Total
                </td>
                <td className={mergeClasses(styles.td, styles.totalCell)}>
                  {pivotGrand.toLocaleString()}
                </td>
              </tr>
            </tbody>
          </table>
        </PivotCard>
      </div>

      {/* Row 4 - tool failures over time (line chart) */}
      <div className={styles.fullRow}>
        <ChartCard
          title="Tool failures over time"
          tooltip="Failed tool executions per day. Helps spot a connector that started failing on a specific day."
          isLoading={isLoading}
        >
          <FluentLineChart
            chartTitle="Tool failures over time"
            series={failedByDateSeries}
            height={240}
            strokeWidth={2}
          />
        </ChartCard>
      </div>
    </div>
  );
};

export default ToolsTab;
