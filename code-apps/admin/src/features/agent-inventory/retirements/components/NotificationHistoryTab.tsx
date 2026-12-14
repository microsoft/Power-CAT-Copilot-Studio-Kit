import { useMemo } from 'react';
import { Badge, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { BasicDataGrid } from '../../components/shared/BasicDataGrid';
import type { BasicDataGridColumn } from '../../components/shared/BasicDataGrid';
import ExportButton, { type ExportColumn } from '../../components/shared/ExportButton';
import { useAgentInventorySurfaceStyles } from '../../styles/surfaceStyles';
import type { RetirementNotification } from '../contracts/types';
import { useRetirementNotifications } from '../hooks/useModelRetirements';

function resultColor(result: RetirementNotification['result']) {
  if (result === 'Sent') return 'success' as const;
  if (result === 'Failed') return 'danger' as const;
  return 'informative' as const;
}

export function NotificationHistoryTab() {
  const surface = useAgentInventorySurfaceStyles();
  const query = useRetirementNotifications();
  const rows = useMemo(() => query.data ?? [], [query.data]);

  const columns = useMemo<BasicDataGridColumn<RetirementNotification>[]>(() => [
    { key: 'recipient', label: 'Recipient', width: '220px', sortable: true },
    { key: 'subject', label: 'Subject', width: '360px', sortable: true, truncate: true },
    { key: 'audience', label: 'Audience', width: '110px', sortable: true },
    {
      key: 'impactCount',
      label: 'Impacts',
      width: '90px',
      sortable: true,
      alignment: 'end',
    },
    {
      key: 'sentOn',
      label: 'Time',
      width: '170px',
      sortable: true,
      sortValue: (row) => row.sentOn ?? '',
      searchValue: (row) => (row.sentOn ? new Date(row.sentOn).toLocaleString() : ''),
      render: (row) => (row.sentOn ? new Date(row.sentOn).toLocaleString() : '—'),
    },
    { key: 'templateVersion', label: 'Template', width: '90px', sortable: true },
    {
      key: 'result',
      truncate: false,
      label: 'Result',
      width: '130px',
      sortable: true,
      render: (row) => (
        <Badge appearance="tint" size="small" color={resultColor(row.result)}>
          {row.result === 'Simulated' ? 'Simulated delivery' : row.result}
        </Badge>
      ),
    },
  ], []);

  const exportColumns: ExportColumn[] = [
    { key: 'recipient', header: 'Recipient', width: 30 },
    { key: 'subject', header: 'Subject', width: 50 },
    { key: 'audience', header: 'Audience', width: 12 },
    { key: 'impactCount', header: 'Impacts', width: 10 },
    { key: 'sentOn', header: 'Time', width: 22 },
    { key: 'templateVersion', header: 'Template', width: 10 },
    { key: 'result', header: 'Result', width: 14 },
  ];

  if (query.isLoading) return <Spinner label="Loading notification history…" />;
  if (query.isError) {
    return (
      <MessageBar intent="error">
        <MessageBarBody>Notification history could not be loaded.</MessageBarBody>
      </MessageBar>
    );
  }

  return (
    <BasicDataGrid
      title={`Notification history (${rows.length.toLocaleString()})`}
      subtitle="Audit trail of retirement notices. Simulated entries were recorded without sending email."
      columns={columns}
      records={rows}
      getRecordId={(row) => row.id}
      pageSize={25}
      searchPlaceholder="Search recipient or subject"
      emptyMessage="No notifications have been recorded yet."
      headerLayout="search-actions"
      cardClassName={surface.card}
      minimumGridWidth="1170px"
      actions={(
        <ExportButton
          data={rows as unknown as Record<string, unknown>[]}
          columns={exportColumns}
          filename="model-retirement-notifications"
          disabled={rows.length === 0}
          label="Export"
        />
      )}
    />
  );
}
