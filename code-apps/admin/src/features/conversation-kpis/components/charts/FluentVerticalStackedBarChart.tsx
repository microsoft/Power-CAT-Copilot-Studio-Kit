/**
 * FluentVerticalStackedBarChart - Wrapper around `VerticalStackedBarChart`
 * from `@fluentui/react-charting` for the PBI-parity Outcome trend visual.
 *
 * Each bar represents a single date; segments within the bar represent
 * Resolution / Escalation / Abandon counts. When `normalize="percent"` is
 * set the wrapper divides each segment by the bar's row-total so every bar
 * fills the chart height — matching PBI's 100% stacked column visual where
 * the Y axis runs 0–100%.
 *
 * Like the sibling wrappers we pin a FIXED pixel height (default 240). See
 * FluentLineChart for the rationale on why `height: 100%` causes a
 * runaway-height feedback loop.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { makeStyles, tokens } from "@fluentui/react-components";
import { VerticalStackedBarChart } from "@fluentui/react-charting";
import type { IVerticalStackedChartProps, IVSChartDataPoint } from "@fluentui/react-charting";

export interface StackedBarSeries {
  legend: string;
  color: string;
}

export interface StackedBarDatum {
  /**
   * Bar label. Pass a string for a categorical axis ("Apr 18", "Topic A"
   * — every label is drawn). Pass a `Date` for a real time-scale axis;
   * the underlying chart will then pick a sparse set of ticks based on
   * `xAxisTickCount` and you can supply a `dateAxisFormatter` to render
   * each tick as "Mar 2025", "May 2025" etc. just like the PBI visual.
   */
  name: string | Date;
  /** Series legend -> raw count for that day/segment. */
  values: Record<string, number>;
  /**
   * Optional per-bar grand total to surface as an extra line in the
   * hover tooltip (e.g. "Engaged Sessions: 151"). Used to match the
   * PBI "Session outcomes over time" callout which shows the date, the
   * hovered segment's percentage, AND the total engaged-sessions count
   * for that bar — context the user needs to interpret the bar.
   */
  total?: number;
}

export interface FluentVerticalStackedBarChartProps {
  chartTitle?: string;
  data: StackedBarDatum[];
  series: StackedBarSeries[];
  /** Fixed pixel height for the chart canvas. Defaults to 240. */
  height?: number;
  /**
   * When `"percent"`, segments within a bar are normalised to sum to 1.0
   * (rendered as 0-100%). When `"raw"` (default), values are passed through
   * untouched and the Y axis runs 0-max(sum-per-bar).
   */
  normalize?: "raw" | "percent";
  /** When true, suppresses the small numeric label drawn on each segment. */
  hideLabels?: boolean;
  /**
   * Rotate X-axis labels 45° so dense daily/bucketed series don't overlap.
   * Defaults to true — we generally have more bars than horizontal space.
   */
  rotateXAxisLabels?: boolean;
  /**
   * Hint to the underlying chart for how many X-axis ticks to draw. The lib
   * picks the nearest interval that satisfies the count. Only effective
   * when the data uses a date or numeric X-axis (i.e. `name` is a `Date`).
   */
  xAxisTickCount?: number;
  /**
   * Hint to the underlying chart for how many Y-axis ticks to draw.
   * Defaults to 5 (e.g. 0%, 25%, 50%, 75%, 100% when normalised). The
   * PBI "Session outcomes over time" visual draws ONLY the 0% and 100%
   * baselines — pass `2` to match it exactly.
   */
  yAxisTickCount?: number;
  /**
   * When the data uses `Date` names, this formatter is invoked for every
   * X-axis tick. Use it to render labels as "Mar 2025", "Jul 2025" etc.
   * Ignored for string `name`s (those render as-is).
   */
  dateAxisFormatter?: (date: Date) => string;
  /**
   * Label used for the per-bar grand total line in the hover tooltip.
   * Only rendered when at least one datum carries a `total` value.
   * Defaults to "Total" to keep this generic; the SummaryTab outcome
   * trend overrides it to "Engaged Sessions" to mirror the PBI visual.
   */
  totalLabel?: string;
  /**
   * Bar width in px. Defaults by bar count; long date ranges (e.g. two
   * years of daily bars on a time axis) should pass a thin width.
   */
  barWidth?: number;
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    overflow: "hidden",
    position: "relative",
    flexShrink: 0,
  },
  // Callout body: rendered INSIDE the chart's positional Callout wrapper.
  // We use plain Fluent v9 design tokens so the content doesn't depend on
  // the v8 Layer/Portal styling context (the same reason FluentDonutChart
  // wraps legends instead of using the v8 overflow link).
  callout: {
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    minWidth: "160px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  calloutHeader: {
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    marginBottom: "6px",
  },
  calloutRow: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  calloutMarker: {
    width: "10px",
    height: "10px",
    borderRadius: "2px",
    flexShrink: 0,
    display: "inline-block",
  },
  calloutLegend: {
    color: tokens.colorNeutralForeground2,
  },
  calloutValue: {
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    marginLeft: "auto",
  },
  calloutDesc: {
    color: tokens.colorNeutralForeground3,
    marginTop: "6px",
    fontSize: tokens.fontSizeBase200,
  },
});

const FluentVerticalStackedBarChart: React.FC<FluentVerticalStackedBarChartProps> = ({
  chartTitle,
  data,
  series,
  height = 240,
  normalize = "raw",
  hideLabels = true,
  rotateXAxisLabels = true,
  xAxisTickCount,
  yAxisTickCount,
  dateAxisFormatter,
  totalLabel = "Total",
  barWidth,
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

  // Build chartData AND a parallel lookup from each bar's formatted-date
  // tooltip header to the per-bar total. The custom callout renderer
  // closes over the map so it can append "Engaged Sessions: N" beneath
  // the segment-specific percentage — matching the 3-line PBI tooltip
  // (Date / Outcome% / Engaged Sessions) the user attached as the spec.
  const { chartData, totalsByX, hasTotals } = useMemo<{
    chartData: IVerticalStackedChartProps[];
    totalsByX: Map<string, number>;
    hasTotals: boolean;
  }>(() => {
    const totalsByX = new Map<string, number>();
    const hasTotals = data.some(
      (item) => typeof item.total === "number" && Number.isFinite(item.total),
    );
    const chartData = data.map<IVerticalStackedChartProps>((d) => {
      const sum = series.reduce((acc, s) => acc + (d.values[s.legend] ?? 0), 0);
      // Avoid divide-by-zero: render an empty bar (no segments) on days
      // with zero events rather than NaN-spiking the chart.
      const factor = normalize === "percent" && sum > 0 ? 1 / sum : 1;
      // Tooltip header: show the FULL date (e.g. "4/25/2025") for date
      // axes, even though the on-axis ticks render as "Mar 2025" via
      // dateAxisFormatter. For categorical (string) axes we just pass
      // the label through unchanged.
      const xLabel =
        d.name instanceof Date ? d.name.toLocaleDateString("en-US") : String(d.name);
      if (typeof d.total === "number" && Number.isFinite(d.total)) {
        totalsByX.set(xLabel, d.total);
      }
      return {
        xAxisPoint: d.name,
        xAxisCalloutData: xLabel,
        chartData: series.map<IVSChartDataPoint>((s) => {
          const raw = d.values[s.legend] ?? 0;
          const value = raw * factor;
          return {
            legend: s.legend,
            data: value,
            color: s.color,
            xAxisCalloutData: xLabel,
            // For percent-normalised charts we show JUST the percentage
            // (e.g. "91.77%") on the segment row, then surface the
            // absolute raw count as the per-bar total beneath. For
            // non-normalised charts we keep the raw value as-is.
            yAxisCalloutData:
              normalize === "percent" ? `${(value * 100).toFixed(2)}%` : String(raw),
          };
        }),
      };
    });
    return { chartData, totalsByX, hasTotals };
  }, [data, series, normalize]);

  // Custom callout: appends a "{totalLabel}: N" line beneath the
  // Date / Legend / Value rows so the tooltip matches the PBI visual.
  // Built from plain v9 primitives — the v8 `ChartHoverCard` component
  // sometimes fails to render inside this v9-only FluentProvider host
  // (the same Layer/Portal issue that broke the DonutChart legend
  // overflow), which left the tooltip completely empty on hover. We
  // render the same fields ourselves so the Callout never appears blank.
  const renderCalloutPerDataPoint = useCallback(
    (props?: IVSChartDataPoint) => {
      // The chart still opens its Callout wrapper even when props are
      // partial — keep rendering SOMETHING so the user always sees a
      // tooltip on hover.
      const xKey = props?.xAxisCalloutData;
      const engaged = xKey ? totalsByX.get(xKey) : undefined;
      return (
        <div className={styles.callout}>
          {/* Prepend "Date" so the tooltip header reads "Date 4/25/2025"
              — matching the PBI "Session outcomes over time" visual where
              the field role surfaces alongside the value. Without this
              prefix users see a bare date string with no label context. */}
          {xKey && <div className={styles.calloutHeader}>Date {xKey}</div>}
          <div className={styles.calloutRow}>
            <span
              className={styles.calloutMarker}
              style={{ backgroundColor: props?.color ?? tokens.colorBrandBackground }}
            />
            <span className={styles.calloutLegend}>{props?.legend ?? ""}</span>
            <span className={styles.calloutValue}>{String(props?.yAxisCalloutData ?? "")}</span>
          </div>
          {engaged != null && (
            <div className={styles.calloutDesc}>
              {totalLabel}: {engaged.toLocaleString("en-US")}
            </div>
          )}
        </div>
      );
    },
    [totalsByX, totalLabel, styles]
  );

  if (data.length === 0) return null;

  return (
    <div
      ref={ref}
      className={styles.wrapper}
      style={{ height: `${height}px`, maxHeight: `${height}px` }}
    >
      <VerticalStackedBarChart
        chartTitle={chartTitle}
        data={chartData}
        width={width}
        height={height}
        barWidth={barWidth ?? (data.length > 30 ? 6 : data.length > 14 ? 10 : 16)}
        maxBarWidth={24}
        hideLabels={hideLabels}
        rotateXAxisLables={rotateXAxisLabels}
        {...(xAxisTickCount != null ? { xAxisTickCount } : {})}
        {...(dateAxisFormatter ? { customDateTimeFormatter: dateAxisFormatter } : {})}
        {...(hasTotals ? { onRenderCalloutPerDataPoint: renderCalloutPerDataPoint } : {})}
        // When normalised to 0-1, force the Y-axis upper bound so the bars
        // visually fill the canvas even when no single bar reaches 1.0 on
        // its own. (VerticalStackedBarChart honours `yMaxValue` from
        // ICartesianChartProps.) Also format the Y-axis ticks as percent
        // (0%, 25%, 50%, 75%, 100%) so the chart reads exactly like the
        // PBI "Session outcomes over time" 100% stacked column visual.
        // When the caller passes `yAxisTickCount`, honour it as an
        // override — e.g. SummaryTab passes 2 so only the 0%/100%
        // baselines render (PBI parity, no intermediate gridlines).
        {...(normalize === "percent"
          ? {
              yMaxValue: 1,
              yAxisTickFormat: ".0%",
              yAxisTickCount: yAxisTickCount ?? 5,
            }
          : yAxisTickCount != null
            ? { yAxisTickCount }
            : {})}
        // Wrap legend across multiple lines instead of truncating with a
        // "X more" link (see FluentDonutChart for rationale).
        enabledLegendsWrapLines={true}
        styles={{ root: { width: "100%", overflow: "hidden" } }}
      />
    </div>
  );
};

export default React.memo(FluentVerticalStackedBarChart);
