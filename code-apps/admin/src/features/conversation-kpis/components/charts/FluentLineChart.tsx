/**
 * FluentLineChart - Thin wrapper around @fluentui/react-charting LineChart.
 *
 * Provides responsive width via ResizeObserver and a FIXED, bounded height.
 * Why fixed height: the LineChart's rendered SVG, given certain data shapes,
 * can be slightly taller than the height prop we pass it. If our wrapper
 * uses `height: 100%` and the parent container only has a `min-height`, the
 * SVG overflow pushes the parent taller → 100% resolves larger → SVG re-renders
 * taller → runaway height feedback loop ("infinite height" bug). We pin the
 * wrapper to a fixed height (and only observe width changes) so the loop
 * cannot start. The container is `overflow: hidden` as a belt-and-braces
 * clip for any sub-pixel overflow.
 */

import React, { useRef, useState, useEffect, useMemo } from "react";
import { makeStyles } from "@fluentui/react-components";
import { LineChart } from "@fluentui/react-charting";
import type { ILineChartPoints } from "@fluentui/react-charting";
import { CHART_PALETTE } from "../../contracts/types";

export interface FluentLineChartProps {
  chartTitle: string;
  series: { legend: string; data: { x: Date; y: number }[]; color?: string }[];
  strokeWidth?: number;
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

const FluentLineChart: React.FC<FluentLineChartProps> = ({
  chartTitle,
  series,
  strokeWidth = 2,
  height = 240,
}) => {
  const styles = useStyles();
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(500);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      // Only react to width changes. We intentionally ignore height to
      // prevent the chart's own SVG height from feeding back into the
      // wrapper dimensions (see file header for the full explanation).
      const next = Math.max(entry.contentRect.width - 16, 200);
      setWidth((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Enrich every data point with explicit `xAxisCalloutData` (formatted
  // date) and `yAxisCalloutData` (formatted numeric value) so the
  // hover tooltip shows e.g. "4/25/2025 / Users 151" instead of the
  // library's default raw timestamp and unformatted number. This is the
  // PBI-parity callout pattern (Date header + per-series row with the
  // value, mirroring the screenshot the user supplied).
  //
  // Memoised on `series` reference: the LineChart re-runs its D3 layout
  // whenever `data` is a new object identity, so an unmemoised mapping
  // here would force a full chart re-render on every parent render
  // (including hover/resize state changes) and dominate frame time on
  // populated tabs.
  const chartData = useMemo(() => {
    const lineChartData: ILineChartPoints[] = series.map((s) => ({
      legend: s.legend,
      color: s.color ?? CHART_PALETTE[0],
      data: s.data.map((p) => ({
        x: p.x,
        y: p.y,
        xAxisCalloutData:
          p.x instanceof Date ? p.x.toLocaleDateString("en-US") : String(p.x),
        yAxisCalloutData: p.y.toLocaleString("en-US"),
      })),
    }));
    return { chartTitle, lineChartData };
  }, [series, chartTitle]);

  if (series.length === 0) return null;

  return (
    <div
      ref={containerRef}
      className={styles.wrapper}
      style={{ height: `${height}px`, maxHeight: `${height}px` }}
    >
      <LineChart
        data={chartData}
        width={width}
        height={height}
        strokeWidth={strokeWidth}
        // Wrap legend to multiple lines instead of truncating with a
        // "X more" link (see FluentDonutChart for rationale).
        enabledLegendsWrapLines={true}
        styles={{ root: { width: "100%", overflow: "hidden" } }}
      />
    </div>
  );
};

export default React.memo(FluentLineChart);
