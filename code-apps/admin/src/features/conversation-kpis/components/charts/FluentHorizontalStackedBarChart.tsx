/**
 * FluentHorizontalStackedBarChart - Custom multi-row horizontal stacked
 * bar chart implemented with pure CSS / flexbox.
 *
 * Why not @fluentui/react-charting's HorizontalBarChart? The library
 * component is a part-to-whole ratio bar (one value vs total per row);
 * its AbsoluteScale variant positions each chartData[i] independently
 * relative to a shared max, so multi-series rendering ends up as
 * disconnected segments rather than a true stack. We want a real
 * horizontal stacked bar with N contiguous coloured segments per row,
 * sized in absolute scale across rows - so this component is built
 * from scratch.
 *
 * Layout per row:
 *   <agent name>                              <total>
 *   [ Succeeded || Failed | Incomplete ]   <- width proportional to
 *                                            row total / max(row totals)
 *
 * Tooltips on each segment surface "<series> on <row>: <value>".
 */

import React from "react";
import { makeStyles, tokens } from "@fluentui/react-components";

export interface StackedSeries {
  /** Legend label shown in the tooltip and legend strip. */
  legend: string;
  /** Bar segment fill colour (CSS colour). */
  color: string;
}

export interface StackedRow {
  /** Row label (e.g. agent name). Shown above the bar. */
  name: string;
  /** Map of legend -> count for each series in `series`. */
  values: Record<string, number>;
}

export interface FluentHorizontalStackedBarChartProps {
  chartTitle?: string;
  series: StackedSeries[];
  rows: StackedRow[];
  /** Bar thickness in pixels. Default 14. */
  barHeight?: number;
  /** Hide the legend strip below the chart. Default false. */
  hideLegend?: boolean;
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
  },
  rowsContainer: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
  },
  row: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  rowHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground1,
  },
  rowName: {
    fontWeight: tokens.fontWeightSemibold,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    minWidth: 0,
    paddingRight: tokens.spacingHorizontalM,
  },
  rowTotal: {
    color: tokens.colorNeutralForeground2,
    fontVariantNumeric: "tabular-nums",
  },
  // Track holds the bar; bar fills only `widthPct` of the track so that
  // bars in rows with smaller totals appear visually shorter (absolute
  // scale across rows, mirroring PBI's "Agent execution health" visual).
  barTrack: {
    width: "100%",
    backgroundColor: "transparent",
  },
  bar: {
    display: "flex",
    flexDirection: "row",
    borderRadius: "3px",
    overflow: "hidden",
    boxShadow: `inset 0 0 0 1px ${tokens.colorNeutralStroke2}`,
  },
  segment: {
    height: "100%",
    transition: "filter 120ms ease",
    cursor: "default",
    minWidth: "1px",
    ":hover": {
      filter: "brightness(1.06)",
    },
  },
  legendStrip: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalL,
    alignItems: "center",
    paddingTop: tokens.spacingVerticalXS,
  },
  legendItem: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  legendSwatch: {
    display: "inline-block",
    width: "10px",
    height: "10px",
    borderRadius: "2px",
  },
  empty: {
    padding: tokens.spacingVerticalL,
    textAlign: "center",
    color: tokens.colorNeutralForeground3,
  },
});

function rowTotal(row: StackedRow, series: StackedSeries[]): number {
  let t = 0;
  for (const s of series) t += row.values[s.legend] ?? 0;
  return t;
}

const FluentHorizontalStackedBarChart: React.FC<
  FluentHorizontalStackedBarChartProps
> = ({ chartTitle, series, rows, barHeight = 14, hideLegend = false }) => {
  const styles = useStyles();

  if (rows.length === 0) {
    return (
      <div className={styles.wrapper} role="figure" aria-label={chartTitle ?? "Stacked bar chart"}>
        <div className={styles.empty}>No data</div>
      </div>
    );
  }

  // Absolute-scale reference: longest row total across all rows. Used so
  // a row with total=20 visibly renders narrower than a row with
  // total=111, matching PBI's AbsoluteScale variant.
  const maxTotal = Math.max(
    1,
    ...rows.map((r) => rowTotal(r, series)),
  );

  return (
    <div
      className={styles.wrapper}
      role="figure"
      aria-label={chartTitle ?? "Stacked bar chart"}
    >
      <div className={styles.rowsContainer}>
        {rows.map((row) => {
          const total = rowTotal(row, series);
          const widthPct = total === 0 ? 0 : (total / maxTotal) * 100;
          return (
            <div key={row.name} className={styles.row}>
              <div className={styles.rowHeader}>
                <span className={styles.rowName} title={row.name}>
                  {row.name}
                </span>
                <span className={styles.rowTotal}>
                  {total.toLocaleString("en-US")}
                </span>
              </div>
              <div className={styles.barTrack}>
                <div
                  className={styles.bar}
                  style={{
                    width: `${widthPct}%`,
                    height: `${barHeight}px`,
                  }}
                  role="presentation"
                >
                  {series.map((s) => {
                    const val = row.values[s.legend] ?? 0;
                    if (val === 0 || total === 0) return null;
                    const pct = (val / total) * 100;
                    return (
                      <div
                        key={s.legend}
                        className={styles.segment}
                        style={{
                          width: `${pct}%`,
                          backgroundColor: s.color,
                        }}
                        title={`${s.legend} on ${row.name}: ${val.toLocaleString("en-US")}`}
                        role="img"
                        aria-label={`${s.legend} on ${row.name}: ${val.toLocaleString("en-US")}`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {!hideLegend ? (
        <div className={styles.legendStrip} role="list">
          {series.map((s) => (
            <span key={s.legend} className={styles.legendItem} role="listitem">
              <span
                className={styles.legendSwatch}
                style={{ backgroundColor: s.color }}
                aria-hidden
              />
              {s.legend}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default React.memo(FluentHorizontalStackedBarChart);
