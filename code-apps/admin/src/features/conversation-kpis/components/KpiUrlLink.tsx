/**
 * KpiUrlLink — uniform "open KPI record" link icon used everywhere we
 * surface a `kpiUrl` in the conversation-KPIs tabs. Replaces the older
 * mixed UX (some grids showed the word "Open", others showed a chain
 * icon). PBI renders the KPI URL with a small link / chain glyph so we
 * align on that.
 *
 * Renders an em-dash when `href` is empty / not a usable URL — that
 * matches the historical placeholder used by the grids and the PBI
 * pivot tables.
 */

import React from "react";
import { Link, tokens } from "@fluentui/react-components";
import { Link16Regular } from "@fluentui/react-icons";

export interface KpiUrlLinkProps {
  /** The KPI record URL (typically /main.aspx?pagetype=entityrecord...). */
  href: string | undefined | null;
  /** Optional aria-label override. Defaults to "Open KPI record". */
  ariaLabel?: string;
}

const EM_DASH = "\u2014";

function isUsableUrl(href: string | undefined | null): href is string {
  if (!href) return false;
  const trimmed = href.trim();
  if (!trimmed || trimmed === EM_DASH || trimmed === "#") return false;
  return true;
}

export const KpiUrlLink: React.FC<KpiUrlLinkProps> = ({ href, ariaLabel }) => {
  if (!isUsableUrl(href)) return <>{EM_DASH}</>;
  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel ?? "Open KPI record"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        color: tokens.colorBrandForegroundLink,
      }}
    >
      <Link16Regular />
    </Link>
  );
};

export default KpiUrlLink;
