/**
 * FallbackTab - Unrecognized utterances + Status pie + Outcome slicer
 * (PBI parity).
 *
 * Layout matches the PBI Fallback page:
 *   • left  — wide table of Unrecognized utterances (Utterance / URL /
 *     Date / Triggered Knowledge / Status / Used AI Knowledge / Outcome).
 *   • right — "Unrecognized utterances status" pie chart, colored per
 *     status with the exact palette used by the PBI report, and an
 *     Outcome slicer that cross-filters every visual on the page (matching
 *     the PBI slicer at position 865,511 under the Status pie).
 */

import React, { useMemo, useState } from "react";
import { makeStyles, tokens, Select } from "@fluentui/react-components";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import type { UnrecognizedUtteranceRow } from "../../contracts/types";
import { CHART_PALETTE } from "../../contracts/types";
import ChartCard from "../ChartCard";
import FluentDonutChart from "../charts/FluentDonutChart";
import SimpleDataGrid from "../SimpleDataGrid";
import type { SimpleGridColumn } from "../SimpleDataGrid";
import PluginPendingBanner from "../PluginPendingBanner";
import KpiUrlLink from "../KpiUrlLink";

const useStyles = makeStyles({
  row: {
    // Table is twice as wide as the Status chart on desktop, matching
    // the PBI Fallback page layout (the table dominates the visual
    // budget; the pie is a secondary aggregate).
    display: "grid",
    gridTemplateColumns: "2fr 1fr",
    gap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
    alignItems: "stretch",
    "@media (max-width: 900px)": { gridTemplateColumns: "1fr" },
  },
  // Right column stack: Status pie on top, Outcome slicer underneath.
  // Mirrors the PBI Fallback page where the slicer sits directly below
  // the status pie in the same vertical band.
  rightCol: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
  },
  outcomeSelect: { minWidth: "160px", width: "100%" },
});

// Status → palette-slot map for the Fallback page pie. Every color is
// sourced from the mandatory Fluent-UI-v9 chart palette
// (`docs/fluent-ui-v9/Controls/Chart.md`) so the chart never emits a
// hex literal outside the 10-slot set. Slot choices keep semantic
// meaning where possible (success-y → green, error-y → orange, etc.):
//   answered                       → slot 5  green   (#13A10E) — success
//   fallback / noanswer            → slot 10 gold    (#AE8C00) — caution
//   systemerror                    → slot 7  orange  (#CA5010) — error
//   throttled                      → slot 2  magenta (#E3008C) — severe
//   nosearchresults                → slot 3  teal    (#2AA0A4) — neutral
//   filteredbyopenai               → slot 9  purple  (#B146C2) — policy
//   filteredbyhighcontentmoderation→ slot 4  lavender(#9373C0) — policy
//   answernotfoundinsearchresults  → slot 6  blue    (#3A96DD) — info
//   notexecuted                    → slot 1  indigo  (#637CEF) — info
//   emptyquestion                  → slot 8  olive   (#57811B) — info
//   unhandled / escalated          → slot 7  orange  (#CA5010) — error
//   recovered                      → slot 5  green   (#13A10E) — success
const STATUS_COLOR_MAP: Record<string, string> = {
  // Canonical PBI buckets.
  answered: CHART_PALETTE[4],
  fallback: CHART_PALETTE[9],
  noanswer: CHART_PALETTE[9],
  systemerror: CHART_PALETTE[6],
  throttled: CHART_PALETTE[1],
  nosearchresults: CHART_PALETTE[2],
  filteredbyopenai: CHART_PALETTE[8],
  filteredbyhighcontentmoderation: CHART_PALETTE[3],
  answernotfoundinsearchresults: CHART_PALETTE[5],
  // Additional buckets surfaced by the plugin payload.
  notexecuted: CHART_PALETTE[0],
  emptyquestion: CHART_PALETTE[7],
  // Legacy buckets retained for back-compat with older plugin emits.
  unhandled: CHART_PALETTE[6],
  recovered: CHART_PALETTE[4],
  escalated: CHART_PALETTE[6],
};

function colorForStatus(status: string): string {
  const key = status.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return STATUS_COLOR_MAP[key] ?? CHART_PALETTE[0];
}

const FallbackTab: React.FC = () => {
  const styles = useStyles();
  const query = usePluginRows<UnrecognizedUtteranceRow>("listUnrecognizedUtterances");
  const allRows = rowsOf(query.data);
  const isMock = query.data?.isMock ?? false;
  const truncated = query.data?.truncated ?? false;
  const isLoading = query.isLoading || query.isPending;
  const [outcomeFilter, setOutcomeFilter] = useState<string>("all");

  // Outcome dropdown options — derived from the FULL set of rows so the
  // filter list stays stable even after the user narrows by outcome
  // (otherwise selecting an outcome would shrink the dropdown to just
  // that one option and the user couldn't get back to "all").
  const outcomeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      const o = (r.outcome ?? "").trim();
      if (o) set.add(o);
    }
    return ["all", ...Array.from(set).sort()];
  }, [allRows]);

  // Cross-filter EVERY visual on the page (table + pie) by the selected
  // outcome, exactly like the PBI slicer reshapes both the unrecognized-
  // utterance table and the status pie chart when an outcome is picked.
  const rows = useMemo(() => {
    if (outcomeFilter === "all") return allRows;
    return allRows.filter((r) => r.outcome === outcomeFilter);
  }, [allRows, outcomeFilter]);

  const statusItems = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of rows) {
      const status = r.status?.trim() || "Unknown";
      counts[status] = (counts[status] ?? 0) + 1;
    }
    // Sort descending by count so the legend reads largest → smallest,
    // matching the PBI pie chart's default sort.
    return Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .map(([legend, data]) => ({
        legend,
        data,
        color: colorForStatus(legend),
      }));
  }, [rows]);

  const columns = useMemo<SimpleGridColumn<UnrecognizedUtteranceRow>[]>(
    () => [
      // Column order and labels mirror the PBI Fallback table 1:1:
      // Unrecognized Utterance | KPI URL | Start Time (UTC) |
      // Used Generative Answer | Status | Used AI Knowledge | Outcome.
      { key: "utterance", label: "Unrecognized Utterance", width: "300px", minWidth: "220px", render: (r) => r.utterance || "\u2014", searchValue: (r) => r.utterance },
      {
        key: "kpiUrl",
        label: "KPI URL",
        width: "72px",
        render: (r) => <KpiUrlLink href={r.kpiUrl} ariaLabel="Open KPI record" />,
        searchValue: () => "",
        sortable: false,
      },
      { key: "startTimeUtc", label: "Start Time (UTC)", width: "170px", render: (r) => new Date(r.startTimeUtc).toLocaleString(), searchValue: (r) => r.startTimeUtc },
      { key: "usedGenerativeAnswer", label: "Used Generative Answer", width: "170px", render: (r) => (r.usedGenerativeAnswer ? "TRUE" : "FALSE"), searchValue: (r) => String(r.usedGenerativeAnswer) },
      { key: "status", label: "Status", width: "150px", render: (r) => r.status || "\u2014", searchValue: (r) => r.status },
      { key: "usedAiKnowledge", label: "Used AI Knowledge", width: "160px", render: (r) => (r.usedAiKnowledge ? "TRUE" : "FALSE"), searchValue: (r) => String(r.usedAiKnowledge) },
      { key: "outcome", label: "Outcome", width: "130px", render: (r) => r.outcome || "\u2014", searchValue: (r) => r.outcome },
    ],
    []
  );

  // PBI's Fallback tableEx surfaces a row-scope hover tooltip that lists
  // every column's value at once (the screenshot the user shared shows
  // PBI's "(Blank)" rendering for null cells). Mirror that PBI behavior
  // here so hovering any cell in our table shows the whole row's
  // context, with blanks rendered as an em-dash (never the literal
  // string "(Blank)" -- our app convention is em-dash for nulls).
  const EM_DASH = "\u2014";
  const rowTitle = useMemo(
    () => (r: UnrecognizedUtteranceRow) => {
      const url = r.kpiUrl && r.kpiUrl.trim() ? r.kpiUrl : EM_DASH;
      const date = r.startTimeUtc
        ? new Date(r.startTimeUtc).toLocaleString()
        : EM_DASH;
      const utterance = r.utterance && r.utterance.trim() ? r.utterance : EM_DASH;
      const status = r.status && r.status.trim() ? r.status : EM_DASH;
      const outcome = r.outcome && r.outcome.trim() ? r.outcome : EM_DASH;
      // Use the same compact "Label  Value" two-column layout PBI uses,
      // delimited by `\n` so the browser's native tooltip renders one
      // field per line.
      return [
        `Unrecognized Utterance  ${utterance}`,
        `KPI URL                 ${url}`,
        `Start Time (UTC)        ${date}`,
        `Used Generative Answer  ${r.usedGenerativeAnswer ? "TRUE" : "FALSE"}`,
        `Status                  ${status}`,
        `Used AI Knowledge       ${r.usedAiKnowledge ? "TRUE" : "FALSE"}`,
        `Outcome                 ${outcome}`,
      ].join("\n");
    },
    []
  );

  return (
    <div>
      <PluginPendingBanner isMock={isMock} truncated={truncated} />
      <div className={styles.row}>
        <SimpleDataGrid<UnrecognizedUtteranceRow>
          title="Unrecognized utterances leading to conversational boosting and / or fallback"
          tooltip="Every utterance the agent could not match to a topic, along with the resulting status and conversation outcome. Hover any cell to see the full row context."
          columns={columns}
          data={rows}
          rowKey={(r, i) => `${r.sessionId}-${i}`}
          searchPlaceholder="Search utterances..."
          isLoading={isLoading}
          rowTitle={rowTitle}
        />
        <div className={styles.rightCol}>
          <ChartCard
            title="Unrecognized utterances status"
            tooltip="How unrecognized utterances were handled: Answered, Fallback, Filtered by Open AI, Filtered by High Content Moderation, No Search Results, Answer not Found in Search Results, SystemError or Throttled."
            isLoading={isLoading}
          >
            <FluentDonutChart chartTitle="Unrecognized utterances status" items={statusItems} />
          </ChartCard>
          <ChartCard
            title="Outcome"
            tooltip="Filter every chart and table on this tab by conversation outcome."
          >
            <Select
              className={styles.outcomeSelect}
              size="small"
              aria-label="Filter by outcome"
              value={outcomeFilter}
              onChange={(_, d) => setOutcomeFilter(d.value)}
            >
              {outcomeOptions.map((o) => (
                <option key={o} value={o}>{o === "all" ? "All outcomes" : o}</option>
              ))}
            </Select>
          </ChartCard>
        </div>
      </div>
    </div>
  );
};

export default FallbackTab;
