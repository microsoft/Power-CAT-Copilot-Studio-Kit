/**
 * PluginPendingBanner - Info banner shown above any detail table whose data
 * is either mocked (Dataverse fetch failed) or capped at the server-side
 * row limit. Drops automatically when both `isMock` and `truncated` are
 * false.
 */

import React from "react";
import { makeStyles, tokens, MessageBar, MessageBarBody } from "@fluentui/react-components";

export interface PluginPendingBannerProps {
  isMock: boolean;
  /**
   * `true` when the underlying scope held more rows than the server-side
   * row cap and only the most-recent slice was returned. UI surfaces a
   * "narrow your date range" hint so users know the visible data is a
   * sample, not the full set.
   */
  truncated?: boolean;
}

const useStyles = makeStyles({
  banner: {
    marginBottom: tokens.spacingVerticalM,
  },
});

const PluginPendingBanner: React.FC<PluginPendingBannerProps> = ({ isMock, truncated }) => {
  const styles = useStyles();
  if (isMock) {
    return (
      <MessageBar intent="warning" className={styles.banner}>
        <MessageBarBody>
          Showing illustrative placeholder rows because the live Dataverse fetch failed
          (network error, unauthorized, or timeout). Open the browser DevTools console
          for the underlying error. Real rows from <code>cat_copilotkpi</code> will appear
          here as soon as the call succeeds.
        </MessageBarBody>
      </MessageBar>
    );
  }
  if (truncated) {
    return (
      <MessageBar intent="info" className={styles.banner}>
        <MessageBarBody>
          Showing the most-recent rows only. The selected scope holds more data than
          the server-side fetch limit. Narrow the date range or filter by a single
          agent to see the complete set.
        </MessageBarBody>
      </MessageBar>
    );
  }
  return null;
};

export default React.memo(PluginPendingBanner);
