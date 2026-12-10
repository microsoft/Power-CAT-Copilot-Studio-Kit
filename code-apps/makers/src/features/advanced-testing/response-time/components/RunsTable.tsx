import { useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Body1Strong,
  Caption1,
  Card,
  CardHeader,
  InfoButton,
  SearchBox,
  Table,
  TableBody,
  TableCell,
  TableCellLayout,
  TableHeader,
  TableHeaderCell,
  TableRow,
  makeStyles,
  mergeClasses,
  tokens,
  typographyStyles,
} from "@fluentui/react-components";
import { CoinStack20Regular } from "@fluentui/react-icons";
import { NARROW_MEDIA } from "../hooks/useMediaQuery";
import type { Benchmark, BenchmarkRun, ResultsMetric } from "../models/types";
import { DATA_SOURCE_LABEL } from "../models/types";
import { computePromptCreditStats, computePromptStats, formatCredits, formatRunLabel, runCredits, totalCredits } from "../utils/responseTimeStats";
import type { DrawerSelection } from "./RunDetailsDrawer";
import { RunDetailsDrawer } from "./RunDetailsDrawer";
import { RunCell } from "./RunCell";
import { ClampedText, CvBadge } from "./shared";

// Column widths (px). The prompt column takes the rest; below PROMPT_MIN the card scrolls instead of squeezing.
// Sized so 9 runs (Run000–Run008) fit a 1280 px window next to the app navigation; more runs scroll.
const W = { mean: 60, sd: 56, cv: 112, run: 60 };
const PROMPT_MIN = 118;
const seconds = (ms: number | null) => (ms === null ? "—" : (ms / 1000).toFixed(2));

const useStyles = makeStyles({
  // Same grid card as Model Assessment / the Tests grid: bordered, no padding, header padded.
  card: { width: "100%", padding: 0, gap: 0, overflow: "hidden", borderRadius: tokens.borderRadiusLarge, border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
  headerRow: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM, flexWrap: "wrap", width: "100%", padding: tokens.spacingHorizontalM, boxSizing: "border-box" },
  heading: { margin: 0 },
  titleArea: { flex: "1 1 auto", display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  actionsArea: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: tokens.spacingHorizontalS, [NARROW_MEDIA]: { width: "100%" } },
  searchBox: { minWidth: "180px", maxWidth: "260px", [NARROW_MEDIA]: { flex: "1 1 100%", minWidth: 0, maxWidth: "none" } },
  // Fits the card at desktop widths; only scrolls on narrow screens.
  wrap: { overflowX: "auto", paddingLeft: tokens.spacingHorizontalM, paddingRight: tokens.spacingHorizontalM, paddingBottom: tokens.spacingVerticalM },
  table: { width: "100%", tableLayout: "fixed" },
  promptCell: { paddingTop: tokens.spacingVerticalXS, paddingBottom: tokens.spacingVerticalXS },
  sticky: {
    position: "sticky",
    left: 0,
    zIndex: 1,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: `1px 0 0 ${tokens.colorNeutralStroke2}`,
  },
  // Two lines, then Show more / Show less on the line below (as the setup grid).
  promptText: { display: "flex", flexDirection: "column", alignItems: "flex-start", minWidth: 0, textAlign: "left" },
  stat: { textAlign: "right", whiteSpace: "nowrap" },
  cv: { paddingLeft: tokens.spacingHorizontalS },
  divider: { borderRight: `${tokens.strokeWidthThick} solid ${tokens.colorNeutralStroke2}` },
  run: { textAlign: "right", whiteSpace: "nowrap", paddingLeft: tokens.spacingHorizontalXXS, paddingRight: tokens.spacingHorizontalS },
  headerEnd: { "& .fui-TableHeaderCell__button": { justifyContent: "flex-end" } },
  headerStack: { display: "flex", flexDirection: "column", alignItems: "flex-end", lineHeight: tokens.lineHeightBase200 },
  muted: { color: tokens.colorNeutralForeground3 },
  // Copilot Credits per run (Microsoft Copilot Harness): a summary row under the prompts, set apart by a strong top border
  // and the grey band Fluent uses for headers and footers (as the Run details cards), without the rows' hover. Caption
  // size, so a 4-digit total fits a run column.
  creditsRow: {
    backgroundColor: tokens.colorNeutralBackground3,
    ":hover": { backgroundColor: tokens.colorNeutralBackground3 },
    ":active": { backgroundColor: tokens.colorNeutralBackground3 },
    "& > td": { borderTop: `${tokens.strokeWidthThick} solid ${tokens.colorNeutralStroke1}` },
  },
  // The sticky label cell paints its own background.
  creditsLabelCell: { backgroundColor: tokens.colorNeutralBackground3 },
  creditsLabel: { fontWeight: tokens.fontWeightSemibold },
  creditsValue: typographyStyles.caption1Strong,
  empty: { color: tokens.colorNeutralForeground3, paddingTop: tokens.spacingVerticalM, paddingBottom: tokens.spacingVerticalM },
  infoList: { margin: 0, paddingLeft: tokens.spacingHorizontalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
});

/**
 * Caption under a run's label. When the analysis stopped (failed or cancelled) before a run finished, the run is "not
 * sent" or, if some of its prompts went out first, "partly sent", rather than pending.
 */
function runCaption(run: BenchmarkRun, stopped: boolean, sentPrompts: number): string {
  if (stopped && (run.status === "pending" || run.status === "running")) return sentPrompts > 0 ? "partly sent" : "not sent";
  if (run.status === "running") return "running";
  if (run.status === "pending") return "pending";
  return run.status === "failed" ? "failed" : "";
}

function RunHeader({ run, stopped, sentPrompts }: { run: BenchmarkRun; stopped: boolean; sentPrompts: number }) {
  const styles = useStyles();
  const label = formatRunLabel(run.index);
  return (
    <div className={styles.headerStack}>
      <span>{label}</span>
      <Caption1 className={styles.muted}>{runCaption(run, stopped, sentPrompts)}</Caption1>
    </div>
  );
}

type SortKey = "prompt" | "mean" | "sd" | "cv";

/**
 * Microsoft Copilot Harness analyses: each run's Copilot Credits (the sum over its prompt calls) in a summary row under
 * the prompts (the table's footer), with the analysis total in its label cell. It stays last whatever the sort, and counts
 * every prompt.
 */
function CreditsRow({ benchmark }: { benchmark: Benchmark }) {
  const styles = useStyles();
  const total = totalCredits(benchmark.prompts);
  return (
    <TableRow className={styles.creditsRow}>
      <TableCell className={mergeClasses(styles.sticky, styles.promptCell, styles.creditsLabelCell)}>
        <TableCellLayout media={<CoinStack20Regular aria-hidden />} main={{ className: styles.creditsLabel }}
          description={total === null ? "None reported" : `Total ${formatCredits(total)}`}>
          Copilot Credits
        </TableCellLayout>
      </TableCell>
      <TableCell />
      <TableCell />
      <TableCell className={mergeClasses(styles.cv, styles.divider)} />
      {benchmark.runs.map((run) => {
        const credits = runCredits(benchmark.prompts, run.index);
        return (
          <TableCell key={run.index} className={mergeClasses(styles.run, styles.creditsValue)}>
            {credits === null ? "—" : formatCredits(credits)}
          </TableCell>
        );
      })}
    </TableRow>
  );
}

interface RunsTableProps {
  benchmark: Benchmark;
  actions?: ReactNode;
  /** Microsoft Copilot Harness analyses: show each call's Copilot Credits instead of its response time. */
  metric?: ResultsMetric;
}

/**
 * Results grid: one row per prompt; Mean, SD and CV, then Run000
 * to Run008 agent time in seconds; every run counts in the statistics. Slow runs (> 1.5 × median) are flagged; each run cell opens
 * Run details (its steps and the Agent Debugger link). Compare runs is a page of its own (the Compare button in `actions`).
 * Microsoft Copilot Harness analyses end with a Copilot Credits row: each run's total over all prompts; with the credits
 * metric, the cells and statistics are each call's Copilot Credits instead of its time.
 */
export function RunsTable({ benchmark, actions, metric = "time" }: RunsTableProps) {
  const styles = useStyles();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: "ascending" | "descending" } | null>(null);
  const [selection, setSelection] = useState<DrawerSelection | null>(null);
  const drawerId = useId();
  const minWidth = PROMPT_MIN + W.mean + W.sd + W.cv + benchmark.runs.length * W.run;
  const stopped = benchmark.status === "failed" || benchmark.status === "cancelled";
  // Only Run an agent (Microsoft Copilot Harness) reports the credits a call used.
  const showCredits = benchmark.harness === "githubCopilot";
  const creditsView = showCredits && metric === "credits";
  const statValue = (v: number | null) => (v === null ? "—" : creditsView ? formatCredits(v) : seconds(v));

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = benchmark.prompts
      .map((prompt) => ({ prompt, stats: creditsView ? computePromptCreditStats(prompt.runs) : computePromptStats(prompt.runs) }))
      .filter(({ prompt }) => !term || prompt.text.toLowerCase().includes(term));
    if (!sort) return filtered;
    const value = (r: (typeof filtered)[number]) => (sort.key === "prompt" ? r.prompt.text : r.stats[sort.key]);
    return [...filtered].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      if (av === null || bv === null) return av === bv ? 0 : av === null ? 1 : -1;
      const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sort.direction === "ascending" ? cmp : -cmp;
    });
  }, [benchmark, search, sort, creditsView]);
  const sortBy = (key: SortKey) => setSort((prev) => ({ key, direction: prev?.key === key && prev.direction === "ascending" ? "descending" : "ascending" }));
  const sortProps = (key: SortKey) => ({ sortDirection: sort?.key === key ? sort.direction : undefined, onClick: () => sortBy(key) });
  const info = creditsView ? (
    <ul className={styles.infoList}>
      <li>Copilot Credits per run: what each prompt call used, as Run an agent reported it. A failed call reports none (n/a).</li>
      <li>Mean: the average of all runs. SD: how much the runs usually differ from the mean.</li>
      <li>CV (coefficient of variation): sample standard deviation ÷ mean of the prompt&apos;s per-run credits. It needs at least two runs. Higher means less consistent; the colour bands are ≥50% red, 25–50% amber, &lt;25% green.</li>
      <li>Select a value to see that run&apos;s details.</li>
      <li>Copilot Credits: each run&apos;s total, in the last row.</li>
      <li>Switch to Response time above the chart to see the agent&apos;s response times.</li>
    </ul>
  ) : (
    <ul className={styles.infoList}>
      <li>Response time in seconds per run, from {DATA_SOURCE_LABEL[benchmark.dataSource]}: the whole turn, from the agent receiving the prompt until it completes the turn after its last reply.</li>
      <li>Mean: the average of all runs. SD: how much the runs usually differ from the mean.</li>
      <li>CV (coefficient of variation): sample standard deviation ÷ mean of the prompt&apos;s per-run values. It needs at least two runs. Higher means less consistent; the colour bands are ≥50% red, 25–50% amber, &lt;25% green.</li>
      <li>Flag: more than 1.5 × the prompt&apos;s median. Hourglass: the time isn&apos;t read yet. Hover over Failed, Timeout or n/a to see why.</li>
      <li>Select a time to see that run&apos;s details.</li>
      {showCredits && <li>Copilot Credits: each run&apos;s total, in the last row. Switch to Copilot Credits above the chart to see each call&apos;s credits.</li>}
    </ul>
  );

  return (
    <Card className={styles.card}>
      <CardHeader
        header={
          <div className={styles.headerRow}>
            <div className={styles.titleArea}>
              <Body1Strong as="h2" className={styles.heading}>Prompts</Body1Strong>
              {/* Not inline: the card clips overflow and the sticky prompt column would paint over an inline popover. */}
              <InfoButton aria-label="About these values" info={info} inline={false} />
            </div>
            <div className={styles.actionsArea}>
              {actions}
              <SearchBox className={styles.searchBox} placeholder="Search prompts" aria-label="Search prompts"
                value={search} onChange={(_, d) => setSearch(d.value)} />
            </div>
          </div>
        }
      />
      <div className={styles.wrap}>
        <Table className={styles.table} style={{ minWidth: `${minWidth}px` }} size="small" sortable
          aria-label={creditsView
            ? "Copilot Credits per prompt and run, then Copilot Credits per run"
            : showCredits
              ? "Agent response time per prompt and run, in seconds, then Copilot Credits per run"
              : "Agent response time per prompt and run, in seconds"}>
          <colgroup>
            <col />
            <col style={{ width: W.mean }} />
            <col style={{ width: W.sd }} />
            <col style={{ width: W.cv }} />
            {benchmark.runs.map((run) => <col key={run.index} style={{ width: W.run }} />)}
          </colgroup>
          <TableHeader>
            <TableRow>
              <TableHeaderCell className={styles.sticky} {...sortProps("prompt")}>Prompt</TableHeaderCell>
              <TableHeaderCell className={styles.headerEnd} {...sortProps("mean")}>Mean</TableHeaderCell>
              <TableHeaderCell className={styles.headerEnd} {...sortProps("sd")}>SD</TableHeaderCell>
              <TableHeaderCell className={mergeClasses(styles.cv, styles.divider)} {...sortProps("cv")}>CV</TableHeaderCell>
              {benchmark.runs.map((run) => (
                <TableHeaderCell key={run.index} className={mergeClasses(styles.run, styles.headerEnd)}>
                  <RunHeader run={run} stopped={stopped}
                    sentPrompts={benchmark.prompts.filter((p) => p.runs.some((r) => r.runIndex === run.index && r.status !== "pending")).length} />
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ prompt, stats }) => (
              <TableRow key={prompt.index}>
                <TableCell className={mergeClasses(styles.sticky, styles.promptCell)}>
                  <span className={styles.promptText}><ClampedText text={prompt.text} lines={2} /></span>
                </TableCell>
                <TableCell className={styles.stat}>{statValue(stats.mean)}</TableCell>
                <TableCell className={styles.stat}>{statValue(stats.sd)}</TableCell>
                <TableCell className={mergeClasses(styles.cv, styles.divider)}>
                  <CvBadge band={stats.band} cv={stats.cv} compact />
                </TableCell>
                {benchmark.runs.map((run) => {
                  const result = prompt.runs.find((r) => r.runIndex === run.index);
                  const isSelected = selection?.promptIndex === prompt.index && selection.runIndex === run.index;
                  return (
                    <TableCell key={run.index} className={styles.run}>
                      <RunCell result={result} isOutlier={stats.outlierRunIndexes.includes(run.index)} runLabel={formatRunLabel(run.index)}
                        stopped={stopped} expanded={isSelected} drawerId={drawerId} metric={creditsView ? "credits" : "time"}
                        onOpen={() => setSelection({ promptIndex: prompt.index, runIndex: run.index })} />
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
          {/* Fluent's Table has no footer component: a native tfoot keeps the summary row last and marks it as a footer. */}
          {showCredits && <tfoot><CreditsRow benchmark={benchmark} /></tfoot>}
        </Table>
        {rows.length === 0 && <Caption1 className={styles.empty}>No prompts match the filter.</Caption1>}
      </div>
      <RunDetailsDrawer benchmark={benchmark} selection={selection} drawerId={drawerId} onClose={() => setSelection(null)} />
    </Card>
  );
}
