import { useMemo } from "react";
import { Body1Strong, Card, InfoButton, makeStyles, tokens } from "@fluentui/react-components";
import { DataVizPalette, LineChart, getColorFromToken } from "@fluentui/react-charting";
import type { ILineChartPoints } from "@fluentui/react-charting";
import type { Benchmark } from "../models/types";
import { useMeasuredWidth } from "../hooks/useMeasuredWidth";
import { formatRunLabel } from "../utils/responseTimeStats";

const CHART_HEIGHT = 320;
const LEGEND_CHARS = 32;
// One Fluent data-visualisation colour per prompt; with more prompts than colours they repeat.
const PROMPT_COLORS = [
  DataVizPalette.color1, DataVizPalette.color2, DataVizPalette.color3, DataVizPalette.color4, DataVizPalette.color5,
  DataVizPalette.color6, DataVizPalette.color7, DataVizPalette.color8, DataVizPalette.color9, DataVizPalette.color10,
  DataVizPalette.color11, DataVizPalette.color12, DataVizPalette.color13, DataVizPalette.color14, DataVizPalette.color15,
];

const useStyles = makeStyles({
  card: { width: "100%", padding: tokens.spacingHorizontalM, gap: tokens.spacingVerticalS, borderRadius: tokens.borderRadiusLarge, border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
  header: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  heading: { margin: 0 },
  info: { margin: 0, paddingLeft: tokens.spacingHorizontalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
  chart: { width: "100%", minHeight: `${CHART_HEIGHT}px` },
});

/** "3. what is the stock level for…" — numbered like the Prompts table, short enough for the legend. */
const legendLabel = (text: string, position: number) => {
  const label = `${position + 1}. ${text}`;
  return label.length > LEGEND_CHARS ? `${label.slice(0, LEGEND_CHARS - 1)}…` : label;
};

/**
 * Response time of each prompt across the runs: the runs (Run000 … Run008) on the X axis and one line per prompt
 * (agent time in seconds), so a prompt whose time jumps between runs stands out. Selecting a prompt in the legend
 * highlights it; the point callout shows the full prompt. The Prompts table below has the same numbers for keyboard
 * and screen reader users.
 */
export function RunsChart({ benchmark }: { benchmark: Benchmark }) {
  const styles = useStyles();
  const [ref, width] = useMeasuredWidth<HTMLDivElement>();

  const { lines, tickValues, tickText } = useMemo(() => {
    const runs = benchmark.runs;
    const series: ILineChartPoints[] = benchmark.prompts.flatMap((prompt, position) => {
      const data = runs.flatMap((run) => {
        const result = prompt.runs.find((r) => r.runIndex === run.index);
        if (!result || result.status !== "success" || result.agentMs === null || result.agentMs <= 0) return [];
        const seconds = result.agentMs / 1000;
        return [{
          x: run.index,
          y: Number(seconds.toFixed(2)),
          xAxisCalloutData: formatRunLabel(run.index),
          yAxisCalloutData: `${seconds.toFixed(2)} s`,
        }];
      });
      if (data.length === 0) return [];
      return [{
        legend: legendLabel(prompt.text, position),
        color: getColorFromToken(PROMPT_COLORS[position % PROMPT_COLORS.length]),
        data,
      }];
    });
    return {
      lines: series,
      tickValues: runs.map((run) => run.index),
      tickText: runs.map((run) => formatRunLabel(run.index)),
    };
  }, [benchmark]);

  if (lines.length === 0) return null;

  return (
    <Card className={styles.card}>
      <div className={styles.header}>
        <Body1Strong as="h2" className={styles.heading}>Response time of each prompt across runs</Body1Strong>
        <InfoButton
          aria-label="About this chart"
          inline={false}
          info={
            <ul className={styles.info}>
              <li>Each line is a prompt; each point is its response time in that run, in seconds.</li>
              <li>A flat line means a steady response time; a line that jumps means it varies between runs.</li>
              <li>Select a prompt in the legend to highlight it.</li>
            </ul>
          }
        />
      </div>
      <div ref={ref} className={styles.chart}>
        {width > 0 && (
          <LineChart
            data={{ chartTitle: "Agent time per run for each prompt, in seconds", lineChartData: lines }}
            width={width}
            height={CHART_HEIGHT}
            tickValues={tickValues}
            xAxis={{ tickText, tickLayout: "default" }}
            // Room for the last run label, which is centred on the right edge of the plot.
            margins={{ right: 32 }}
            xMinValue={tickValues[0] ?? 0}
            xMaxValue={tickValues[tickValues.length - 1] ?? 0}
            yMinValue={0}
            yAxisTickCount={5}
            yAxisTitle="Agent time (s)"
            // Every prompt gets a selectable legend on wrapped lines (no "n more" overflow, whose hover card can't be used
            // to select). Legends capitalise every word by default; show prompts as written.
            legendProps={{ canSelectMultipleLegends: true, allowFocusOnLegends: true, enabledWrapLines: true, styles: { legend: { textTransform: "none" } } }}
          />
        )}
      </div>
    </Card>
  );
}
