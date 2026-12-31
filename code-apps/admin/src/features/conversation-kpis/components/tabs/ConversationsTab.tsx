/**
 * ConversationsTab - Per-conversation detail table.
 * Columns mirror the PBI "Conversation KPIs" page table.
 */

import React, { useMemo } from "react";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import type { ConversationRow } from "../../contracts/types";
import SimpleDataGrid from "../SimpleDataGrid";
import type { SimpleGridColumn } from "../SimpleDataGrid";
import PluginPendingBanner from "../PluginPendingBanner";
import KpiUrlLink from "../KpiUrlLink";

const ConversationsTab: React.FC = () => {
  const query = usePluginRows<ConversationRow>("listConversations");
  const rows = rowsOf(query.data);
  const isMock = query.data?.isMock ?? false;
  const truncated = query.data?.truncated ?? false;
  const isLoading = query.isLoading || query.isPending;

  const columns = useMemo<SimpleGridColumn<ConversationRow>[]>(
    () => [
      { key: "agent", label: "Agent", width: "200px", render: (r) => r.agent, searchValue: (r) => r.agent },
      { key: "conversationId", label: "Conversation ID", width: "170px", render: (r) => r.conversationId, searchValue: (r) => r.conversationId },
      { key: "channelId", label: "Channel ID", width: "140px", minWidth: "100px", render: (r) => r.channelId ?? "\u2014", searchValue: (r) => r.channelId ?? "" },
      { key: "aadObjectId", label: "AAD Object ID", width: "170px", minWidth: "110px", render: (r) => r.aadObjectId || "\u2014", searchValue: (r) => r.aadObjectId ?? "" },
      { key: "conversationDate", label: "Conversation date", width: "140px", render: (r) => new Date(r.conversationDate).toLocaleDateString(), searchValue: (r) => r.conversationDate },
      { key: "globalOutcome", label: "Global outcome", width: "140px", render: (r) => r.globalOutcome || "\u2014", searchValue: (r) => r.globalOutcome },
      { key: "sessions", label: "Sessions", width: "86px", alignment: "end", render: (r) => r.sessions.toLocaleString(), searchValue: (r) => String(r.sessions) },
      { key: "turns", label: "Turns", width: "72px", alignment: "end", render: (r) => r.turns.toLocaleString(), searchValue: (r) => String(r.turns) },
      { key: "csat", label: "CSAT", width: "72px", alignment: "end", render: (r) => (r.csat != null ? r.csat.toFixed(1) : "\u2014"), searchValue: (r) => String(r.csat ?? "") },
      {
        key: "kpiUrl",
        label: "KPI URL",
        width: "72px",
        render: (r) => <KpiUrlLink href={r.kpiUrl} ariaLabel="Open conversation KPI record" />,
        searchValue: () => "",
        sortable: false,
      },
    ],
    []
  );

  return (
    <div>
      <PluginPendingBanner isMock={isMock} truncated={truncated} />
      <SimpleDataGrid<ConversationRow>
        title="Conversations"
        tooltip="Per-conversation rows from the ConversationKpi plugin endpoint."
        columns={columns}
        data={rows}
        rowKey={(r) => r.conversationId}
        searchPlaceholder="Search conversations..."
        isLoading={isLoading}
      />
    </div>
  );
};

export default ConversationsTab;
