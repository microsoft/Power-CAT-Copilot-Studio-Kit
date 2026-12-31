/**
 * FluentVerticalBarChart - Thin wrapper around @fluentui/react-charting
 * VerticalBarChart. Auto-rotates X-axis labels when there are many bars OR
 * when any label is wider than a single bar's slot.
 *
 * IMPORTANT: The wrapper uses a FIXED pixel height (default 240) rather
 * than `height: 100%`. @fluentui/react-charting's VerticalBarChart renders
 * SVG sized exactly to the `height` prop passed in, so combining a
 * percentage-height wrapper with a ResizeObserver that re-reports the
 * resulting content height creates a feedback loop where each render
 * pushes the chart slightly taller. Pinning the wrapper height breaks the
 * loop. We still observe `width` so the chart re-renders with new bar
 * widths when the parent column is resized.
 */

import React, { useEffect, useRef, useState, useMemo } from "react";
import { makeStyles } from "@fluentui/react-components";
import { VerticalBarChart } from "@fluentui/react-charting";
import { CHART_PALETTE } from "../../contracts/types";

export interface VerticalBarDataItem {
  x: string | number;
  y: number;
  color?: string;
  legend?: string;
}

export interface FluentVerticalBarChartProps {
  chartTitle?: string;
  items: VerticalBarDataItem[];
  hideLegend?: boolean;
  /** Fixed pixel height of the chart. Default 240. */
  height?: number;
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    overflow: "hidden",
    position: "relative",
  },
});

const FluentVerticalBarChart: React.FC<FluentVerticalBarChartProps> = ({
  chartTitle,
  items,
  hideLegend = false,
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
      const w = Math.max(e.contentRect.width - 16, 200);
      // Debounce: only update when width actually changed by >1px so we
      // don't thrash the chart on sub-pixel resizes.
      setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Tooltip enrichment: explicit `xAxisCalloutData` (category label) and
  // `yAxisCalloutData` (locale-formatted count) so the hover card shows
  // the full category name and a thousands-separated count even when the
  // X axis is rotated/truncated. Matches the PBI multi-row tooltip
  // pattern (category header + value row).
  const data = useMemo(
    () =>
      items.map((it) => ({
        x: it.x,
        y: it.y,
        color: it.color ?? CHART_PALETTE[0],
        legend: it.legend,
        xAxisCalloutData: String(it.x),
        yAxisCalloutData: it.y.toLocaleString("en-US"),
      })),
    [items]
  );

  // Approximate label width: every ~7 px fits one character at default font.
  // Compare against the bar slot width (chart width / # of items, leaving
  // 60 px for left axis padding). When labels would visually collide, ask
  // the chart to rotate them by 45°.
  const shouldRotate = useMemo(() => {
    if (items.length === 0) return false;
    if (items.length > 6) return true;
    const slot = Math.max(40, (width - 80) / items.length);
    const longest = items.reduce(
      (acc, it) => Math.max(acc, String(it.x).length),
      0,
    );
    return longest * 7 > slot;
  }, [items, width]);

  if (items.length === 0) return null;

  return (
    <div
      ref={ref}
      className={styles.wrapper}
      style={{ height: `${height}px`, maxHeight: `${height}px` }}
    >
      <VerticalBarChart
        chartTitle={chartTitle}
        data={data}
        width={width}
        height={height}
        rotateXAxisLables={shouldRotate}
        hideLegend={hideLegend}
        // Wrap legend across multiple lines instead of truncating with a
        // "X more" link (see FluentDonutChart for rationale).
        enabledLegendsWrapLines={true}
        styles={{ root: { width: "100%", overflow: "hidden" } }}
      />
    </div>
  );
};

export default React.memo(FluentVerticalBarChart);
