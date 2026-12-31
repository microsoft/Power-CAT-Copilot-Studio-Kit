/**
 * KpiCard - Single KPI tile with label, value, and sparkline.
 *
 * Mirrors PBI's multiRowCard + areaChart pattern. Card body is a plain
 * <div> wrapped in a Card to preserve flex layout (per Cards.md Layout 4).
 */

import React from "react";
import {
  makeStyles,
  tokens,
  Card,
  Subtitle1,
  Caption1,
  Skeleton,
  SkeletonItem,
  Tooltip,
  mergeClasses,
} from "@fluentui/react-components";
import { Info16Regular } from "@fluentui/react-icons";
import type { KpiCardProps } from "../contracts/types";
import { CHART_PALETTE } from "../contracts/types";
import Sparkline from "./Sparkline";

const useStyles = makeStyles({
  card: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    flex: "1 1 0",
    minWidth: "115px",
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    height: "104px",
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  labelRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorNeutralForeground3,
  },
  label: {
    color: tokens.colorNeutralForeground3,
    // PBI multiRowCards render labels in plain sentence case (e.g.
    // "Users", "Conversations", "Average turns"); we keep the
    // semi-bold weight for hierarchy but drop the uppercase transform
    // and the wider letter-spacing so labels read identically to the
    // published Power BI report.
    fontWeight: tokens.fontWeightSemibold,
  },
  value: {
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
  },
  sparkWrap: {
    marginTop: "auto",
    height: "32px",
  },
  infoIcon: {
    color: tokens.colorNeutralForeground3,
    cursor: "help",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    border: "none",
    padding: 0,
    lineHeight: 0,
    borderRadius: tokens.borderRadiusSmall,
    ":focus-visible": {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: "1px",
    },
  },
  positiveValue: { color: tokens.colorPaletteGreenForeground1 },
  warningValue:  { color: tokens.colorPaletteDarkOrangeForeground1 },
  negativeValue: { color: tokens.colorPaletteRedForeground1 },
});

const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  series,
  variant = "neutral",
  tooltip,
  loading,
  icon,
}) => {
  const styles = useStyles();

  const variantClass =
    variant === "positive" ? styles.positiveValue :
    variant === "warning"  ? styles.warningValue  :
    variant === "negative" ? styles.negativeValue : "";

  // Sparkline stroke color, sourced from the mandatory Fluent-UI-v9
  // chart palette (`docs/fluent-ui-v9/Controls/Chart.md`) per variant:
  //   positive → slot 5  green   (#13A10E)
  //   warning  → slot 7  orange  (#CA5010)
  //   negative → slot 2  magenta (#E3008C)  — closest "alert" slot
  //   neutral  → slot 1  indigo  (#637CEF)
  const color =
    variant === "positive" ? CHART_PALETTE[4] :
    variant === "warning"  ? CHART_PALETTE[6] :
    variant === "negative" ? CHART_PALETTE[1] : CHART_PALETTE[0];

  // Forward the full date+value series so the Sparkline can render a
  // per-point hover tooltip showing "<date> · <value>". Falls back to a
  // plain value array when no series is supplied.
  const sparkPoints = series?.map((p) => ({ date: p.date, value: p.value })) ?? [];

  return (
    <Card appearance="filled" className={styles.card}>
      <div className={styles.labelRow}>
        {icon}
        <Caption1 className={styles.label}>{label}</Caption1>
        {tooltip && (
          <Tooltip content={tooltip} relationship="description">
            <button
              type="button"
              className={styles.infoIcon}
              aria-label={`More information about ${label}`}
            >
              <Info16Regular />
            </button>
          </Tooltip>
        )}
      </div>
      {loading ? (
        <Skeleton>
          <SkeletonItem size={20} style={{ width: "60%" }} />
        </Skeleton>
      ) : (
        <Subtitle1 className={mergeClasses(styles.value, variantClass)}>
          {value}
        </Subtitle1>
      )}
      <div className={styles.sparkWrap}>
        <Sparkline points={sparkPoints} color={color} ariaLabel={`${label} trend`} />
      </div>
    </Card>
  );
};

export default React.memo(KpiCard);
