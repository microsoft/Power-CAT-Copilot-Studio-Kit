/**
 * FluentGroupedBarChart - Wrapper for the grouped-bar variant of
 * VerticalStackedBarChart used by the Summary tab's Outcome Trend visual.
 *
 * Each bar represents a single date; series within the bar represent
 * Resolution / Escalation / Abandon counts.
 *
 * The wrapper pins a FIXED pixel height (default 240). Using `height: 100%`
 * here causes a runaway-height feedback loop because the SVG can overflow the
 * wrapper, which (when the parent only has min-height) pushes 100% larger →
 * SVG re-renders taller → loop. See FluentLineChart for the full note.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { makeStyles } from "@fluentui/react-components";
import { GroupedVerticalBarChart } from "@fluentui/react-charting";

export interface GroupedBarSeries {
  legend: string;
  color: string;
}

export interface GroupedBarDatum {
  /** Group label (e.g. "Apr 18"). */
  name: string;
  /** Series legend -> value. */
  values: Record<string, number>;
}

export interface FluentGroupedBarChartProps {
  chartTitle?: string;
  data: GroupedBarDatum[];
  series: GroupedBarSeries[];
  /** Fixed pixel height for the chart canvas. Defaults to 240. */
  height?: number;
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    overflow: "hidden",
    position: "relative",
    flexShrink: 0,
  },
});

const FluentGroupedBarChart: React.FC<FluentGroupedBarChartProps> = ({
  chartTitle,
  data,
  series,
  height = 240,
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
      const next = Math.max(e.contentRect.width - 16, 200);
      setWidth((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Tooltip enrichment: per-bar `xAxisCalloutData` carries the group
  // name and `yAxisCalloutData` carries the locale-formatted value, so
  // the hover callout reads e.g. "Apr 18 / Resolved 1,234" instead of
  // the library's default raw key/number. PBI-parity pattern.
  const chartData = useMemo(
    () =>
      data.map((d) => ({
        name: d.name,
        series: series.map((s) => {
          const value = d.values[s.legend] ?? 0;
          return {
            key: s.legend,
            data: value,
            color: s.color,
            legend: s.legend,
            xAxisCalloutData: d.name,
            yAxisCalloutData: value.toLocaleString("en-US"),
          };
        }),
      })),
    [data, series]
  );

  if (data.length === 0) return null;

  return (
    <div
      ref={ref}
      className={styles.wrapper}
      style={{ height: `${height}px`, maxHeight: `${height}px` }}
    >
      <GroupedVerticalBarChart
        chartTitle={chartTitle}
        data={chartData}
        width={width}
        height={height}
        barwidth="auto"
        maxBarWidth={24}
        rotateXAxisLables={data.length > 10}
        // Wrap legend across multiple lines instead of truncating with a
        // "X more" link (see FluentDonutChart for rationale).
        enabledLegendsWrapLines={true}
        styles={{ root: { width: "100%", overflow: "hidden" } }}
      />
    </div>
  );
};

export default React.memo(FluentGroupedBarChart);
