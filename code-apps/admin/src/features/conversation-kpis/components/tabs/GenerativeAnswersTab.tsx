/**
 * GenerativeAnswersTab - Mirrors the PBI "Generative Answers" page:
 *
 *   - tableEx (left, full width)     — per-answer rows
 *   - treemap (right, small)         — Group=`Used AI Knowledge` (Yes/No),
 *                                      Values=count of sessions
 *   - slicer  (right, below treemap) — Outcome filter
 *
 * The treemap is a 2-box split (Yes/No) showing how often the agent
 * consulted the AI knowledge base. Box area = session count. The
 * outcome filter narrows ALL of the tab's data including the treemap,
 * matching the way the PBI slicer cross-filters every visual on the
 * page.
 */

import React, { useMemo, useState } from "react";
import { makeStyles, tokens, Select, Body1, Body1Strong } from "@fluentui/react-components";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import type { GenerativeAnswerRow } from "../../contracts/types";
import { CHART_COLORS } from "../../contracts/types";
import ChartCard from "../ChartCard";
import FluentTreemap from "../charts/FluentTreemap";
import SimpleDataGrid from "../SimpleDataGrid";
import type { SimpleGridColumn } from "../SimpleDataGrid";
import PluginPendingBanner from "../PluginPendingBanner";

const useStyles = makeStyles({
  // PBI layout: huge table on the left, narrow treemap+slicer column on
  // the right. 3-to-1 grid mirrors the 1061-px / 188-px split.
  row: {
    display: "grid",
    gridTemplateColumns: "3fr 1fr",
    gap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
    "@media (max-width: 1100px)": { gridTemplateColumns: "1fr" },
  },
  outcomeSelect: { minWidth: "160px" },
  emptyChart: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    minHeight: "180px",
    color: tokens.colorNeutralForeground3,
    textAlign: "center",
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
  },
});

const GenerativeAnswersTab: React.FC = () => {
  const styles = useStyles();
  const query = usePluginRows<GenerativeAnswerRow>("listGenerativeAnswers");
  const allRows = rowsOf(query.data);
  const isMock = query.data?.isMock ?? false;
  const truncated = query.data?.truncated ?? false;
  const isLoading = query.isLoading || query.isPending;
  const [outcomeFilter, setOutcomeFilter] = useState<string>("all");

  const rows = useMemo(() => {
    if (outcomeFilter === "all") return allRows;
    return allRows.filter((r) => r.outcome === outcomeFilter);
  }, [allRows, outcomeFilter]);

  // Outcome dropdown options — sourced from the FULL set of rows (not
  // the currently filtered slice) so the user can always return to
  // "all" without clearing first. Drop blank outcomes here: PBI's
  // Session Details.Outcome slicer surfaces only the values present in
  // the joined Session Details table, and a blank/null outcome is
  // never one of them. Mirrors the PBI Generative Answers page slicer.
  const outcomeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      const o = (r.outcome ?? "").trim();
      if (o) set.add(o);
    }
    return ["all", ...Array.from(set).sort()];
  }, [allRows]);

  // PBI binding: Group=`Generative Answers.Used AI Knowledge`,
  // Values=`Generative Answers.Session ID`. The treemap is just 2 boxes
  // (Yes / No) sized by session count. Use the outcome-filtered rows so
  // the slicer cross-filters the treemap, matching the PBI page where
  // selecting an outcome reshapes every visual.
  const treemapData = useMemo(() => {
    let yes = 0;
    let no = 0;
    for (const r of rows) {
      if (r.usedAiKnowledge) yes += 1;
      else no += 1;
    }
    const data: { name: string; value: number; color: string }[] = [];
    if (yes > 0) {
      data.push({
        name: "Used AI knowledge",
        value: yes,
        color: CHART_COLORS.resolved,
      });
    }
    if (no > 0) {
      data.push({
        name: "Did not use",
        value: no,
        color: CHART_COLORS.abandoned,
      });
    }
    return data;
  }, [rows]);

  const columns = useMemo<SimpleGridColumn<GenerativeAnswerRow>[]>(
    () => [
      { key: "userQuery", label: "User query", width: "300px", minWidth: "220px", render: (r) => r.userQuery, searchValue: (r) => r.userQuery },
      { key: "generatedAnswer", label: "Generated answer", width: "380px", minWidth: "260px", render: (r) => r.generatedAnswer, searchValue: (r) => r.generatedAnswer },
      { key: "usedAiKnowledge", label: "AI knowledge", width: "120px", render: (r) => (r.usedAiKnowledge ? "Yes" : "No"), searchValue: (r) => String(r.usedAiKnowledge) },
      { key: "startTimeUtc", label: "Time (UTC)", width: "170px", render: (r) => new Date(r.startTimeUtc).toLocaleString(), searchValue: (r) => r.startTimeUtc },
      { key: "outcome", label: "Outcome", width: "130px", render: (r) => r.outcome || "\u2014", searchValue: (r) => r.outcome },
    ],
    []
  );

  const outcomeToolbar = (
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
  );

  return (
    <div>
      <PluginPendingBanner isMock={isMock} truncated={truncated} />
      <div className={styles.row}>
        <SimpleDataGrid<GenerativeAnswerRow>
          title="Generative answers"
          tooltip="Free-text answers produced by the agent for each user query."
          columns={columns}
          data={rows}
          rowKey={(r, i) => `${r.sessionId}-${i}`}
          searchPlaceholder="Search answers..."
          toolbar={outcomeToolbar}
          isLoading={isLoading}
        />
        <ChartCard
          title="Used AI knowledge"
          tooltip="Share of generative answers that consulted the AI knowledge base. Box area = number of sessions."
          isLoading={isLoading}
        >
          {treemapData.length > 0 ? (
            <FluentTreemap data={treemapData} height={220} />
          ) : (
            <div className={styles.emptyChart}>
              <Body1Strong>No generative answers in this scope</Body1Strong>
              <Body1>
                {allRows.length === 0
                  ? "No generative answers were produced for the selected agent and date range."
                  : "The outcome filter excludes every answer in this scope."}
              </Body1>
            </div>
          )}
        </ChartCard>
      </div>
    </div>
  );
};

export default GenerativeAnswersTab;
