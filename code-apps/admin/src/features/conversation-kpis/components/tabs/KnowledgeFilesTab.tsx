/**
 * KnowledgeFilesTab — PBI "Knowledge Files" page parity.
 *
 * Layout (top→bottom, left→right):
 *   Row 1 ─ LEFT  : Knowledge files inventory (3 mini stat cards)
 *                   + "Available but not cited" table directly below.
 *           RIGHT : Most cited files (Top 5 pie chart, full row height).
 *   Row 2 ─ Active vs cited files by agent (grouped column, full width).
 *
 * Visuals reproduced from the legacy report's Knowledge Files page:
 *   • `multiRowCard` with `_Measures.Available Knowledge Files`, `Active Knowledge Files`, `Cited Knowledge Files`
 *   • `pieChart` (`Knowledge Sources.Knowledge Source Name` × `_Measures.Top 5 Knowledge File Citations`)
 *   • table  (`Knowledge Sources.Knowledge Source Name` × `_Measures.Top Available Not Cited File Appearances`)
 *   • `columnChart` (`Conversation KPIs.Agent` × `_Measures.Active Knowledge Files` + `Cited Knowledge Files`)
 */

import React, { useMemo } from "react";
import {
  makeStyles, tokens, Card, CardHeader, Subtitle1, Subtitle2, Body1, Body1Strong, Caption1,
} from "@fluentui/react-components";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import type {
  KnowledgeSourceRow,
  ActiveKnowledgeByAgentRow,
} from "../../contracts/types";
import { CHART_PALETTE } from "../../contracts/types";
import ChartCard from "../ChartCard";
import PbiStylePieChart from "../charts/PbiStylePieChart";
import FluentGroupedBarChart from "../charts/FluentGroupedBarChart";
import SimpleDataGrid from "../SimpleDataGrid";
import type { SimpleGridColumn } from "../SimpleDataGrid";
import PluginPendingBanner from "../PluginPendingBanner";

// Palette for the Knowledge Files page. Every color is sourced from the
// mandatory Fluent-UI-v9 chart palette
// (`docs/fluent-ui-v9/Controls/Chart.md`) so this tab stays inside the
// approved 10-slot set:
//   • PIE_PALETTE = first 5 palette slots (categorical, slice order)
//   • SERIES_ACTIVE_COLOR = slot 6 (#3A96DD) — Active (lighter blue)
//   • SERIES_CITED_COLOR  = slot 5 (#13A10E) — Cited  (paired contrast)
const PIE_PALETTE = CHART_PALETTE.slice(0, 5);
const SERIES_ACTIVE_COLOR = CHART_PALETTE[5];
const SERIES_CITED_COLOR  = CHART_PALETTE[4];

const useStyles = makeStyles({
  // Row 1 ─ left column (cards stacked above the "not cited" table) +
  // right column (the Most-cited pie card). Both columns stretch to the
  // same row height so the pie card and the table card bottom-align.
  rowOne: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)",
    gap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
    alignItems: "stretch",
    "@media (max-width: 1100px)": { gridTemplateColumns: "1fr" },
  },
  // Left column inside Row 1: stat-cards on top, table below.
  rowOneLeft: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
    minWidth: 0,
  },
  // Row 2 ─ full-width Active-vs-cited grouped column chart.
  rowTwo: {
    marginBottom: tokens.spacingVerticalM,
  },
  // Outer "Knowledge files" container that hosts the three inline stat
  // cards. Matches the PBI card-strip layout where the heading sits above
  // a horizontal trio of Available / Active / Cited callouts.
  inventoryCard: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingVerticalM,
  },
  statRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: tokens.spacingHorizontalS,
    "@media (max-width: 700px)": { gridTemplateColumns: "1fr" },
  },
  statBox: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    padding: tokens.spacingVerticalS,
    borderRadius: tokens.borderRadiusMedium,
    minHeight: "120px",
  },
  // Per-card pastel backgrounds mirroring the PBI screenshot (soft gray /
  // mint / lilac). Foreground stays on neutralForeground1 for readability.
  statBoxAvailable: { backgroundColor: tokens.colorNeutralBackground3 },
  statBoxActive:    { backgroundColor: tokens.colorPaletteGreenBackground1 },
  statBoxCited:     { backgroundColor: tokens.colorBrandBackground2 },
  statLabel: { color: tokens.colorNeutralForeground1 },
  statValue: {
    fontSize: tokens.fontSizeHero700,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    lineHeight: tokens.lineHeightHero700,
  },
  statDescription: {
    color: tokens.colorNeutralForeground3,
  },
  emptyChart: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    minHeight: "220px",
    color: tokens.colorNeutralForeground3,
    textAlign: "center",
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
  },
  // Wrapper for the right-hand pie card. Flex-column container so the
  // inner ChartCard fills the cell height granted by the stretched grid
  // row, and the pie SVG inside scales up to match the (taller) left
  // column's table card — keeps the two cards bottom-aligned with no
  // blank tail on either side.
  pieCardCell: {
    alignSelf: "stretch",
    width: "100%",
    display: "flex",
    flexDirection: "column",
  },
});

/** Truncate long agent labels so the grouped column chart stays readable. */
function shortLabel(s: string, max = 18): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1) + "\u2026";
}

// PBI's three "Knowledge Files" measures (Available / Active / Cited) and
// both Knowledge-Files visuals ("Most cited files" pie + "Available but
// not cited" table) all restrict to Knowledge Source Type = "File".
// Topics, web sources, MCP tools, etc. are never counted here even when
// they appear in the underlying per-conversation events. Fallback when
// the plugin payload omits the explicit type field: a source name that
// ends in a recognised document extension is also accepted as a file.
const FILE_EXTENSION_FALLBACK_RE =
  /\.(pdf|docx?|md|markdown|txt|json|html?|csv|xlsx?|pptx?|xml|ya?ml|rtf|odt|ods|odp|epub|pages|numbers|key)$/i;
function isFileSource(s: KnowledgeSourceRow): boolean {
  const t = (s.knowledgeSourceType ?? "").toLowerCase();
  if (t === "file") return true;
  if (t) return false; // explicit non-file type (topic, web, …)
  return FILE_EXTENSION_FALLBACK_RE.test(s.knowledgeSourceName);
}

const KnowledgeFilesTab: React.FC = () => {
  const styles = useStyles();
  const sourcesQuery = usePluginRows<KnowledgeSourceRow>("listKnowledgeSources");
  const byAgentQuery = usePluginRows<ActiveKnowledgeByAgentRow>("listActiveKnowledgeByAgent");

  const isMock =
    (sourcesQuery.data?.isMock ?? false) ||
    (byAgentQuery.data?.isMock ?? false);
  const truncated =
    (sourcesQuery.data?.truncated ?? false) ||
    (byAgentQuery.data?.truncated ?? false);
  const sourcesLoading = sourcesQuery.isLoading || sourcesQuery.isPending;
  const byAgentLoading = byAgentQuery.isLoading || byAgentQuery.isPending;

  const sources = rowsOf(sourcesQuery.data);
  const byAgent = rowsOf(byAgentQuery.data);

  // PBI scope: every Knowledge-Files visual filters to Type = "File".
  const fileSources = useMemo(() => sources.filter(isFileSource), [sources]);

  // Top-5 cited files for the pie chart. Sources arrive pre-sorted by
  // citations desc from the service; we filter zero-citation rows so the
  // pie never shows phantom slices when nothing was cited. PBI's
  // "Most cited files" pie restricts to Knowledge Source Type = "File"
  // (already enforced by `fileSources`).
  const citationItems = useMemo(
    () =>
      fileSources
        .filter((s) => s.citations > 0)
        .slice(0, 5)
        .map((s, i) => ({
          legend: s.knowledgeSourceName,
          data: s.citations,
          color: PIE_PALETTE[i % PIE_PALETTE.length],
        })),
    [fileSources]
  );

  // Inventory cards. Mirrors PBI's three distinct-count measures over
  // the per-event source data:
  //   Available → DISTINCTCOUNT(file) WHERE Available = true
  //               (file surfaced as a possible source for at least one
  //                user query)
  //   Active    → DISTINCTCOUNT(file) WHERE Used      = true
  //               (agent actually looked at the file at least once)
  //   Cited     → DISTINCTCOUNT(file) WHERE Cited     = true
  //               (file explicitly appeared in the agent's citations
  //                at least once)
  // The three counts are independent — Cited is NOT enforced to be a
  // subset of Active, mirroring PBI's behaviour where the underlying
  // booleans on the source events are independent.
  const totals = useMemo(() => {
    let available = 0;
    let active = 0;
    let cited = 0;
    for (const r of fileSources) {
      if (r.availableAppearances > 0) available++;
      if (r.usedAppearances > 0) active++;
      if (r.citations > 0) cited++;
    }
    return { available, active, cited };
  }, [fileSources]);

  // "Available but not cited" — PBI's `Top Available Not Cited File
  // Appearances` measure counts events where the file was Available but
  // the conversation never cited it, EXCLUDING files that were cited in
  // any other conversation. Translation:
  //   Type = "File"  AND  citations across all conversations = 0
  //                  AND  notCitedAppearances > 0
  // We derive directly from `fileSources` (cross-conversation aggregate)
  // so the table can never show a file that also appears in the
  // "Most cited files" pie.
  type FileCount = { fileName: string; count: number };
  const notCitedAggregated = useMemo<FileCount[]>(() => {
    return fileSources
      .filter((s) => s.citations === 0 && s.notCitedAppearances > 0)
      .map((s) => ({
        fileName: s.knowledgeSourceName,
        count: s.notCitedAppearances,
      }))
      .sort(
        (a, b) =>
          b.count - a.count || a.fileName.localeCompare(b.fileName),
      );
  }, [fileSources]);

  const notCitedCols = useMemo<SimpleGridColumn<FileCount>[]>(
    () => [
      { key: "fileName", label: "File", width: "320px", minWidth: "220px", render: (r) => r.fileName, searchValue: (r) => r.fileName },
      { key: "count", label: "Count", width: "90px", alignment: "end", render: (r) => r.count.toLocaleString(), searchValue: (r) => String(r.count) },
    ],
    []
  );

  // Grouped column data: one group per agent with Active + Cited series.
  // Sort matches PBI (descending by Active Files). Long agent names get
  // truncated on the axis but the full name survives in the tooltip.
  const groupedData = useMemo(
    () =>
      byAgent.map((r) => ({
        name: shortLabel(r.agent),
        values: {
          "Active files": r.activeFiles,
          "Cited files": r.citedFiles,
        },
      })),
    [byAgent]
  );
  const groupedSeries = useMemo(
    () => [
      { legend: "Active files", color: SERIES_ACTIVE_COLOR },
      { legend: "Cited files",  color: SERIES_CITED_COLOR  },
    ],
    []
  );
  const hasGroupedData = groupedData.some(
    (d) => (d.values["Active files"] ?? 0) > 0 || (d.values["Cited files"] ?? 0) > 0,
  );

  return (
    <div>
      <PluginPendingBanner isMock={isMock} truncated={truncated} />

      <div className={styles.rowOne}>
        {/* ─── LEFT column: inventory cards stacked above the not-cited table ─── */}
        <div className={styles.rowOneLeft}>
          <Card appearance="filled" className={styles.inventoryCard}>
            <CardHeader header={<Subtitle1>Knowledge files</Subtitle1>} />
            <div className={styles.statRow}>
              <div className={`${styles.statBox} ${styles.statBoxAvailable}`}>
                <Body1Strong className={styles.statLabel}>Available</Body1Strong>
                <span className={styles.statValue}>
                  {totals.available.toLocaleString()}
                </span>
                <Caption1 className={styles.statDescription}>
                  Files surfaced as a possible source for the user's question.
                </Caption1>
              </div>
              <div className={`${styles.statBox} ${styles.statBoxActive}`}>
                <Body1Strong className={styles.statLabel}>Active</Body1Strong>
                <span className={styles.statValue}>
                  {totals.active.toLocaleString()}
                </span>
                <Caption1 className={styles.statDescription}>
                  Files the agent actually used or referenced while answering.
                </Caption1>
              </div>
              <div className={`${styles.statBox} ${styles.statBoxCited}`}>
                <Body1Strong className={styles.statLabel}>Cited</Body1Strong>
                <span className={styles.statValue}>
                  {totals.cited.toLocaleString()}
                </span>
                <Caption1 className={styles.statDescription}>
                  Files explicitly shown as citations in the agent's answer.
                </Caption1>
              </div>
            </div>
          </Card>

          {/* ─── Available but not cited (File | Count) ─────────────── */}
          <SimpleDataGrid<FileCount>
            title="Available but not cited"
            tooltip="Files available to the agent that were never cited in the selected scope."
            columns={notCitedCols}
            data={notCitedAggregated}
            rowKey={(r) => r.fileName}
            searchPlaceholder="Search files..."
            isLoading={sourcesLoading}
            initialSortColumn="count"
            initialSortDir="desc"            // Page size tuned so the table card's height matches the adjacent
            // "Most cited files" pie card (pie + leader-line labels ≈ 5 rows
            // + pagination). Keeps the two cards aligned at the bottom edge.
            pageSize={5}          />
        </div>

        {/* ─── RIGHT column: Most cited files (Top 5 by citation count) ─── */}
        <div className={styles.pieCardCell}>
          <ChartCard
            title="Most cited files"
            subtitle="Top 5 files by citation count"
            tooltip="Files the agent cited most often, sorted descending by citation count."
            isLoading={sourcesLoading}
            fillHeight
          >
            {citationItems.length > 0 ? (
              <PbiStylePieChart items={citationItems} />
            ) : (
              <div className={styles.emptyChart}>
                <Subtitle2>No citations in this date range</Subtitle2>
                <Body1>
                  {sources.length === 0
                    ? "No knowledge sources were active for the selected agent and date range."
                    : "The agent answered without quoting a configured knowledge file. See the \u201CAvailable but not cited\u201D table below."}
                </Body1>
              </div>
            )}
          </ChartCard>
        </div>
      </div>

      {/* ─── Row 2: Active vs cited files by agent (full-width grouped column) ─── */}
      <div className={styles.rowTwo}>
        <ChartCard
          title="Active vs cited files by agent"
          subtitle="Distinct files used or cited"
          tooltip="Per agent: how many distinct knowledge files were active (used) vs. cited (referenced in the answer)."
          isLoading={byAgentLoading}
        >
          {hasGroupedData ? (
            <FluentGroupedBarChart
              chartTitle="Active vs cited files by agent"
              data={groupedData}
              series={groupedSeries}
              height={300}
            />
          ) : (
            <div className={styles.emptyChart}>
              <Subtitle2>No active knowledge files</Subtitle2>
              <Body1>No agents in this scope have an active knowledge source.</Body1>
            </div>
          )}
        </ChartCard>
      </div>
    </div>
  );
};

export default KnowledgeFilesTab;
