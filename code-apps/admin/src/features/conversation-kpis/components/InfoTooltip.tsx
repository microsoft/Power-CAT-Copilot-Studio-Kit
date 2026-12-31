/**
 * InfoTooltip - Focusable info icon whose tooltip describes a section.
 * A real <button> so keyboard and screen-reader users can reach the text.
 */

import React from "react";
import { Tooltip, makeStyles, tokens } from "@fluentui/react-components";
import { Info16Regular } from "@fluentui/react-icons";

const useStyles = makeStyles({
  button: {
    color: tokens.colorNeutralForeground3,
    cursor: "help",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    backgroundColor: "transparent",
    border: "none",
    padding: "0",
    margin: "0",
    lineHeight: "0",
    borderRadius: tokens.borderRadiusSmall,
    ":focus-visible": {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: "1px",
    },
  },
});

export interface InfoTooltipProps {
  /** Tooltip text (exposed as the button's description). */
  content: string;
  /** Section name used in the accessible label, e.g. "Tracked variables". */
  subject: string;
}

const InfoTooltip: React.FC<InfoTooltipProps> = ({ content, subject }) => {
  const styles = useStyles();
  return (
    <Tooltip content={content} relationship="description" withArrow>
      <button type="button" className={styles.button} aria-label={`More information about ${subject}`}>
        <Info16Regular />
      </button>
    </Tooltip>
  );
};

export default InfoTooltip;
