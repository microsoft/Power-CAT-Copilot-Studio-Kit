/**
 * KPIDetailsPage - Code app replacement for the MDA view
 * "Conversation KPIs › All Conversation KPIs".
 */

import {
  Body1,
  Title3,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { useFeatureTelemetry } from "../../shared/hooks/useFeatureTelemetry";
import KpiDetailsGrid from "./components/KpiDetailsGrid";

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100%",
    backgroundColor: tokens.colorNeutralBackground2,
  },
  content: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
    maxWidth: "1440px",
    width: "100%",
    marginLeft: "auto",
    marginRight: "auto",
    paddingTop: tokens.spacingVerticalM,
    paddingRight: tokens.spacingHorizontalXL,
    paddingBottom: tokens.spacingVerticalXL,
    paddingLeft: tokens.spacingHorizontalXL,
    boxSizing: "border-box",
  },
  title: { margin: 0 },
  description: { color: tokens.colorNeutralForeground3 },
});

export default function KPIDetailsPage() {
  useFeatureTelemetry("kpi-details", "KPI Details View");
  const styles = useStyles();

  return (
    <div className={styles.root}>
      <div className={styles.content}>
        <div>
          <Title3 as="h1" block className={styles.title}>KPI Details View</Title3>
          <Body1 as="p" block className={styles.description}>
            Conversation KPI records for every agent, one row per conversation.
          </Body1>
        </div>
        <KpiDetailsGrid />
      </div>
    </div>
  );
}
