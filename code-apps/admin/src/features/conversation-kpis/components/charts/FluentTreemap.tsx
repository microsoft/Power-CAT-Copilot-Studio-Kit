/**
 * FluentTreemap - Simple SVG-based treemap (squarified layout) used for the
 * Generative Answers tab's "Used AI Knowledge" visual.
 *
 * @fluentui/react-charting does not ship a treemap; we render one with raw
 * SVG using the standard squarified algorithm so we don't pull a new dep.
 *
 * Hover tooltip: a custom HTML overlay (positioned via React state from
 * onMouseMove) replaces the prior SVG `<title>` element, which suffered
 * from the OS-controlled ~1.5 s show delay and unstyled appearance.
 * The custom tooltip uses Fluent design tokens so it matches the rest of
 * the app's chart callouts (name + value + share-of-total).
 */

import React, { useMemo, useState, useRef, useCallback } from "react";
import { makeStyles, tokens } from "@fluentui/react-components";
import { CHART_PALETTE } from "../../contracts/types";

export interface TreemapDatum {
  name: string;
  value: number;
  color?: string;
}

export interface FluentTreemapProps {
  data: TreemapDatum[];
  height?: number;
}

// Mandatory chart palette from `docs/fluent-ui-v9/Controls/Chart.md`.
// Sourced via the shared CHART_PALETTE constant so this treemap never
// drifts away from the 10-slot palette.
const PALETTE = CHART_PALETTE;

interface LayoutRect {
  name: string;
  value: number;
  color: string;
  x: number; y: number; w: number; h: number;
}

/** Squarified treemap: lay items into a horizontal-or-vertical strip
 *  picking whichever direction keeps the worst aspect ratio lower. */
function squarify(items: TreemapDatum[], width: number, height: number): LayoutRect[] {
  const total = items.reduce((acc, it) => acc + Math.max(0, it.value), 0) || 1;

  // Normalize values to area (width * height)
  const totalArea = width * height;
  const queue = items
    .map((it, i) => ({
      ...it,
      color: it.color ?? PALETTE[i % PALETTE.length],
      area: Math.max(0, it.value) / total * totalArea,
    }))
    .sort((a, b) => b.area - a.area);

  const out: LayoutRect[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;

  function worst(row: typeof queue, sideLength: number): number {
    if (row.length === 0) return Infinity;
    const sum = row.reduce((acc, it) => acc + it.area, 0);
    const max = Math.max(...row.map((it) => it.area));
    const min = Math.min(...row.map((it) => it.area));
    const s2 = sideLength * sideLength;
    const sum2 = sum * sum;
    return Math.max((s2 * max) / sum2, sum2 / (s2 * min));
  }

  function layoutRow(row: typeof queue, sideLength: number) {
    const sum = row.reduce((acc, it) => acc + it.area, 0);
    const horizontal = w >= h;
    let pos = horizontal ? y : x;
    const thickness = sum / sideLength;
    for (const it of row) {
      const length = it.area / thickness;
      if (horizontal) {
        out.push({ name: it.name, value: it.value, color: it.color, x, y: pos, w: thickness, h: length });
        pos += length;
      } else {
        out.push({ name: it.name, value: it.value, color: it.color, x: pos, y, w: length, h: thickness });
        pos += length;
      }
    }
    if (horizontal) {
      x += thickness;
      w -= thickness;
    } else {
      y += thickness;
      h -= thickness;
    }
  }

  let row: typeof queue = [];
  while (queue.length > 0) {
    const sideLength = Math.min(w, h);
    const next = queue[0];
    const candidateRow = [...row, next];
    if (row.length === 0 || worst(candidateRow, sideLength) <= worst(row, sideLength)) {
      row = candidateRow;
      queue.shift();
    } else {
      layoutRow(row, sideLength);
      row = [];
    }
  }
  if (row.length > 0) {
    const sideLength = Math.min(w, h);
    layoutRow(row, sideLength);
  }

  return out;
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    height: "100%",
    minHeight: "220px",
    position: "relative",
  },
  svg: {
    width: "100%",
    height: "100%",
    display: "block",
  },
  cellLabel: {
    pointerEvents: "none",
    fill: tokens.colorNeutralForegroundOnBrand,
    fontSize: "11px",
    fontWeight: 600,
  },
  cellValue: {
    pointerEvents: "none",
    fill: tokens.colorNeutralForegroundOnBrand,
    fontSize: "10px",
    fillOpacity: 0.9,
  },
  // Hover tooltip overlay — positioned in CSS pixels relative to the
  // wrapper, NOT the SVG viewBox. Uses Fluent-themed surface tokens so
  // it matches the rest of the app's tooltips visually.
  tooltip: {
    position: "absolute",
    pointerEvents: "none",
    zIndex: 10,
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
  },
  tooltipTitle: {
    fontWeight: tokens.fontWeightSemibold,
    marginBottom: "2px",
  },
  tooltipRow: {
    color: tokens.colorNeutralForeground2,
  },
  cellHit: {
    cursor: "default",
  },
});

const W = 400;
const H = 240;

interface HoverState {
  index: number;
  // CSS pixel coordinates of the mouse relative to the wrapper element.
  cssX: number;
  cssY: number;
  wrapperWidth: number;
}

const FluentTreemap: React.FC<FluentTreemapProps> = ({ data, height = 240 }) => {
  const styles = useStyles();
  const rects = useMemo(() => squarify(data, W, H), [data]);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<HoverState | null>(null);
  // Sum of all (non-negative) cell values, used to compute each cell's
  // share-of-total for the hover tooltip. Mirrors the PBI multi-row
  // tooltip pattern (name + value + share %) that the user attached as
  // the visual spec.
  const total = useMemo(
    () => data.reduce((acc, d) => acc + Math.max(0, d.value), 0),
    [data]
  );

  const handleMove = useCallback(
    (index: number) => (e: React.MouseEvent<SVGRectElement>) => {
      const wrap = wrapperRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      setHover({
        index,
        cssX: e.clientX - rect.left,
        cssY: e.clientY - rect.top,
        wrapperWidth: rect.width,
      });
    },
    []
  );
  const handleLeave = useCallback(() => setHover(null), []);

  if (data.length === 0) return null;

  // Pin the tooltip just below-right of the cursor and let it flip to
  // the left edge of the wrapper if it would otherwise overflow the
  // right side. 12 px offset gives the cursor breathing room.
  const tooltipMaxX = (hover?.wrapperWidth ?? 400) - 220;
  const hovered = hover != null ? rects[hover.index] : null;
  const hoveredPct =
    hovered && total > 0 ? (hovered.value / total) * 100 : 0;

  return (
    <div
      ref={wrapperRef}
      className={styles.wrapper}
      style={{ minHeight: `${height}px` }}
    >
      <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {rects.map((r, i) => {
          return (
            <g key={`${r.name}-${r.x}-${r.y}`}>
              <rect
                className={styles.cellHit}
                x={r.x}
                y={r.y}
                width={Math.max(0, r.w - 1)}
                height={Math.max(0, r.h - 1)}
                fill={r.color}
                stroke={tokens.colorNeutralBackground1}
                strokeWidth={1}
                onMouseMove={handleMove(i)}
                onMouseLeave={handleLeave}
              />
              {r.w > 60 && r.h > 24 && (
                <>
                  <text
                    className={styles.cellLabel}
                    x={r.x + 6}
                    y={r.y + 14}
                  >
                    {r.name}
                  </text>
                  <text
                    className={styles.cellValue}
                    x={r.x + 6}
                    y={r.y + 28}
                  >
                    {r.value.toLocaleString()}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      {hover != null && hovered && (
        <div
          className={styles.tooltip}
          style={{
            left: Math.min(hover.cssX + 12, Math.max(0, tooltipMaxX)),
            top: Math.max(0, hover.cssY + 12),
          }}
          role="tooltip"
        >
          <div className={styles.tooltipTitle}>{hovered.name}</div>
          <div className={styles.tooltipRow}>
            Value: {hovered.value.toLocaleString("en-US")}
          </div>
          <div className={styles.tooltipRow}>
            Share: {hoveredPct.toFixed(1)}%
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(FluentTreemap);
