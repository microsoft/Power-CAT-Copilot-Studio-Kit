import { Link, Tooltip, createFocusOutlineStyle, makeStyles, tokens } from "@fluentui/react-components";
import { Open16Regular } from "@fluentui/react-icons";
import { useRunnerFlowRun } from "../hooks/useResponseTime";
import type { Benchmark } from "../models/types";

const useStyles = makeStyles({
  // An icon after the completion time. Link marks keyboard focus with an underline, which an icon doesn't show, so it
  // gets Fluent's focus ring instead.
  link: {
    position: "relative",
    display: "inline-flex",
    verticalAlign: "middle",
    marginLeft: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusSmall,
    ...createFocusOutlineStyle({ style: { outlineRadius: tokens.borderRadiusSmall } }),
  },
  srOnly: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
});

interface RunnerFlowRunLinkProps {
  analysis: Benchmark;
  /** The listed analyses, to tell runs started close together apart. */
  analyses: Benchmark[] | undefined;
}

/**
 * The run of the flow that sent this run's prompts, in Power Automate (new tab): an icon with a tooltip after the
 * header's completion time; the flow's run history when its run isn't found. Nothing while it's looked up or without the flow.
 */
export function RunnerFlowRunLink({ analysis, analyses }: RunnerFlowRunLinkProps) {
  const styles = useStyles();
  const { data } = useRunnerFlowRun(analysis, analyses);
  if (!data) return null;
  const label = data.matched ? "Open flow run" : "Open flow run history";
  return (
    // The hidden text names the link for screen readers, so the tooltip isn't announced again.
    <Tooltip content={label} relationship="inaccessible" withArrow>
      <Link href={data.url} target="_blank" rel="noopener noreferrer" className={styles.link}>
        <Open16Regular aria-hidden />
        <span className={styles.srOnly}>{label} in Power Automate (opens in a new tab)</span>
      </Link>
    </Tooltip>
  );
}
