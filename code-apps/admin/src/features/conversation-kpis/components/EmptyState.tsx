/**
 * EmptyState - Generic empty-state placeholder for tabs with no rows.
 */

import React from "react";
import { makeStyles, tokens, Subtitle2, Body1 } from "@fluentui/react-components";
import { DocumentSearch24Regular } from "@fluentui/react-icons";

export interface EmptyStateProps {
  title?: string;
  message?: string;
  icon?: React.ReactElement;
}

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalXXL,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    minHeight: "180px",
    textAlign: "center",
    color: tokens.colorNeutralForeground3,
  },
  icon: {
    color: tokens.colorNeutralForeground4,
  },
  message: {
    maxWidth: "420px",
    color: tokens.colorNeutralForeground3,
  },
});

const EmptyState: React.FC<EmptyStateProps> = ({
  title = "No data to display",
  message = "There are no rows in the selected scope. Try changing the agent or the date range.",
  icon,
}) => {
  const styles = useStyles();
  return (
    <div className={styles.root}>
      <span className={styles.icon}>
        {icon ?? <DocumentSearch24Regular />}
      </span>
      <Subtitle2>{title}</Subtitle2>
      <Body1 className={styles.message}>{message}</Body1>
    </div>
  );
};

export default React.memo(EmptyState);
