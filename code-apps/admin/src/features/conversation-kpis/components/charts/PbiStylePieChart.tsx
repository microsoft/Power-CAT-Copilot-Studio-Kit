/**
 * PbiStylePieChart — solid SVG pie that mirrors the Power BI pie-with-
 * leader-line visual used in the report (e.g. Knowledge Files →
 * "Most cited files"). `@fluentui/react-charting` `DonutChart` cannot
 * render `<legend> <value>` text on each external arc label, so this
 * lightweight renderer replaces it for the PBI-parity cases:
 *
 *   • solid pie (no donut hole)
 *   • per-slice external label on a leader line: `Name Count`
 *   • no bottom legend block — labels are the legend
 *   • white separators between slices
 *
 * Designed for a small fixed number of slices (≤ ~8). Label overlap is
 * not algorithmically resolved — callers should pass a Top-N already.
 */

import React, { useEffect, useRef, useState, useMemo } from "react";
import { makeStyles, tokens } from "@fluentui/react-components";
import { CHART_PALETTE } from "../../contracts/types";

export interface PieDataItem {
  legend: string;
  data: number;
  color?: string;
}

export interface PbiStylePieChartProps {
  items: PieDataItem[];
  /** Maximum characters in the legend portion of a label before "…" truncation. */
  legendMaxChars?: number;
  /**
   * Custom slice label, e.g. `Like 20 (68.97%)`. Receives the slice and its
   * share of the total (0-100). Defaults to `<legend> <value>`.
   */
  formatLabel?: (item: PieDataItem, percent: number) => string;
  /** Chart name announced to screen readers (slice labels are appended). */
  ariaLabel?: string;
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    position: "relative",
    minHeight: "260px",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
  },
  slice: {
    transition: "opacity 120ms ease-out",
    cursor: "default",
    ":hover": { opacity: 0.85 },
  },
  leader: {
    stroke: tokens.colorNeutralStroke2,
    strokeWidth: "1",
    fill: "none",
  },
  label: {
    fontSize: "11px",
    fill: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
  },
});

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return text.slice(0, Math.max(1, maxChars - 1)) + "…";
}

const PbiStylePieChart: React.FC<PbiStylePieChartProps> = ({
  items,
  legendMaxChars = 38,
  formatLabel,
  ariaLabel = "Pie chart",
}) => {
  const styles = useStyles();
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 480, h: 280 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) {
        setSize({
          w: Math.max(200, Math.floor(r.width)),
          h: Math.max(200, Math.floor(r.height)),
        });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const total = useMemo(
    () => items.reduce((acc, i) => acc + Math.max(0, i.data), 0),
    [items],
  );

  if (items.length === 0 || total <= 0) return null;

  const cx = size.w / 2;
  const cy = size.h / 2;
  const leaderReach = 22 + 12 + 4;
  // Leave room on each side for the longest label (11px text ≈ 5.6px/char)
  // so labels like "Like 20 (68.97%)" are never clipped by the card.
  const labelFor = (it: PieDataItem): string =>
    formatLabel
      ? formatLabel(it, (Math.max(0, it.data) / total) * 100)
      : `${truncate(it.legend, legendMaxChars)} ${it.data.toLocaleString("en-US")}`;
  const longestLabel = Math.max(
    ...items.flatMap((it) => labelFor(it).split("\n").map((line) => line.length)),
  );
  // Labels at 12 / 6 o'clock sit above / below the pie, so also leave room
  // for the tallest label's lines (~13px each) between the leader and edge.
  const maxLines = Math.max(...items.map((it) => labelFor(it).split("\n").length));
  const r = Math.max(
    28,
    Math.min(
      size.w * 0.32,
      size.h * 0.42,
      size.w / 2 - leaderReach - longestLabel * 5.6,
      size.h / 2 - 22 - maxLines * 13 - 4,
    ),
  );
  const leaderInnerR = r + 6;
  const leaderOuterR = r + 22;
  const labelPadX = 4;

  const slices = items.map((it, idx) => {
    const value = Math.max(0, it.data);
    const precedingValue = items
      .slice(0, idx)
      .reduce((sum, item) => sum + Math.max(0, item.data), 0);
    const startAngle = (precedingValue / total) * Math.PI * 2 - Math.PI / 2;
    const endAngle = ((precedingValue + value) / total) * Math.PI * 2 - Math.PI / 2;
    const midAngle = (startAngle + endAngle) / 2;
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    // Full-pie special case: a single 100% slice cannot be rendered as
    // an arc path because the start and end points coincide. Fall back
    // to a full circle.
    const isFullCircle = value === total;
    const path = isFullCircle
      ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
      : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    const isRight = Math.cos(midAngle) >= 0;
    const leaderStart = {
      x: cx + leaderInnerR * Math.cos(midAngle),
      y: cy + leaderInnerR * Math.sin(midAngle),
    };
    const leaderElbow = {
      x: cx + leaderOuterR * Math.cos(midAngle),
      y: cy + leaderOuterR * Math.sin(midAngle),
    };
    const leaderEnd = {
      x: isRight ? leaderElbow.x + 12 : leaderElbow.x - 12,
      y: leaderElbow.y,
    };
    const labelText = labelFor(it);
    return {
      key: `${idx}-${it.legend}`,
      path,
      color: it.color ?? CHART_PALETTE[0],
      leaderStart,
      leaderElbow,
      leaderEnd,
      labelText,
      isRight,
      tooltip: formatLabel ? labelText : `${it.legend}: ${it.data.toLocaleString("en-US")}`,
    };
  });

  return (
    <div ref={containerRef} className={styles.wrapper}>
      <svg
        width={size.w}
        height={size.h}
        role="img"
        aria-label={`${ariaLabel}: ${slices.map((s) => s.labelText.replace(/\n/g, " ")).join(", ")}`}
      >
        {slices.map((s) => (
          <path
            key={`slice-${s.key}`}
            d={s.path}
            fill={s.color}
            stroke={tokens.colorNeutralBackground1}
            strokeWidth={2}
            className={styles.slice}
          >
            <title>{s.tooltip}</title>
          </path>
        ))}
        {slices.map((s) => (
          <g key={`label-${s.key}`}>
            <polyline
              points={`${s.leaderStart.x},${s.leaderStart.y} ${s.leaderElbow.x},${s.leaderElbow.y} ${s.leaderEnd.x},${s.leaderEnd.y}`}
              className={styles.leader}
            />
            <text
              x={s.leaderEnd.x + (s.isRight ? labelPadX : -labelPadX)}
              y={s.leaderEnd.y}
              dominantBaseline="middle"
              textAnchor={s.isRight ? "start" : "end"}
              className={styles.label}
            >
              {s.labelText.split("\n").map((line, i, lines) => (
                <tspan
                  key={i}
                  x={s.leaderEnd.x + (s.isRight ? labelPadX : -labelPadX)}
                  dy={i === 0 ? `${-(lines.length - 1) * 0.6}em` : "1.2em"}
                >
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export default React.memo(PbiStylePieChart);
