import { Link, makeStyles, tokens } from "@fluentui/react-components";
import { OpenRegular } from "@fluentui/react-icons";
import { useRunnerFlowRun } from "../hooks/useResponseTime";
import type { Benchmark } from "../models/types";

const useStyles = makeStyles({
  link: { whiteSpace: "nowrap" },
  icon: { marginLeft: tokens.spacingHorizontalXXS, verticalAlign: "middle" },
  srOnly: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
});

interface RunnerFlowRunLinkProps {
  analysis: Benchmark;
  /** The listed analyses, to tell runs started close together apart. */
  analyses: Benchmark[] | undefined;
}

/**
 * The run of the flow that sent this run's prompts, in Power Automate (new tab), after the header's source and
 * completion time; the flow's run history when its run isn't found. Nothing while it's looked up or without the flow.
 */
export function RunnerFlowRunLink({ analysis, analyses }: RunnerFlowRunLinkProps) {
  const styles = useStyles();
  const { data } = useRunnerFlowRun(analysis, analyses);
  if (!data) return null;
  return (
    <>
      <span aria-hidden="true"> · </span>
      <Link inline href={data.url} target="_blank" rel="noopener noreferrer" className={styles.link}>
        {data.matched ? "Open flow run" : "Open flow run history"}
        <OpenRegular className={styles.icon} aria-hidden />
        <span className={styles.srOnly}> in Power Automate (opens in a new tab)</span>
      </Link>
    </>
  );
}
