/**
 * UserPromptsTab - Single per-prompt detail table.
 *
 * Column order, formatting, and default sort intentionally mirror the PBI
 * "User Prompts" page (tableEx visual `c1d2e3f40516273849ac` under page
 * `7f4b9e2c1d6a8b3c5e70`) so the code-app rendering matches the source
 * report 1:1.
 */

import React, { useMemo } from "react";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import type { UserPromptRow } from "../../contracts/types";
import SimpleDataGrid from "../SimpleDataGrid";
import type { SimpleGridColumn } from "../SimpleDataGrid";
import PluginPendingBanner from "../PluginPendingBanner";
import KpiUrlLink from "../KpiUrlLink";

/** PBI format: "4/27/2026 2:47:52 PM" (US locale, date + time, no comma). */
function formatPbiDateTime(iso: string): string {
  if (!iso) return "\u2014";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toLocaleDateString("en-US");
  const time = d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  return `${date} ${time}`;
}

const UserPromptsTab: React.FC = () => {
  const query = usePluginRows<UserPromptRow>("listUserPrompts");
  const rows = rowsOf(query.data);
  const isMock = query.data?.isMock ?? false;
  const truncated = query.data?.truncated ?? false;
  const isLoading = query.isLoading || query.isPending;

  // PBI column order (left to right):
  //   Conversation ID | URL | Conversation Date | Agent | User Message | Agent Response
  // PBI sort: Conversation ID ascending (see visual.json sortDefinition).
  const columns = useMemo<SimpleGridColumn<UserPromptRow>[]>(
    () => [
      {
        key: "conversationId",
        label: "Conversation ID",
        width: "170px",
        render: (r) => r.conversationId || "\u2014",
        searchValue: (r) => r.conversationId,
      },
      {
        key: "kpiUrl",
        label: "URL",
        width: "64px",
        render: (r) => <KpiUrlLink href={r.kpiUrl} ariaLabel="Open conversation" />,
        searchValue: () => "",
        sortable: false,
      },
      {
        key: "conversationDate",
        label: "Conversation Date",
        width: "160px",
        render: (r) => formatPbiDateTime(r.conversationDate),
        searchValue: (r) => r.conversationDate,
      },
      { key: "agent", label: "Agent", width: "200px", render: (r) => r.agent, searchValue: (r) => r.agent },
      { key: "userMessage", label: "User Message", width: "300px", minWidth: "220px", render: (r) => r.userMessage, searchValue: (r) => r.userMessage },
      { key: "agentResponse", label: "Agent Response", width: "360px", minWidth: "240px", render: (r) => r.agentResponse, searchValue: (r) => r.agentResponse },
    ],
    []
  );

  return (
    <div>
      <PluginPendingBanner isMock={isMock} truncated={truncated} />
      <SimpleDataGrid<UserPromptRow>
        title="User Prompts"
        tooltip="Each user-initiated prompt paired with the agent's response."
        columns={columns}
        data={rows}
        rowKey={(r, i) => `${r.conversationId}-${i}`}
        searchPlaceholder="Search prompts..."
        isLoading={isLoading}
        initialSortColumn="conversationId"
        initialSortDir="asc"
      />
    </div>
  );
};

export default UserPromptsTab;
