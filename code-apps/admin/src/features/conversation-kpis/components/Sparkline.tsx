/**
 * Sparkline - Tiny inline SVG area chart for KPI cards.
 *
 * Built with raw SVG so we don't need to instantiate a full @fluentui/react-charting
 * AreaChart inside every KPI tile (which is heavy and resets layout). Series
 * is normalized into a 100x30 viewBox.
 *
 * Per-point hover tooltip: mouse position is mapped to the nearest data
 * point by X coord; an HTML overlay (positioned via `position: fixed` so
 * it can escape the parent KPI Card's overflow) shows the date label +
 * formatted value, mirroring the per-value tooltip pattern used by the
 * larger Fluent chart wrappers.
 */

import React, { useMemo, useRef, useState, useCallback } from "react";
import { makeStyles, tokens } from "@fluentui/react-components";
import { CHART_PALETTE } from "../contracts/types";

export interface SparklinePoint {
  /**
   * Optional date label rendered as the tooltip header. Accepted as a
   * string (ISO date or any pre-formatted label) — the component will
   * try to pretty-print ISO-shaped values (`2025-04-25`) to
   * `Apr 25, 2025` and otherwise pass through untouched.
   */
  date?: string;
  value: number;
  /** Alternative tooltip header when `date` is not appropriate. */
  label?: string;
}

export interface SparklineProps {
  /** Legacy: plain value array. When omitted, `points` is required. */
  values?: number[];
  /** Preferred: per-point objects so the hover tooltip can show context. */
  points?: SparklinePoint[];
  color?: string;
  fillOpacity?: number;
  height?: number;
  ariaLabel?: string;
  /** Optional formatter for the value row (defaults to en-US locale). */
  valueFormatter?: (v: number) => string;
}

const useStyles = makeStyles({
  wrapper: {
    position: "relative",
    width: "100%",
    height: "100%",
  },
  svg: {
    display: "block",
    width: "100%",
    height: "100%",
    overflow: "visible",
  },
  empty: {
    height: "100%",
    width: "100%",
    backgroundColor: tokens.colorNeutralBackground2,
    borderRadius: tokens.borderRadiusSmall,
  },
  hitArea: {
    fill: "transparent",
    // Ensures mousemove fires on transparent regions of the SVG too.
    pointerEvents: "all",
    cursor: "default",
  },
  // `position: fixed` (not absolute) so the tooltip escapes any clipping
  // overflow on parent containers (e.g. the Fluent Card body). The element
  // is appended in the normal DOM tree but positioned in viewport
  // coordinates — `pointer-events: none` keeps it from stealing hover.
  tooltip: {
    position: "fixed",
    pointerEvents: "none",
    zIndex: 1000,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    boxShadow: tokens.shadow8,
    borderRadius: tokens.borderRadiusMedium,
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    whiteSpace: "nowrap",
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    // Anchor the bottom-center of the tooltip to the hovered point so
    // it floats just above the data point on the spark.
    transform: "translate(-50%, calc(-100% - 8px))",
  },
  tooltipTitle: {
    fontWeight: tokens.fontWeightSemibold,
    marginBottom: "2px",
  },
  tooltipValue: {
    color: tokens.colorNeutralForeground2,
  },
});

function formatDateHeader(raw: string): string {
  // Quick path: looks like an ISO date.
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime()) && /\d{4}-\d{2}-\d{2}/.test(raw)) {
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  return raw;
}

const Sparkline: React.FC<SparklineProps> = ({
  values,
  points,
  color,
  fillOpacity = 0.18,
  height = 32,
  ariaLabel,
  valueFormatter,
}) => {
  const styles = useStyles();
  // Default stroke comes from the mandatory chart palette (slot 1).
  // Per-call callers may override with another palette slot.
  const stroke = color ?? CHART_PALETTE[0];
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Normalize either input into a SparklinePoint[].
  const data = useMemo<SparklinePoint[] | null>(() => {
    if (points && points.length > 0) return points;
    if (values && values.length > 0) return values.map((v) => ({ value: v }));
    return null;
  }, [points, values]);

  const layout = useMemo(() => {
    if (!data) return null;
    const W = 100;
    const H = 30;
    const pad = 2;
    const nums = data.map((d) => d.value);
    const max = Math.max(...nums, 0);
    const min = Math.min(...nums, 0);
    const range = max - min || 1;
    const n = data.length;
    const step = n === 1 ? 0 : (W - pad * 2) / (n - 1);

    const laidOut = data.map((d, i) => {
      const x = pad + i * step;
      const y = pad + (1 - (d.value - min) / range) * (H - pad * 2);
      return { ...d, x, y };
    });

    const line = laidOut
      .map((p, i) => (i === 0 ? `M${p.x},${p.y}` : `L${p.x},${p.y}`))
      .join(" ");
    const lastX = laidOut[laidOut.length - 1].x;
    const firstX = laidOut[0].x;
    const area = `${line} L${lastX},${H} L${firstX},${H} Z`;

    return { laidOut, line, area, W, H };
  }, [data]);

  const [hover, setHover] = useState<{
    index: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  const handleMove = useCallback(
    (e: React.MouseEvent<SVGElement>) => {
      const wrap = wrapperRef.current;
      if (!wrap || !layout) return;
      const rect = wrap.getBoundingClientRect();
      // Convert clientX to SVG viewBox X (0..100), then find the nearest
      // data point by Euclidean distance along the X axis.
      const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
      const vx = Math.max(0, Math.min(layout.W, ratio * layout.W));
      let nearestIdx = 0;
      let nearestDist = Infinity;
      for (let i = 0; i < layout.laidOut.length; i++) {
        const d = Math.abs(layout.laidOut[i].x - vx);
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = i;
        }
      }
      // Anchor the tooltip to the data point's actual screen position
      // (not the cursor) so the floating popup tracks the marker as the
      // user sweeps across the spark.
      const dp = layout.laidOut[nearestIdx];
      const px = rect.left + (dp.x / layout.W) * rect.width;
      const py = rect.top + (dp.y / layout.H) * rect.height;
      setHover({ index: nearestIdx, clientX: px, clientY: py });
    },
    [layout]
  );

  const handleLeave = useCallback(() => setHover(null), []);

  if (!data || !layout) {
    return (
      <div
        className={styles.empty}
        style={{ height: `${height}px` }}
        aria-hidden="true"
      />
    );
  }

  const hoveredPoint = hover != null ? layout.laidOut[hover.index] : null;
  const headerRaw = hoveredPoint?.date ?? hoveredPoint?.label;
  const tooltipHeader = headerRaw ? formatDateHeader(headerRaw) : undefined;
  const formatValue =
    valueFormatter ?? ((v: number) => v.toLocaleString("en-US"));

  return (
    <div
      ref={wrapperRef}
      className={styles.wrapper}
      style={{ height: `${height}px` }}
    >
      <svg
        className={styles.svg}
        viewBox="0 0 100 30"
        preserveAspectRatio="none"
        role="img"
        aria-label={ariaLabel ?? "Trend sparkline"}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
      >
        {/* Invisible hit area: catches mousemove across the full viewBox so
            transparent gaps between the line + fill still report hover. */}
        <rect
          className={styles.hitArea}
          x={0}
          y={0}
          width={layout.W}
          height={layout.H}
        />
        <path d={layout.area} fill={stroke} opacity={fillOpacity} />
        <path
          d={layout.line}
          fill="none"
          stroke={stroke}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
        {hoveredPoint && (
          <>
            <line
              x1={hoveredPoint.x}
              y1={0}
              x2={hoveredPoint.x}
              y2={layout.H}
              stroke={stroke}
              strokeWidth={0.5}
              strokeDasharray="1 1"
              opacity={0.6}
              vectorEffect="non-scaling-stroke"
            />
            <circle
              cx={hoveredPoint.x}
              cy={hoveredPoint.y}
              r={1.6}
              fill={stroke}
              stroke={tokens.colorNeutralBackground1}
              strokeWidth={0.5}
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
      </svg>
      {hover && hoveredPoint && (
        <div
          className={styles.tooltip}
          style={{ left: `${hover.clientX}px`, top: `${hover.clientY}px` }}
          role="tooltip"
        >
          {tooltipHeader && (
            <div className={styles.tooltipTitle}>{tooltipHeader}</div>
          )}
          <div className={styles.tooltipValue}>
            {formatValue(hoveredPoint.value)}
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(Sparkline);
