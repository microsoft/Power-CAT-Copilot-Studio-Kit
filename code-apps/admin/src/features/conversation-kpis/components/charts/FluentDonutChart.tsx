/**
 * FluentDonutChart - Thin wrapper around @fluentui/react-charting DonutChart.
 *
 * Computes innerRadius dynamically (innerRadius = round(height/2 * 0.45)) and
 * keeps an aspect-square layout via ResizeObserver.
 *
 * The same wrapper renders as a solid PIE when `innerRadiusOverride={0}` is
 * passed — used by the Feedback tab to mirror PBI's pie-with-callout-labels
 * visuals (Reaction Distribution / by Outcome).
 */

import React, { useEffect, useRef, useState, useMemo } from "react";
import { makeStyles } from "@fluentui/react-components";
import { DonutChart } from "@fluentui/react-charting";
import { formatCompact } from "../../utils/formatting";
import { CHART_PALETTE } from "../../contracts/types";

export interface DonutDataItem {
  legend: string;
  data: number;
  color?: string;
}

export interface FluentDonutChartProps {
  chartTitle: string;
  items: DonutDataItem[];
  /** When true, suppresses the per-slice tick labels (default false). */
  hideLabels?: boolean;
  /** When true, draws the total in the donut hole (default true). */
  showCenterTotal?: boolean;
  /**
   * Forces a specific inner-radius in pixels, overriding the dynamic
   * 45%-of-height default. Set to `0` to render as a solid pie (PBI parity).
   */
  innerRadiusOverride?: number;
  /**
   * When true, the per-slice external callout labels are rendered as
   * percentages (e.g. "54.5%") instead of the raw data value. Matches the
   * PBI `labelStyle = 'Percent of Total'` / `'Both'` settings used by the
   * Feedback / Outcome pies.
   */
  showLabelsInPercent?: boolean;
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    position: "relative",
    minHeight: "220px",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
  },
});

const FluentDonutChart: React.FC<FluentDonutChartProps> = ({
  chartTitle,
  items,
  hideLabels = false,
  showCenterTotal = true,
  innerRadiusOverride,
  showLabelsInPercent = false,
}) => {
  const styles = useStyles();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 250, height: 250 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const e = entries[0];
      if (e) {
        const { width, height } = e.contentRect;
        const dim = Math.min(width, height, 300);
        setSize({ width: Math.max(dim, 150), height: Math.max(dim, 150) });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Compute total so each slice can advertise its share-of-total in the
  // hover callout (PBI parity — the slice tooltip should read e.g.
  // "Resolved 1,234 (54.2%)" rather than just "Resolved 1,234"). We also
  // set `xAxisCalloutData` to the legend so the callout's title row
  // reads the segment name rather than the numeric data value.
  const data = useMemo(() => {
    const total = items.reduce((acc, it) => acc + Math.max(0, it.data), 0);
    return {
      chartTitle,
      chartData: items.map((it) => {
        const pct = total > 0 ? (Math.max(0, it.data) / total) * 100 : 0;
        return {
          legend: it.legend,
          data: it.data,
          color: it.color ?? CHART_PALETTE[0],
          xAxisCalloutData: it.legend,
          yAxisCalloutData: `${it.data.toLocaleString("en-US")} (${pct.toFixed(1)}%)`,
        };
      }),
    };
  }, [chartTitle, items]);

  const innerRadius =
    innerRadiusOverride != null
      ? innerRadiusOverride
      : Math.round((size.height / 2) * 0.45);
  const total = items.reduce((acc, it) => acc + it.data, 0);
  // A solid pie (innerRadius === 0) has no hole to render a total inside —
  // suppress `valueInsideDonut` automatically so the caller doesn't have
  // to set both props for the PBI parity case.
  const renderCenterTotal = showCenterTotal && innerRadius > 0;

  if (items.length === 0) return null;

  return (
    <div ref={ref} className={styles.wrapper}>
      <DonutChart
        data={data}
        width={size.width}
        height={size.height}
        innerRadius={innerRadius}
        hideLabels={hideLabels}
        showLabelsInPercent={showLabelsInPercent}
        valueInsideDonut={renderCenterTotal ? formatCompact(total) : undefined}
        // Wrap the legend across multiple lines instead of truncating to
        // a single row with an "X more" overflow link. The Fluent v8
        // overflow Callout is unreliable in a v9-only FluentProvider
        // host (it relies on the legacy Layer/Portal setup which isn't
        // wired up here), so the user can't reveal hidden legend items
        // by clicking the link. Wrapping shows every entry inline.
        //
        // NOTE: DonutChart does NOT expose `enabledLegendsWrapLines` at the
        // top level (unlike Cartesian charts). The wrap flag has to be
        // forwarded via `legendProps` which is spread into the inner
        // <Legends> component (see DonutChart.base.js render()).
        legendProps={{ enabledWrapLines: true, allowFocusOnLegends: true }}
        styles={{ root: { width: "100%", overflow: "hidden" } }}
      />
    </div>
  );
};

export default React.memo(FluentDonutChart);
