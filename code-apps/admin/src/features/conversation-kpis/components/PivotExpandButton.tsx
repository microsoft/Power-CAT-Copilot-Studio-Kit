import React from "react";
import { Button, makeStyles, tokens } from "@fluentui/react-components";
import {
  ChevronDown16Regular,
  ChevronRight16Regular,
} from "@fluentui/react-icons";

const useStyles = makeStyles({
  button: {
    minWidth: "20px",
    width: "20px",
    height: "20px",
    padding: 0,
    marginRight: tokens.spacingHorizontalXS,
    flexShrink: 0,
    verticalAlign: "middle",
  },
});

export interface PivotExpandButtonProps {
  expanded: boolean;
  label: string;
  onClick: () => void;
}

/** Renders the accessible expand/collapse control used by KPI pivot tables. */
const PivotExpandButton: React.FC<PivotExpandButtonProps> = ({
  expanded,
  label,
  onClick,
}) => {
  const styles = useStyles();
  const action = expanded ? "Collapse" : "Expand";

  return (
    <Button
      appearance="subtle"
      size="small"
      className={styles.button}
      icon={expanded ? <ChevronDown16Regular /> : <ChevronRight16Regular />}
      aria-label={`${action} ${label}`}
      aria-expanded={expanded}
      onClick={onClick}
    />
  );
};

export default React.memo(PivotExpandButton);
