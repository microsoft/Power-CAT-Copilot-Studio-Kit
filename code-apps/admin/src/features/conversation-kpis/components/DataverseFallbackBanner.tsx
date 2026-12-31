/**
 * DataverseFallbackBanner - Shown above the KPI sidebar when the live
 * Dataverse query for cat_transcriptmetrics fails OR returns no rows
 * and the page is rendering generated sample numbers instead.
 *
 * Drops automatically once the real query returns rows.
 */

import React from "react";
import { makeStyles, tokens, MessageBar, MessageBarBody, MessageBarTitle } from "@fluentui/react-components";

export interface DataverseFallbackBannerProps {
  isMock: boolean;
}

const useStyles = makeStyles({
  banner: {
    marginBottom: tokens.spacingVerticalM,
  },
});

const DataverseFallbackBanner: React.FC<DataverseFallbackBannerProps> = ({ isMock }) => {
  const styles = useStyles();
  if (!isMock) return null;
  return (
    <MessageBar intent="warning" className={styles.banner}>
      <MessageBarBody>
        <MessageBarTitle>Showing sample data</MessageBarTitle>
        {" "}Couldn&apos;t reach Dataverse (running locally without auth, or the
        cat_transcriptmetrics table is empty). All KPIs and series below are
        illustrative until a live connection is available.
      </MessageBarBody>
    </MessageBar>
  );
};

export default React.memo(DataverseFallbackBanner);
