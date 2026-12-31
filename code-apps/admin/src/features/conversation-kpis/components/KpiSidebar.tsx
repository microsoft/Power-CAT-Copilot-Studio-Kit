/**
 * KpiSidebar - The persistent 9-KPI row shown across every tab.
 *
 * Pulls aggregates + per-day series from useConversationKpis and renders
 * 9 KpiCards (Conversations · Sessions · Turns · Users · CSAT ·
 * Engagement · Resolution · Escalation · Abandon).
 */

import React, { useMemo } from "react";
import { makeStyles, tokens } from "@fluentui/react-components";
import { useFilterContext } from "../context/FilterContext";
import { useConversationKpis } from "../hooks/useConversationKpis";
import { formatCompact, formatNumber, formatRate, formatCsat } from "../utils/formatting";
import KpiCard from "./KpiCard";

const useStyles = makeStyles({
  row: {
    display: "grid",
    gridTemplateColumns: "repeat(9, minmax(0, 1fr))",
    gap: tokens.spacingHorizontalS,
    marginBottom: tokens.spacingVerticalM,
    // Grid items must be allowed to shrink, or cards overflow and overlap.
    "& > *": { minWidth: 0 },
    // Non-overlapping ranges: Griffel sorts media queries as strings, so
    // overlapping max-width rules would apply in the wrong order.
    // docs/fluent-ui-v9/Layouts/Responsive.md: 1-2 columns on tablet
    // portrait, a single column on phones.
    "@media (min-width: 701px) and (max-width: 1200px)": {
      gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
    },
    "@media (min-width: 640px) and (max-width: 700px)": {
      gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    },
    "@media (min-width: 480px) and (max-width: 639px)": {
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
    "@media (max-width: 479px)": {
      gridTemplateColumns: "minmax(0, 1fr)",
    },
  },
});

const KpiSidebar: React.FC = () => {
  const styles = useStyles();
  const filters = useFilterContext();
  const { aggregates, isLoading } = useConversationKpis(filters);

  const series = useMemo(() => aggregates.series, [aggregates.series]);

  return (
    <div className={styles.row}>
      <KpiCard
        label="Conversations"
        value={formatNumber(aggregates.conversations)}
        series={series.map((p) => ({ date: p.date, value: p.conversations }))}
        loading={isLoading}
        tooltip="Number of conversations in the selected date range and agent filter."
      />
      <KpiCard
        label="Sessions"
        value={formatNumber(aggregates.sessions)}
        series={series.map((p) => ({ date: p.date, value: p.sessions }))}
        loading={isLoading}
        tooltip="Number of distinct sessions across the conversations in scope. A conversation can contain more than one session."
      />
      <KpiCard
        label="Average turns"
        value={formatCompact(aggregates.turns)}
        series={series.map((p) => ({ date: p.date, value: p.turns }))}
        loading={isLoading}
        tooltip="Average number of user-agent turns per conversation in scope."
      />
      <KpiCard
        label="Users"
        value={formatNumber(aggregates.users)}
        series={series.map((p) => ({ date: p.date, value: p.users }))}
        loading={isLoading}
        tooltip="Number of distinct users who had at least one conversation in scope."
      />
      <KpiCard
        label="Average CSAT"
        value={formatCsat(aggregates.csat, aggregates.csatHasData)}
        // Sparkline plots the daily count of CSAT respondents (not the
        // average score). On most days respondents is 0, which keeps the
        // spark visually consistent with the "—" / low-score headline.
        series={series.map((p) => ({ date: p.date, value: p.csatRespondents }))}
        loading={isLoading}
        variant="positive"
        tooltip="Average customer satisfaction (CSAT) score, on a 1–5 scale, across conversations that received a CSAT response."
      />
      <KpiCard
        label="Engagement rate"
        value={formatRate(aggregates.engagementRate)}
        // Plot the daily engaged-session COUNT, not the per-day rate. With
        // sparse traffic the per-day rate can hit 100% on a day with a
        // single engaged session even though the window rate is ~0.0%,
        // which makes the spark look noisy. Counts behave consistently
        // with the Conversations/Sessions/Turns sparks.
        series={series.map((p) => ({ date: p.date, value: p.engagedCount }))}
        loading={isLoading}
        variant="positive"
        tooltip="Share of sessions in scope where the user engaged with the agent."
      />
      <KpiCard
        label="Resolution rate"
        value={formatRate(aggregates.resolutionRate)}
        series={series.map((p) => ({ date: p.date, value: p.resolvedCount }))}
        loading={isLoading}
        variant="positive"
        tooltip="Share of sessions in scope with a Resolved outcome."
      />
      <KpiCard
        label="Escalation rate"
        value={formatRate(aggregates.escalationRate)}
        series={series.map((p) => ({ date: p.date, value: p.escalatedCount }))}
        loading={isLoading}
        variant="warning"
        tooltip="Share of sessions in scope that were escalated (handed off)."
      />
      <KpiCard
        label="Abandon rate"
        value={formatRate(aggregates.abandonRate)}
        series={series.map((p) => ({ date: p.date, value: p.abandonedCount }))}
        loading={isLoading}
        variant="negative"
        tooltip="Share of sessions in scope that the user abandoned."
      />
    </div>
  );
};

export default React.memo(KpiSidebar);
