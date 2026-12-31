/**
 * FeedbackTab - Reaction pie + Outcome-rate pie + Like/Dislike trend
 *   column chart + feedback detail table.
 *
 * Visual parity with the legacy report's Feedback page:
 *   - "Reaction"       pieChart on Feedback.Feedback Reaction × CountNonNull(Session ID)
 *                      (PBI suppresses the "None" slice — it only shows
 *                      Like vs Dislike, with the rest folded into the chart
 *                      area, so we drop it here too).
 *   - "By outcome"     pieChart on Abandon / Resolution / Escalation rates
 *   - "Reaction trend" 100% stacked columns of each day's Like / Dislike
 *                      share on a date axis spanning the selected range.
 *   - tableEx          9 columns matching PBI exactly
 */

import React, { useMemo } from "react";
import { makeStyles, tokens } from "@fluentui/react-components";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import { useFilterContext } from "../../context/FilterContext";
import { useConversationKpis } from "../../hooks/useConversationKpis";
import type { FeedbackRow } from "../../contracts/types";
import { CHART_COLORS, CHART_PALETTE } from "../../contracts/types";
import ChartCard from "../ChartCard";
import PbiStylePieChart from "../charts/PbiStylePieChart";
import FluentVerticalStackedBarChart from "../charts/FluentVerticalStackedBarChart";
import type {
  StackedBarDatum,
  StackedBarSeries,
} from "../charts/FluentVerticalStackedBarChart";
import SimpleDataGrid from "../SimpleDataGrid";
import type { SimpleGridColumn } from "../SimpleDataGrid";
import PluginPendingBanner from "../PluginPendingBanner";
import KpiUrlLink from "../KpiUrlLink";

/**
 * Feedback colors: the PBI report's hues (Like / Abandon blue, Resolution
 * green, Dislike / Escalation orange) taken from the mandatory chart palette
 * (docs/fluent-ui-v9/Controls/Chart.md).
 */
const FEEDBACK_COLORS = {
  like: CHART_PALETTE[5], // #3A96DD blue
  dislike: CHART_PALETTE[6], // #CA5010 orange
  abandon: CHART_PALETTE[5], // #3A96DD blue
  resolution: CHART_PALETTE[4], // #13A10E green
  escalation: CHART_PALETTE[6], // #CA5010 orange
} as const;

/** Local calendar-day key (YYYY-MM-DD). */
function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const useStyles = makeStyles({
  rowThree: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
    "@media (max-width: 1100px)": { gridTemplateColumns: "1fr 1fr" },
    "@media (max-width: 700px)": { gridTemplateColumns: "1fr" },
  },
});

/**
 * PBI Feedback table date format: "2026-01-05 15:12" (ISO date + 24h
 * time, no seconds). We format manually to avoid locale variance.
 */
function formatPbiFeedbackDate(iso: string): string {
  if (!iso) return "\u2014";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const FeedbackTab: React.FC = () => {
  const styles = useStyles();
  const query = usePluginRows<FeedbackRow>("listFeedback");
  const rows = rowsOf(query.data);
  const isMock = query.data?.isMock ?? false;
  const truncated = query.data?.truncated ?? false;
  const isLoading = query.isLoading || query.isPending;

  // The "Feedback by outcome" pie projects the same 3 session-rate
  // measures the KPI sidebar surfaces (Resolution / Escalation / Abandon
  // Rate). Those are computed from cat_transcriptmetrics, NOT from a
  // categorical count of feedback rows by outcome — that distinction is
  // critical because the PBI report's `_Measures.By Outcome` pieChart
  // takes `_Measures.Resolution Rate`, `_Measures.Escalation Rate` and
  // `_Measures.Abandon Rate` directly as the three Y values. Counting feedback-row outcomes
  // overweights buckets like "Engaged" / "Unengaged" that the PBI pie
  // doesn't show at all.
  const filters = useFilterContext();
  const conversationKpisQuery = useConversationKpis(filters);
  const aggregates = conversationKpisQuery.aggregates;
  // The "Feedback by outcome" card consumes the same session-rate
  // aggregates as the KPI sidebar — NOT the per-row feedback table — so
  // its loading state must follow useConversationKpis, not the
  // listFeedback plugin query (which can stay pending for much longer
  // when the Dataverse plugin times out). Pinning the outcome card's
  // spinner to the slower listFeedback query would mask the chart
  // indefinitely even though the data it actually needs is already on
  // hand.
  const outcomeLoading = conversationKpisQuery.isLoading;

  // PBI's "Reaction" pieChart binds Category=`Feedback.Feedback Reaction`
  // with NO visual-level filter on the Feedback page. That means every
  // distinct reaction value actually
  // present in the dataset becomes a slice - Like, Dislike, and any
  // "None" / comment-only feedback the conversation pipeline emits.
  // Building the slice list dynamically from the data (rather than
  // hardcoding to Like + Dislike) keeps us honest with whatever the
  // listFeedback plugin returns and matches the PBI visual exactly.
  const reactionItems = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of rows) {
      const key = (r.reaction || "None").toString();
      counts[key] = (counts[key] ?? 0) + 1;
    }
    // Canonical legend order: Like, Dislike, then any other categories
    // in encounter order. Mirrors PBI's default sortBy=Category Asc with
    // Like/Dislike pinned first so the visual is stable across data slices.
    const ordered: { legend: string; data: number; color: string }[] = [];
    const REACTION_COLORS: Record<string, string> = {
      Like: FEEDBACK_COLORS.like,
      Dislike: FEEDBACK_COLORS.dislike,
      None: CHART_COLORS.neutral,
    };
    for (const k of ["Like", "Dislike"]) {
      if (counts[k]) {
        ordered.push({ legend: k, data: counts[k], color: REACTION_COLORS[k] });
        delete counts[k];
      }
    }
    for (const [k, v] of Object.entries(counts)) {
      if (v > 0) {
        ordered.push({
          legend: k,
          data: v,
          color: REACTION_COLORS[k] ?? CHART_COLORS.neutral,
        });
      }
    }
    return ordered;
  }, [rows]);

  // PBI's "Feedback by Outcome" pieChart projects 3 measure rates
  // (Resolution Rate / Escalation Rate / Abandon Rate) as separate Y
  // values — those become the slices, colored per the PBI dataPoint
  // selectors. The published Power BI report renders those slices in the
  // canonical semantic palette (Abandon = blue, Resolution = green,
  // Escalation = orange), labelled as "<Name> <Percent>%" with the legend
  // sorted descending by share-of-total. We mirror that here verbatim by
  // pulling the same rate measures the KPI sidebar uses (see
  // useConversationKpis → aggregates.{resolutionRate,escalationRate,
  // abandonRate}). Those measures aggregate cat_transcriptmetrics over
  // the current filter scope using PBI's exact safeDiv formula.
  //
  // We multiply each rate by 100 so the pie segment data lives in 0-100
  // space (the donut chart sums data values to compute share-of-total,
  // so as long as all three slices use the same unit the proportions
  // are correct). A 0-rate scope (no transcript metrics in range) is
  // surfaced as an explicit "no data" message rather than an empty pie.
  const outcomeItems = useMemo(() => {
    // PBI labels each slice with the rate itself ("Abandon 14.55%"), not
    // its share of the three slices, so `data` holds the rate in percent.
    const slices: { legend: string; data: number; color: string }[] = [];
    const resolution = aggregates.resolutionRate * 100;
    const escalation = aggregates.escalationRate * 100;
    const abandon = aggregates.abandonRate * 100;
    if (resolution > 0) {
      slices.push({ legend: "Resolution", data: resolution, color: FEEDBACK_COLORS.resolution });
    }
    if (escalation > 0) {
      slices.push({ legend: "Escalation", data: escalation, color: FEEDBACK_COLORS.escalation });
    }
    if (abandon > 0) {
      slices.push({ legend: "Abandon", data: abandon, color: FEEDBACK_COLORS.abandon });
    }
    // PBI sorts slices descending by value.
    return slices.sort((a, b) => b.data - a.data);
  }, [aggregates.resolutionRate, aggregates.escalationRate, aggregates.abandonRate]);

  // "Feedback reaction over time": PBI plots each day's Like / Dislike share
  // (0-100%) on a continuous date axis spanning the selected range, so gaps
  // between feedback days and the year are visible. Days are stacked to
  // 100%; the selected range's first and last days are added as empty
  // points so the axis covers the whole range, not just days with feedback.
  const selectedRange = useMemo(() => filters.getDateFilter(), [filters]);
  const trendData = useMemo<StackedBarDatum[]>(() => {
    const dayMap = new Map<string, { Like: number; Dislike: number }>();
    for (const r of rows) {
      if (r.reaction !== "Like" && r.reaction !== "Dislike") continue;
      const d = new Date(r.startTimeUtc);
      if (Number.isNaN(d.getTime())) continue;
      const key = dayKey(d);
      const cur = dayMap.get(key) ?? { Like: 0, Dislike: 0 };
      cur[r.reaction] += 1;
      dayMap.set(key, cur);
    }
    if (dayMap.size === 0) return [];
    for (const edge of [selectedRange.startDate, selectedRange.endDate]) {
      const key = dayKey(edge);
      if (!dayMap.has(key)) dayMap.set(key, { Like: 0, Dislike: 0 });
    }
    return Array.from(dayMap.keys())
      .sort()
      .map((k) => {
        const counts = dayMap.get(k)!;
        const [y, m, d] = k.split("-").map(Number);
        return {
          name: new Date(y, m - 1, d),
          values: { Like: counts.Like, Dislike: counts.Dislike },
          total: counts.Like + counts.Dislike,
        } satisfies StackedBarDatum;
      });
  }, [rows, selectedRange]);

  const trendSeries = useMemo<StackedBarSeries[]>(
    () => [
      { legend: "Like", color: FEEDBACK_COLORS.like },
      { legend: "Dislike", color: FEEDBACK_COLORS.dislike },
    ],
    []
  );

  const columns = useMemo<SimpleGridColumn<FeedbackRow>[]>(
    () => [
      {
        key: "conversationId",
        label: "Conversation ID",
        width: "170px",
        render: (r) => r.conversationId || "\u2014",
        searchValue: (r) => r.conversationId,
      },
      { key: "userMessage", label: "User Message", width: "260px", minWidth: "200px", render: (r) => r.userMessage, searchValue: (r) => r.userMessage },
      { key: "agentMessage", label: "Agent Message", width: "280px", minWidth: "200px", render: (r) => r.agentMessage, searchValue: (r) => r.agentMessage },
      {
        key: "kpiUrl",
        label: "URL",
        width: "64px",
        render: (r) => <KpiUrlLink href={r.kpiUrl} ariaLabel="Open conversation" />,
        searchValue: () => "",
        sortable: false,
      },
      {
        key: "startTimeUtc",
        label: "Date",
        width: "150px",
        render: (r) => formatPbiFeedbackDate(r.startTimeUtc),
        searchValue: (r) => r.startTimeUtc,
      },
      {
        key: "reaction",
        label: "Reaction",
        width: "90px",
        render: (r) => r.reactionEmoji ?? "\u2014",
        searchValue: (r) => r.reaction,
      },
      { key: "feedbackText", label: "Feedback Text", width: "260px", minWidth: "200px", render: (r) => r.feedbackText ?? "\u2014", searchValue: (r) => r.feedbackText ?? "" },
      { key: "outcome", label: "Outcome", width: "130px", render: (r) => r.outcome || "\u2014", searchValue: (r) => r.outcome },
      { key: "agent", label: "Agent", width: "200px", render: (r) => r.agent, searchValue: (r) => r.agent },
    ],
    []
  );

  return (
    <div>
      <PluginPendingBanner isMock={isMock} truncated={truncated} />
      <div className={styles.rowThree}>
        <ChartCard title="Reaction" tooltip="Like vs. Dislike share of feedback received in this scope." isLoading={isLoading}>
          <PbiStylePieChart
            ariaLabel="Feedback reaction"
            items={reactionItems}
            formatLabel={(it, pct) => `${it.legend}\n${it.data.toLocaleString()} (${pct.toFixed(2)}%)`}
          />
        </ChartCard>
        <ChartCard title="Feedback by outcome" tooltip="Resolution, escalation and abandon rates for conversations in this scope." isLoading={outcomeLoading}>
          {outcomeItems.length > 0 ? (
            <PbiStylePieChart
              ariaLabel="Feedback by outcome"
              items={outcomeItems}
              formatLabel={(it) => `${it.legend}\n${it.data.toFixed(2)}%`}
            />
          ) : (
            <div style={{ color: tokens.colorNeutralForeground3, padding: tokens.spacingVerticalL, textAlign: "center" }}>
              No outcome data in this scope.
            </div>
          )}
        </ChartCard>
        <ChartCard title="Feedback reaction over time" tooltip="Each day's Like and Dislike share of reactions across the selected date range." isLoading={isLoading}>
          {trendData.length > 0 ? (
            <FluentVerticalStackedBarChart
              chartTitle="Feedback reaction over time"
              data={trendData}
              series={trendSeries}
              normalize="percent"
              barWidth={4}
              xAxisTickCount={4}
              yAxisTickCount={3}
              dateAxisFormatter={(d) =>
                d.toLocaleString("en-US", { month: "short", year: "numeric" })
              }
              totalLabel="Reactions"
            />
          ) : (
            <div style={{ color: tokens.colorNeutralForeground3, padding: tokens.spacingVerticalL, textAlign: "center" }}>
              No like/dislike reactions in this scope.
            </div>
          )}
        </ChartCard>
      </div>
      <SimpleDataGrid<FeedbackRow>
        title="Feedback details"
        tooltip="Session-level feedback summary by reaction, outcome, and key details."
        columns={columns}
        data={rows}
        rowKey={(r, i) => `${r.conversationId}-${i}`}
        searchPlaceholder="Search feedback..."
        isLoading={isLoading}
        initialSortColumn="startTimeUtc"
        initialSortDir="desc"
      />
    </div>
  );
};

export default FeedbackTab;
