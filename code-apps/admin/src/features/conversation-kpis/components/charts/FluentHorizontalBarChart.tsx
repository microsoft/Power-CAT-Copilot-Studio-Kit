/**
 * FluentHorizontalBarChart - Thin wrapper around @fluentui/react-charting
 * HorizontalBarChartWithAxis.
 *
 * Renders multi-row horizontal bars with category labels on the Y axis
 * and numeric values on the X axis. Used for "Top tools", "Top failed
 * tools" and "Slowest tools" Power-BI parity visuals where the category
 * label can be long and needs to read horizontally.
 *
 * The wrapper pins the rendered SVG to a fixed pixel height (same pattern
 * as FluentVerticalBarChart / FluentLineChart) and observes only the
 * container WIDTH via ResizeObserver to avoid the
 * "infinite height feedback loop" the cartesian charts exhibit when the
 * wrapper sizes itself from the SVG output.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { makeStyles } from "@fluentui/react-components";
import { HorizontalBarChartWithAxis } from "@fluentui/react-charting";
import type { IHorizontalBarChartWithAxisDataPoint } from "@fluentui/react-charting";
import { CHART_PALETTE } from "../../contracts/types";

export interface HorizontalBarDataItem {
  /** Category label rendered on the Y axis. */
  y: string;
  /** Numeric value rendered as bar length on the X axis. */
  x: number;
  /** Optional per-bar color. Falls back to the chart-level default. */
  color?: string;
  /** Optional legend / callout subtitle used in the hover tooltip. */
  legend?: string;
}

export interface FluentHorizontalBarChartProps {
  chartTitle?: string;
  items: HorizontalBarDataItem[];
  /** Fixed pixel height of the chart canvas. Default 260. */
  height?: number;
  /** Hide the legend strip below the chart. Default true (PBI parity). */
  hideLegend?: boolean;
  /** Bar thickness in pixels. Default 16. */
  barHeight?: number;
  /** Force every bar to the same color regardless of `color` per item. */
  useSingleColor?: boolean;
  /** Color array used by the chart when `useSingleColor` is true. */
  colors?: string[];
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    overflow: "hidden",
    position: "relative",
  },
});

const FluentHorizontalBarChart: React.FC<FluentHorizontalBarChartProps> = ({
  chartTitle,
  items,
  height = 260,
  hideLegend = true,
  barHeight = 16,
  useSingleColor = true,
  colors,
}) => {
  const styles = useStyles();
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(500);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const e = entries[0];
      if (!e) return;
      const w = Math.max(e.contentRect.width - 16, 200);
      setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const data: IHorizontalBarChartWithAxisDataPoint[] = useMemo(
    () =>
      items.map((it) => ({
        x: it.x,
        y: it.y,
        legend: it.legend ?? it.y,
        color: it.color,
        xAxisCalloutData: it.legend ?? String(it.y),
        yAxisCalloutData: it.x.toLocaleString("en-US"),
      })),
    [items],
  );

  if (items.length === 0) return null;

  // Reserve enough left margin on the SVG so the Y-axis category labels
  // render in full. The chart's default `margins.left` is only 40 px
  // which truncates anything longer than ~5 chars from the LEFT side
  // (showing "...esults" instead of "msdyn_ProcessExecuteResults"). We
  // size the reservation from the longest label in the dataset, capped
  // to a generous max so the bars still have room to grow.
  const longestLabel = items.reduce(
    (acc, it) => Math.max(acc, it.y.length),
    0,
  );
  const leftMargin = Math.min(260, Math.max(120, longestLabel * 7 + 16));

  return (
    <div
      ref={ref}
      className={styles.wrapper}
      style={{ height: `${height}px`, maxHeight: `${height}px` }}
    >
      <HorizontalBarChartWithAxis
        chartTitle={chartTitle}
        data={data}
        width={width}
        height={height}
        barHeight={barHeight}
        hideLegend={hideLegend}
        useSingleColor={useSingleColor}
        colors={colors ?? [CHART_PALETTE[0]]}
        enabledLegendsWrapLines={true}
        roundCorners
        // Show Y-axis labels in full (no left-side truncation) and give
        // them enough horizontal room to render.
        showYAxisLables
        margins={{ top: 8, bottom: 32, left: leftMargin, right: 32 }}
        styles={{ root: { width: "100%", overflow: "hidden" } }}
      />
    </div>
  );
};

export default React.memo(FluentHorizontalBarChart);
