import { Link, Tooltip, createFocusOutlineStyle, makeStyles, tokens } from "@fluentui/react-components";
import { Open16Regular } from "@fluentui/react-icons";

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

/**
 * The run of the flow that sent this run's prompts, in Power Automate (new tab): an icon with a tooltip after the
 * header's completion time. `url` is the link the runner flow saved on the run.
 */
export function RunnerFlowRunLink({ url }: { url: string }) {
  const styles = useStyles();
  return (
    // The hidden text names the link for screen readers, so the tooltip isn't announced again.
    <Tooltip content="Open flow run" relationship="inaccessible" withArrow>
      <Link href={url} target="_blank" rel="noopener noreferrer" className={styles.link}>
        <Open16Regular aria-hidden />
        <span className={styles.srOnly}>Open flow run in Power Automate (opens in a new tab)</span>
      </Link>
    </Tooltip>
  );
}
