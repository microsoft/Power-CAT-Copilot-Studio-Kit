/**
 * SummaryTab - Mirrors the PBI Summary page layout:
 *
 *   Row 0: Autonomous KPI band — three cards (Autonomous Run, Successful
 *          runs %, Average duration) sourced from cat_copilotkpis rows
 *          where cat_channelid = "pva-autonomous". Each card carries
 *          a per-day sparkline matching PBI's multiRowCard + areaChart
 *          pairing. (Average duration cannot be computed from
 *          cat_copilotkpis alone — it requires session-level start /
 *          end timestamps from cat_sessionsdetails — so we render "—" with
 *          an explanatory tooltip until a session-details plugin endpoint
 *          is wired.)
 *
 *   Row 1: Users by date (line chart - distinct cat_userid per day).
 *   Row 2: Outcome trend (100% stacked column: Resolution/Escalation/Abandon).
 *   Row 3: Components performance table + Tracked variables table.
 */

import React, { useMemo } from "react";
import { makeStyles, tokens, Caption1 } from "@fluentui/react-components";
import { useFilterContext } from "../../context/FilterContext";
import { useConversationKpis } from "../../hooks/useConversationKpis";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import { CHART_COLORS } from "../../contracts/types";
import type {
  ComponentsPerformanceRow,
  TrackedVariableRow,
} from "../../contracts/types";
import { formatCompact, formatDurationSeconds, formatRate } from "../../utils/formatting";
import { parseSessionDetailsForRow } from "../../services/copilotKpiParsers";
import ChartCard from "../ChartCard";
import KpiCard from "../KpiCard";
import FluentLineChart from "../charts/FluentLineChart";
import FluentVerticalStackedBarChart from "../charts/FluentVerticalStackedBarChart";
import SimpleDataGrid from "../SimpleDataGrid";
import type { SimpleGridColumn } from "../SimpleDataGrid";
import PluginPendingBanner from "../PluginPendingBanner";
import KpiUrlLink from "../KpiUrlLink";

const useStyles = makeStyles({
  row: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
    "@media (max-width: 900px)": { gridTemplateColumns: "1fr" },
  },
  // "Autonomous agents" group — PBI wraps the three Runs/Successful/
  // Average duration cards in a labelled rectangle on the Summary page.
  // We mirror that here with a small section title above a 3-col grid
  // so the visual hierarchy reads identically to the published report.
  autonomousSection: {
    marginBottom: tokens.spacingVerticalM,
  },
  autonomousHeader: {
    color: tokens.colorNeutralForeground2,
    marginBottom: tokens.spacingVerticalXS,
  },
  autonomousRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: tokens.spacingHorizontalM,
    "@media (max-width: 900px)": { gridTemplateColumns: "1fr" },
  },
});

const SummaryTab: React.FC = () => {
  const styles = useStyles();
  const filters = useFilterContext();
  const { aggregates, rows: transcriptRows, isLoading } = useConversationKpis(filters);
  const componentsQuery = usePluginRows<ComponentsPerformanceRow>("listComponentsPerformance");
  const trackedVarsQuery = usePluginRows<TrackedVariableRow>("listTrackedVariables");

  // -----------------------------------------------------------------------
  // Autonomous KPIs (PBI Summary page additions)
  // -----------------------------------------------------------------------
  //
  // The legacy report's measures are:
  //   * [Autonomous Run]   = DISTINCTCOUNT('Conversation KPIs'[Conversation KPI ID])
  //                          filtered to Channel ID = "pva-autonomous".
  //   * [Successful runs]  = DISTINCTCOUNT(Conversation KPI ID
  //                            WHERE last-session.OutcomeReason
  //                                  NOT CONTAINSSTRING "error")
  //                          / [Autonomous Run]
  //     (CONTAINSSTRING("noerror","error") is TRUE in
  //      DAX, so "noerror" is excluded by PBI's measure. Blank rows pass
  //      because CONTAINSSTRING(BLANK, "error") = FALSE/BLANK, which is
  //      falsy under NOT.)
  //   * [Average duration] = AVERAGEX(last-session rows of pva-autonomous
  //                            conversations, DATEDIFF(Start, End, SECOND))
  //
  // All three measures depend on the per-session detail rows stored in
  // `cat_sessionsdetails` (one JSON record per session per conversation).
  // PBI marks the LAST session of each conversation with the
  // `Is Last Session Detail` calc'd column — the row in the array whose
  // Outcome AND Engagement are both populated and whose Index is highest.
  // We replicate that in `parseSessionDetails` so the per-row "last
  // session" math here lands on exactly the same set of rows PBI does.
  const autonomous = useMemo(() => {
    const perDay = new Map<
      string,
      { total: number; successful: number; durationSum: number; durationCount: number }
    >();
    let totalConvs = 0;
    let totalSuccessful = 0;
    let durationSum = 0;
    let durationCount = 0;
    for (const r of transcriptRows) {
      const ch = (r.cat_channelid ?? "").trim().toLowerCase();
      if (ch !== "pva-autonomous") continue;
      const dateKey = (r.cat_conversationdate ?? "").slice(0, 10);
      if (!dateKey) continue;

      const sessions = parseSessionDetailsForRow(r, r.cat_sessionsdetails);
      const lastSession = sessions.find((s) => s.isLastSessionDetail) ?? null;

      // Successful run — mirrors the legacy report's `Successful runs`
      // DAX measure. The DAX is:
      //
      //   VAR SuccessfulRunCount = CALCULATE(
      //     DISTINCTCOUNT('Conversation KPIs'[Conversation KPI ID]),
      //     FILTER('Conversation KPIs', Channel = "pva-autonomous"),
      //     FILTER('Session Details',
      //       VAR Engagement   = LOWER(TRIM(COALESCE([Engagement], "")))
      //       VAR Outcome      = LOWER(TRIM(COALESCE([Outcome], "")))
      //       VAR Reason       = LOWER(TRIM(COALESCE([Outcome Reason], "")))
      //       VAR Implied      = LOWER(TRIM(COALESCE([Implied Success], ""))) = "true"
      //       VAR IsUNN        = Engagement="unengaged" && Outcome="none" && Reason="noerror"
      //       VAR IsSuccess    = Reason<>"" && (NOT CONTAINSSTRING(Reason,"error") || Reason="noerror")
      //       RETURN [Is Last Session Detail]=TRUE && (Implied || (NOT(IsUNN) && IsSuccess))
      //     )
      //   )
      //   RETURN DIVIDE(SuccessfulRunCount, [Autonomous Run]) + 0
      //
      // Key implications vs my earlier approximations:
      //   - Default is NOT successful (DISTINCTCOUNT with no qualifying
      //     Session Details row returns 0 — conversations with zero
      //     session details fall OUT of the success count).
      //   - Blank OutcomeReason is NOT a success (requires Implied
      //     Success = "true" to flip).
      //   - `NoError` literally is a success UNLESS the row is also
      //     Engagement="unengaged" AND Outcome="none" (the
      //     IsUnengagedNoErrorNone sentinel that marks a session that
      //     never really started).
      //   - `AgentTransferFromQuestionMaxAttempts` IS a success (the
      //     reason does not contain "error"; no MaxAttempts special-
      //     casing exists in the DAX).
      //   - Any other reason containing "error" (UserError, AgentError,
      //     SystemError, …) is NOT a success.
      let successful = 0;
      if (lastSession) {
        const engagement = (lastSession.engagement ?? "").trim().toLowerCase();
        const outcomeRawLc = (lastSession.outcomeRaw ?? "").trim().toLowerCase();
        const reason = (lastSession.outcomeReason ?? "").trim().toLowerCase();
        const impliedSuccess =
          (lastSession.impliedSuccess ?? "").trim().toLowerCase() === "true";
        const isUnengagedNoErrorNone =
          engagement === "unengaged" &&
          outcomeRawLc === "none" &&
          reason === "noerror";
        const isSuccessfulOutcomeReason =
          reason !== "" &&
          (!reason.includes("error") || reason === "noerror");
        if (
          impliedSuccess ||
          (!isUnengagedNoErrorNone && isSuccessfulOutcomeReason)
        ) {
          successful = 1;
        }
      }

      // Per-PBI duration: DATEDIFF(Start, End, SECOND) on the last
      // session, only when both timestamps are populated.
      let convDurationSum = 0;
      let convDurationCount = 0;
      if (lastSession && lastSession.startTime && lastSession.endTime) {
        const startMs = Date.parse(lastSession.startTime);
        const endMs = Date.parse(lastSession.endTime);
        if (
          Number.isFinite(startMs) &&
          Number.isFinite(endMs) &&
          endMs >= startMs
        ) {
          const seconds = Math.round((endMs - startMs) / 1000);
          convDurationSum += seconds;
          convDurationCount += 1;
        }
      }

      totalConvs += 1;
      totalSuccessful += successful;
      durationSum += convDurationSum;
      durationCount += convDurationCount;

      const existing = perDay.get(dateKey);
      if (existing) {
        existing.total += 1;
        existing.successful += successful;
        existing.durationSum += convDurationSum;
        existing.durationCount += convDurationCount;
      } else {
        perDay.set(dateKey, {
          total: 1,
          successful,
          durationSum: convDurationSum,
          durationCount: convDurationCount,
        });
      }
    }
    const sortedDays = Array.from(perDay.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    const autonomousRunSeries = sortedDays.map(([date, v]) => ({
      date,
      value: v.total,
    }));
    const successfulRunsSeries = sortedDays.map(([date, v]) => ({
      date,
      value: v.total > 0 ? v.successful / v.total : 0,
    }));
    // Per-day average duration sparkline matches the KPI card numerator
    // formula (sum / count). Days with no measurable durations render
    // as 0 — KpiCard's area chart treats them as gaps in the trend.
    const avgDurationSeries = sortedDays.map(([date, v]) => ({
      date,
      value: v.durationCount > 0 ? v.durationSum / v.durationCount : 0,
    }));

    const autonomousRun = totalConvs;
    const successfulRate = totalConvs > 0 ? totalSuccessful / totalConvs : 0;
    const averageDuration = durationCount > 0 ? durationSum / durationCount : NaN;
    return {
      autonomousRun,
      successfulRate,
      averageDuration,
      autonomousRunSeries,
      successfulRunsSeries,
      avgDurationSeries,
    };
  }, [transcriptRows]);

  // Users by date — DISTINCTCOUNT(AAD Object ID) per day, sourced from the
  // same per-day buckets the sidebar Users KPI is computed from
  // (cat_copilotkpis metadata fetch via useConversationKpis). That avoids a
  // second full-SELECT pass through the table and guarantees the chart
  // line totals to the same number as the Users KPI card.
  const usersSeries = useMemo(() => {
    return [
      {
        legend: "Users",
        color: CHART_COLORS.brand,
        data: aggregates.series.map((p) => ({
          x: new Date(p.date),
          y: p.users,
        })),
      },
    ];
  }, [aggregates.series]);

  // Outcome trend — 100% stacked column chart matching the PBI "Session
  // outcomes over time" visual. Each bar is one date; segments are
  // Abandoned / Escalated / Resolved counts (past-tense labels per PBI),
  // normalised at render time to fill 0–100%. We CAP the bar count at
  // MAX_OUTCOME_BUCKETS so the X-axis never collapses into an unreadable
  // blur on long ranges (e.g. Last 365 days). When the raw daily series
  // exceeds the cap, adjacent days are bucketed together and the bucket
  // label spans the date range it covers.
  //
  // X-axis: bucket NAMES are real `Date` objects (not pre-formatted
  // strings) so the underlying chart auto-picks a date-scale axis. That
  // makes `xAxisTickCount` actually thin the labels (string-typed axes
  // are categorical and render every label), and lets us format ticks
  // as "Mar 2025" via the `dateAxisFormatter` — a 1:1 match for the PBI
  // dashboard's ~2-month-gap month-year x-axis.
  const outcomeData = useMemo(() => {
    const MAX_OUTCOME_BUCKETS = 52; // ~weekly buckets across a 365-day range
    const series = aggregates.series;
    if (series.length === 0) return [];

    // The aggregator already exposes per-day Resolved/Escalated/Abandoned
    // COUNTS on each series point (engagedCount/resolvedCount/etc.). Use
    // those directly — do NOT multiply session counts by per-conversation
    // rates, because the per-conversation rate denominator is
    // Conversations, not Sessions, so `sessions × rate` over-estimates by
    // (sessions / conversations) which is typically ~1 but can drift on
    // multi-session conversations.
    const toCounts = (p: (typeof series)[number]) => ({
      Resolved: p.resolvedCount,
      Escalated: p.escalatedCount,
      Abandoned: p.abandonedCount,
    });

    // 1:1 daily case - just format. The bar `total` is the sum of the
    // three rounded segment counts so the tooltip's "Engaged Sessions"
    // line agrees with the visible bar — matches PBI's measure where
    // Engaged Sessions = Resolved + Escalated + Abandoned.
    if (series.length <= MAX_OUTCOME_BUCKETS) {
      return series.map((p) => {
        const c = toCounts(p);
        const resolved = Math.round(c.Resolved);
        const escalated = Math.round(c.Escalated);
        const abandoned = Math.round(c.Abandoned);
        return {
          name: new Date(p.date),
          values: {
            Resolved: resolved,
            Escalated: escalated,
            Abandoned: abandoned,
          },
          total: resolved + escalated + abandoned,
        };
      });
    }

    // Bucket adjacent days into ~MAX_OUTCOME_BUCKETS groups.
    const bucketSize = Math.ceil(series.length / MAX_OUTCOME_BUCKETS);
    const buckets: { name: Date; values: Record<string, number>; total: number }[] = [];
    for (let i = 0; i < series.length; i += bucketSize) {
      const slice = series.slice(i, i + bucketSize);
      let resolved = 0;
      let escalated = 0;
      let abandoned = 0;
      for (const p of slice) {
        const c = toCounts(p);
        resolved += c.Resolved;
        escalated += c.Escalated;
        abandoned += c.Abandoned;
      }
      const r = Math.round(resolved);
      const e = Math.round(escalated);
      const a = Math.round(abandoned);
      buckets.push({
        name: new Date(slice[0].date),
        values: {
          Resolved: r,
          Escalated: e,
          Abandoned: a,
        },
        total: r + e + a,
      });
    }
    return buckets;
  }, [aggregates.series]);

  // PBI "Session outcomes over time" legend order is Abandoned, Escalated,
  // Resolved. Colors are sourced from the mandatory Fluent-UI-v9 chart
  // palette (`docs/fluent-ui-v9/Controls/Chart.md`) via CHART_COLORS so
  // every series in this feature stays inside the approved 10-slot set.
  const outcomeSeries = useMemo(
    () => [
      { legend: "Abandoned", color: CHART_COLORS.abandoned },
      { legend: "Escalated", color: CHART_COLORS.escalated },
      { legend: "Resolved", color: CHART_COLORS.resolved },
    ],
    []
  );

  // Components table columns (PBI calls this "Resolution rate drivers" by Topic;
  // the runtime telemetry routes topics through the traversed-components feed,
  // so each "component name" is effectively a topic).
  const componentsCols = useMemo<SimpleGridColumn<ComponentsPerformanceRow>[]>(
    () => [
      {
        key: "componentName",
        label: "Topic",
        width: "240px",
        minWidth: "180px",
        // PBI parity: the Resolution Rate Drivers visual surfaces
        // empty Components.Name as the literal "(blank)" label.
        render: (r) => (r.componentName ? r.componentName : "(blank)"),
        searchValue: (r) => (r.componentName ? r.componentName : "(blank)"),
      },
      { key: "sessions", label: "Sessions", width: "86px", alignment: "end", render: (r) => formatCompact(r.sessions), searchValue: (r) => String(r.sessions) },
      { key: "resolutionRate", label: "Resolution rate", width: "126px", alignment: "end", render: (r) => formatRate(r.resolutionRate), searchValue: (r) => String(r.resolutionRate) },
      { key: "escalationRate", label: "Escalation rate", width: "126px", alignment: "end", render: (r) => formatRate(r.escalationRate), searchValue: (r) => String(r.escalationRate) },
      { key: "csat", label: "CSAT", width: "76px", alignment: "end", render: (r) => r.csat.toFixed(2), searchValue: (r) => String(r.csat) },
    ],
    []
  );

  // Tracked variables table columns
  const trackedVarsCols = useMemo<SimpleGridColumn<TrackedVariableRow>[]>(
    () => [
      { key: "conversationId", label: "Conversation ID", width: "160px", render: (r) => r.conversationId, searchValue: (r) => r.conversationId },
      {
        key: "kpiUrl",
        label: "KPI URL",
        width: "72px",
        render: (r) => <KpiUrlLink href={r.kpiUrl} ariaLabel="Open KPI record" />,
        searchValue: () => "",
        sortable: false,
      },
      { key: "name", label: "Variable", width: "190px", render: (r) => r.name, searchValue: (r) => r.name },
      { key: "value", label: "Value", width: "260px", render: (r) => r.value, searchValue: (r) => r.value },
    ],
    []
  );

  if (isLoading && aggregates.series.length === 0) {
    // First-load gate: nothing in the cache yet, so the top KPI sidebar
    // (rendered by the parent) and per-section loaders are the only signal
    // the user gets. Skip the full-page spinner so each section shows its
    // own inline loader instead — matches the per-section loader UX the
    // user asked for.
  }

  const componentsRows = rowsOf(componentsQuery.data);
  const componentsIsMock = componentsQuery.data?.isMock ?? false;
  const componentsLoading = componentsQuery.isLoading || componentsQuery.isPending;
  const trackedVarsRows = rowsOf(trackedVarsQuery.data);
  const trackedVarsIsMock = trackedVarsQuery.data?.isMock ?? false;
  const trackedVarsLoading = trackedVarsQuery.isLoading || trackedVarsQuery.isPending;
  const usersByDateLoading = isLoading && aggregates.series.length === 0;
  const outcomeLoading = isLoading && aggregates.series.length === 0;
  const truncated =
    (componentsQuery.data?.truncated ?? false) ||
    (trackedVarsQuery.data?.truncated ?? false);

  return (
    <div>
      {/* Autonomous KPI band (PBI parity: 3 multiRowCards + matching
          sparkline trends, scoped to cat_channelid = "pva-autonomous").
          The PBI Summary page wraps these three cards under a small
          "Autonomous agents" header — we render the same caption so the
          visual grouping reads the same as the published report. */}
      <div className={styles.autonomousSection}>
        <Caption1 block className={styles.autonomousHeader}>
          Autonomous agents
        </Caption1>
        <div className={styles.autonomousRow}>
        <KpiCard
          label="Runs"
          value={formatCompact(autonomous.autonomousRun)}
          series={autonomous.autonomousRunSeries}
          tooltip={
            "Number of autonomous agent runs (conversations on the pva-autonomous channel) in scope."
          }
          loading={isLoading && transcriptRows.length === 0}
        />
        <KpiCard
          label="Successful"
          value={formatRate(autonomous.successfulRate)}
          series={autonomous.successfulRunsSeries}
          variant={
            autonomous.successfulRate >= 0.7
              ? "positive"
              : autonomous.successfulRate >= 0.4
                ? "warning"
                : "negative"
          }
          tooltip={
            "Share of autonomous runs whose last session ended without an error."
          }
          loading={isLoading && transcriptRows.length === 0}
        />
        <KpiCard
          label="Average duration"
          value={formatDurationSeconds(autonomous.averageDuration)}
          series={autonomous.avgDurationSeries}
          tooltip={
            "Average duration of an autonomous run, measured from the start to the end of its last session."
          }
          loading={isLoading && transcriptRows.length === 0}
        />
        </div>
      </div>

      <div className={styles.row}>
        <ChartCard
          title="Users by date"
          tooltip="Number of distinct users per day in the selected range."
          isLoading={usersByDateLoading}
        >
          <FluentLineChart chartTitle="Users by date" series={usersSeries} />
        </ChartCard>

        <ChartCard
          title="Session outcomes over time"
          tooltip="Each day's share of sessions that were abandoned, escalated or resolved."
          isLoading={outcomeLoading}
        >
          <FluentVerticalStackedBarChart
            chartTitle="Session outcomes over time"
            data={outcomeData}
            series={outcomeSeries}
            normalize="percent"
            xAxisTickCount={4}
            yAxisTickCount={2}
            dateAxisFormatter={(d) =>
              d.toLocaleString("en-US", { month: "short", year: "numeric" })
            }
            totalLabel="Engaged Sessions"
          />
        </ChartCard>
      </div>

      <PluginPendingBanner isMock={componentsIsMock || trackedVarsIsMock} truncated={truncated} />

      <div className={styles.row}>
        <SimpleDataGrid<ComponentsPerformanceRow>
          title="Resolution rate drivers"
          tooltip="Per-topic session volume and outcome rates. Highest-traffic topics show first."
          columns={componentsCols}
          data={componentsRows}
          rowKey={(r, i) => `${r.componentName}-${i}`}
          searchPlaceholder="Search topics..."
          isLoading={componentsLoading}
        />
        <SimpleDataGrid<TrackedVariableRow>
          title="Tracked variables"
          tooltip="Variable values captured during each conversation, for the selected date range and agent."
          columns={trackedVarsCols}
          data={trackedVarsRows}
          rowKey={(r, i) => `${r.conversationId}-${r.name}-${i}`}
          searchPlaceholder="Search variables..."
          isLoading={trackedVarsLoading}
          emptyMessage="No tracked variables in the selected date range."
        />
      </div>
    </div>
  );
};

export default SummaryTab;
