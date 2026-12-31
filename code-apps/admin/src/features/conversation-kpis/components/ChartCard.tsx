/**
 * ChartCard - Visualization container with title + optional toolbar slot.
 *
 * Mirrors the Agent Insights Hub ChartCard but adds a right-aligned toolbar
 * slot for inline slicers (e.g. Outcome slicer on Fallback / Generative
 * Answers tabs).
 */

import React from "react";
import {
  makeStyles,
  tokens,
  Card,
  CardHeader,
  Subtitle2,
  Caption1,
  Tooltip,
  Spinner,
  mergeClasses,
} from "@fluentui/react-components";
import { Info16Regular } from "@fluentui/react-icons";
import type { ChartCardProps } from "../contracts/types";

const useStyles = makeStyles({
  card: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  // Variant: lets the Card act as a flex column so its body can grow
  // to fill the row height when the parent grid stretches the cell.
  cardFill: {
    display: "flex",
    flexDirection: "column",
  },
  headerContent: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    gap: tokens.spacingHorizontalM,
  },
  titleGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    minWidth: 0,
  },
  titleRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
  subtitle: {
    color: tokens.colorNeutralForeground3,
    lineHeight: tokens.lineHeightBase200,
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  infoIcon: {
    // Reset the host <button> so it visually looks like a plain icon
    // glyph (no background / border) while still being a real focusable
    // button. Fluent's <Tooltip relationship="description"> needs its
    // child to be focusable for keyboard users AND for the hover/focus
    // event listeners that Tooltip attaches via cloneElement. A bare
    // <span> works for mouse hover but never fires the keyboard path
    // and (in some Fluent v9 minor versions) the mouseenter handler
    // refuses to attach unless the child is a real interactive element.
    color: tokens.colorNeutralForeground3,
    cursor: "help",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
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
  body: {
    overflow: "hidden",
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
  },
  // Variant: when the host Card is `cardFill`, the body grows to take
  // up the remaining vertical space (after the header) and turns itself
  // into a flex column so a `height: 100%` chart child fills it.
  bodyFill: {
    flex: "1 1 auto",
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
  },
  loaderOverlay: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    height: "100%",
  },
});

const ChartCard: React.FC<ChartCardProps> = ({
  title,
  tooltip,
  children,
  minHeight = "260px",
  toolbar,
  subtitle,
  isLoading = false,
  fillHeight = false,
}) => {
  const styles = useStyles();

  const header = (
    <div className={styles.headerContent}>
      <div className={styles.titleGroup}>
        <div className={styles.titleRow}>
          <Subtitle2>{title}</Subtitle2>
          {tooltip && (
            <Tooltip content={tooltip} relationship="description" withArrow>
              <button
                type="button"
                className={styles.infoIcon}
                aria-label="More information"
              >
                <Info16Regular />
              </button>
            </Tooltip>
          )}
        </div>
        {subtitle && <Caption1 className={styles.subtitle}>{subtitle}</Caption1>}
      </div>
      {toolbar && <div className={styles.toolbar}>{toolbar}</div>}
    </div>
  );

  return (
    <Card
      appearance="filled"
      className={mergeClasses(styles.card, fillHeight && styles.cardFill)}
    >
      <CardHeader header={header} />
      <div
        className={mergeClasses(styles.body, fillHeight && styles.bodyFill)}
        style={{ minHeight }}
      >
        {isLoading ? (
          <div className={styles.loaderOverlay} style={{ minHeight }}>
            <Spinner size="medium" label="Loading..." />
          </div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
};

export default React.memo(ChartCard);
