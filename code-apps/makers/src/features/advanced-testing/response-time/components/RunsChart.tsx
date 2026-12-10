import { useMemo } from "react";
import { Body1Strong, Card, InfoButton, ToggleButton, Tooltip, makeStyles, tokens } from "@fluentui/react-components";
import { DataVizPalette, LineChart, getColorFromToken } from "@fluentui/react-charting";
import type { ILineChartPoints } from "@fluentui/react-charting";
import { CoinStack20Filled, CoinStack20Regular, Timer20Filled, Timer20Regular, bundleIcon } from "@fluentui/react-icons";
import type { FluentIcon } from "@fluentui/react-icons";
import type { Benchmark, ResultsMetric } from "../models/types";
import { useMeasuredWidth } from "../hooks/useMeasuredWidth";
import { formatCredits, formatRunLabel } from "../utils/responseTimeStats";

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
  title: { flex: "1 1 auto", display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS, minWidth: 0 },
  heading: { margin: 0 },
  info: { margin: 0, paddingLeft: tokens.spacingHorizontalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
  chart: { width: "100%", minHeight: `${CHART_HEIGHT}px` },
  toggles: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  // A slightly darker fill than Fluent's checked default, so the selected metric stands out from the hover fill.
  selected: {
    backgroundColor: tokens.colorNeutralBackground1Pressed,
    ":hover": { backgroundColor: tokens.colorNeutralBackground1Pressed },
    ":hover:active": { backgroundColor: tokens.colorNeutralBackground1Pressed },
  },
  empty: { color: tokens.colorNeutralForeground3, minHeight: `${CHART_HEIGHT}px`, display: "flex", alignItems: "center", justifyContent: "center" },
});

/** "3. what is the stock level for…" — numbered like the Prompts table, short enough for the legend. */
const legendLabel = (text: string, position: number) => {
  const label = `${position + 1}. ${text}`;
  return label.length > LEGEND_CHARS ? `${label.slice(0, LEGEND_CHARS - 1)}…` : label;
};

/** One line per prompt with a value in at least one run: agent time in seconds, or the Copilot Credits of each call. */
function promptLines(benchmark: Benchmark, metric: ResultsMetric): ILineChartPoints[] {
  return benchmark.prompts.flatMap((prompt, position) => {
    const data = benchmark.runs.flatMap((run) => {
      const result = prompt.runs.find((r) => r.runIndex === run.index);
      if (!result) return [];
      if (metric === "credits") {
        if (typeof result.credits !== "number") return [];
        return [{
          x: run.index,
          y: Number(result.credits.toFixed(2)),
          xAxisCalloutData: formatRunLabel(run.index),
          yAxisCalloutData: `${formatCredits(result.credits)} credits`,
        }];
      }
      if (result.status !== "success" || result.agentMs === null || result.agentMs <= 0) return [];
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
}

const METRIC_TEXT: Record<ResultsMetric, { heading: string; chartTitle: string; yAxis: string; point: string; empty: string }> = {
  time: {
    heading: "Response time of each prompt across runs",
    chartTitle: "Agent time per run for each prompt, in seconds",
    yAxis: "Agent time (s)",
    point: "its response time in that run, in seconds",
    empty: "No response times yet.",
  },
  credits: {
    heading: "Copilot Credits of each prompt across runs",
    chartTitle: "Copilot Credits per run for each prompt",
    yAxis: "Copilot Credits",
    point: "the Copilot Credits its call used in that run",
    empty: "No Copilot Credits reported yet.",
  },
};

interface MetricToggleProps {
  metric: ResultsMetric;
  onChange: (metric: ResultsMetric) => void;
}

const TimerIcon = bundleIcon(Timer20Filled, Timer20Regular);
const CreditsIcon = bundleIcon(CoinStack20Filled, CoinStack20Regular);

/**
 * Icon-only switch between response time and Copilot Credits, styled like Copilot Studio's chart switch: Fluent
 * ToggleButtons with a border; the selected one is filled, with a dark border and its filled icon.
 */
function MetricToggle({ metric, onChange }: MetricToggleProps) {
  const styles = useStyles();
  const option = (value: ResultsMetric, label: string, Icon: FluentIcon) => {
    const checked = metric === value;
    return (
      <Tooltip content={label} relationship="label" withArrow>
        <ToggleButton
          checked={checked}
          className={checked ? styles.selected : undefined}
          icon={<Icon />}
          onClick={() => onChange(value)}
        />
      </Tooltip>
    );
  };
  return (
    <div className={styles.toggles} role="group" aria-label="Values to show">
      {option("time", "Response time", TimerIcon)}
      {option("credits", "Copilot Credits", CreditsIcon)}
    </div>
  );
}

interface RunsChartProps {
  benchmark: Benchmark;
  /** What the lines show; default response time. */
  metric?: ResultsMetric;
  /** Shows the response time / Copilot Credits switch (Microsoft Copilot Harness analyses only). */
  onMetricChange?: (metric: ResultsMetric) => void;
}

/**
 * Response time of each prompt across the runs: the runs (Run000 … Run008) on the X axis and one line per prompt
 * (agent time in seconds), so a prompt whose time jumps between runs stands out. Selecting a prompt in the legend
 * highlights it; the point callout shows the full prompt. The Prompts table below has the same numbers for keyboard
 * and screen reader users. Microsoft Copilot Harness analyses can switch the lines to each call's Copilot Credits; the
 * switch drives the Prompts table too.
 */
export function RunsChart({ benchmark, metric = "time", onMetricChange }: RunsChartProps) {
  const styles = useStyles();
  const [ref, width] = useMeasuredWidth<HTMLDivElement>();
  const text = METRIC_TEXT[metric];

  const { lines, otherHasData, tickValues, tickText } = useMemo(() => ({
    lines: promptLines(benchmark, metric),
    otherHasData: onMetricChange !== undefined && promptLines(benchmark, metric === "time" ? "credits" : "time").length > 0,
    tickValues: benchmark.runs.map((run) => run.index),
    tickText: benchmark.runs.map((run) => formatRunLabel(run.index)),
  }), [benchmark, metric, onMetricChange]);

  if (lines.length === 0 && !otherHasData) return null;

  return (
    <Card className={styles.card}>
      <div className={styles.header}>
        <div className={styles.title}>
          <Body1Strong as="h2" className={styles.heading}>{text.heading}</Body1Strong>
          <InfoButton
            aria-label="About this chart"
            inline={false}
            info={
              <ul className={styles.info}>
                <li>Each line is a prompt; each point is {text.point}.</li>
                <li>A flat line means a steady value; a line that jumps means it varies between runs.</li>
                <li>Select a prompt in the legend to highlight it.</li>
                {onMetricChange && <li>Switch between Response time and Copilot Credits to change the chart and the Prompts table.</li>}
              </ul>
            }
          />
        </div>
        {onMetricChange && <MetricToggle metric={metric} onChange={onMetricChange} />}
      </div>
      <div ref={ref} className={styles.chart}>
        {lines.length === 0 && <div className={styles.empty}>{text.empty}</div>}
        {lines.length > 0 && width > 0 && (
          <LineChart
            data={{ chartTitle: text.chartTitle, lineChartData: lines }}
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
            yAxisTitle={text.yAxis}
            // Every prompt gets a selectable legend on wrapped lines (no "n more" overflow, whose hover card can't be used
            // to select). Legends capitalise every word by default; show prompts as written.
            legendProps={{ canSelectMultipleLegends: true, allowFocusOnLegends: true, enabledWrapLines: true, styles: { legend: { textTransform: "none" } } }}
          />
        )}
      </div>
    </Card>
  );
}
