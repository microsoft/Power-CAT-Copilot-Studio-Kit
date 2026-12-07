import { useId } from "react";
import type { ReactNode } from "react";
import { Badge, Card, CardHeader, InfoButton, makeStyles, mergeClasses, tokens, typographyStyles } from "@fluentui/react-components";
import { formatStepDuration } from "../utils/stepSources";
import { useRunDetailsStyles } from "./runDetailsStyles";

const useStyles = makeStyles({
  // No padding: the header is a band of its own and a flow's canvas runs edge to edge.
  card: { padding: 0, gap: 0, minWidth: 0, backgroundColor: tokens.colorNeutralBackground1 },
  header: {
    paddingTop: tokens.spacingVerticalS, paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM, paddingRight: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground3, borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  titleGroup: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS, minWidth: 0 },
  title: { ...typographyStyles.body1Strong, margin: 0, overflowWrap: "anywhere" },
  note: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS, padding: tokens.spacingHorizontalM },
});

interface RunCardProps {
  /** The card's heading (h3), which also names the card. */
  title: string;
  /** Info popover after the title, and its button's accessible name. */
  info?: ReactNode;
  infoLabel?: string;
  /** Time in the badge on the right (none when not given or null); `timeLabel` names it for screen readers. */
  timeMs?: number | null;
  timeLabel?: string;
  className?: string;
  children: ReactNode;
}

/**
 * A section of Run details and of each Compare runs column, as a Fluent outline Card: a header band with the title, its
 * info button and an optional time badge (the CardHeader action), then the content.
 */
export function RunCard({ title, info, infoLabel, timeMs, timeLabel, className, children }: RunCardProps) {
  const styles = useStyles();
  const shared = useRunDetailsStyles();
  const titleId = useId();
  return (
    <Card appearance="outline" className={mergeClasses(styles.card, className)} aria-labelledby={titleId}>
      <CardHeader className={styles.header}
        header={
          <div className={styles.titleGroup}>
            <h3 id={titleId} className={styles.title}>{title}</h3>
            {info && <InfoButton aria-label={infoLabel} inline={false} info={info} />}
          </div>
        }
        action={timeMs === null || timeMs === undefined ? undefined : (
          <Badge appearance="tint" color="informative"><span className={shared.srOnly}>{timeLabel} </span>{formatStepDuration(timeMs)}</Badge>
        )} />
      {children}
    </Card>
  );
}

/** Padded content of a RunCard: a message, a loading indicator or a short note. */
export function RunCardNote({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <div className={styles.note}>{children}</div>;
}
