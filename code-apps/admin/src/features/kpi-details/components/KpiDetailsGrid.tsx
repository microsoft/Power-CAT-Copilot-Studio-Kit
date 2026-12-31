/**
 * KpiDetailsGrid - "All Conversation KPIs" grid rendered with the shared
 * FluentDataGrid in server mode (sorting, search and paging run in Dataverse).
 */

import React, { useMemo } from "react";
import {
  Badge,
  Body1,
  Button,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Spinner,
  Subtitle2,
  makeStyles,
  tokens,
  type BadgeProps,
} from "@fluentui/react-components";
import {
  ArrowSync20Regular,
  DocumentSearch20Regular,
  ErrorCircle20Regular,
} from "@fluentui/react-icons";
import FluentDataGrid, {
  type GridSortState,
} from "../../agent-insights-hub/components/FluentDataGrid";
import type { GridColumn } from "../../agent-insights-hub/contracts/types";
import { buildMdaUrl } from "../../../shared/utils/mda-navigation";
import { useKpiDetails } from "../hooks/useKpiDetails";
import type { KpiDetailsRow, KpiDetailsSortKey } from "../models/kpiDetailsTypes";
import KpiDetailsPagination from "./KpiDetailsPagination";

const useStyles = makeStyles({
  state: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "240px",
    gap: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    textAlign: "center",
  },
  stateIcon: { fontSize: "48px", color: tokens.colorNeutralForeground3 },
  errorIcon: { fontSize: "48px", color: tokens.colorPaletteRedForeground1 },
  stateText: { color: tokens.colorNeutralForeground3 },
  stack: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
});

const SORTABLE_KEYS = new Set<KpiDetailsSortKey>([
  "conversationId",
  "conversationDate",
  "outcome",
  "sessions",
  "csat",
  "turns",
]);

/** Badge colour by `cat_globaloutcomecode` (labels may be localized). */
const OUTCOME_BADGE_COLORS: Record<number, BadgeProps["color"]> = {
  1: "subtle",
  2: "success",
  3: "informative",
  4: "warning",
  5: "danger",
};

const EMPTY = "\u2014";

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatDateTime(iso: string): string {
  if (!iso) return EMPTY;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? EMPTY : dateTimeFormat.format(date);
}

function formatNumber(value: number | null): string {
  return value === null ? EMPTY : value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

const KpiDetailsGrid: React.FC = () => {
  const styles = useStyles();
  const kpi = useKpiDetails();

  const columns = useMemo<GridColumn<KpiDetailsRow>[]>(
    () => [
      {
        key: "conversationId",
        label: "Conversation ID",
        width: "280px",
        sortable: true,
        render: (row) => {
          const url = buildMdaUrl(`pagetype=entityrecord&etn=cat_copilotkpi&id=${encodeURIComponent(row.id)}`);
          return url ? (
            <Link href={url} target="_blank" rel="noopener noreferrer" title={row.conversationId}>
              {row.conversationId || EMPTY}
            </Link>
          ) : (
            row.conversationId || EMPTY
          );
        },
        // No hover popover here: it would wrap the link in a second
        // interactive element. The link's own text and title carry the ID.
        searchValue: () => "",
      },
      {
        key: "agent",
        label: "Agent",
        width: "220px",
        render: (row) => row.agent || EMPTY,
        searchValue: (row) => row.agent,
      },
      {
        key: "conversationDate",
        label: "Conversation Date",
        width: "170px",
        sortable: true,
        render: (row) => formatDateTime(row.conversationDate),
        searchValue: (row) => formatDateTime(row.conversationDate),
      },
      {
        key: "outcome",
        label: "Global Outcome",
        width: "160px",
        sortable: true,
        render: (row) =>
          row.outcome ? (
            <Badge
              appearance="tint"
              size="small"
              color={(row.outcomeCode !== null && OUTCOME_BADGE_COLORS[row.outcomeCode]) || "informative"}
            >
              {row.outcome}
            </Badge>
          ) : (
            EMPTY
          ),
        searchValue: (row) => row.outcome,
      },
      {
        key: "sessions",
        label: "Sessions",
        width: "100px",
        sortable: true,
        alignment: "end",
        render: (row) => formatNumber(row.sessions),
        searchValue: (row) => formatNumber(row.sessions),
      },
      {
        key: "csat",
        label: "CSAT",
        width: "90px",
        sortable: true,
        alignment: "end",
        render: (row) => formatNumber(row.csat),
        searchValue: (row) => formatNumber(row.csat),
      },
      {
        key: "turns",
        label: "Turns",
        width: "90px",
        sortable: true,
        alignment: "end",
        render: (row) => formatNumber(row.turns),
        searchValue: (row) => formatNumber(row.turns),
      },
    ],
    [],
  );

  const sortState: GridSortState = {
    sortColumn: kpi.query.sortKey,
    sortDirection: kpi.query.sortDirection,
  };

  let bodyOverride: React.ReactNode;
  if (kpi.isLoading) {
    bodyOverride = (
      <div className={styles.state}>
        <Spinner size="medium" label="Loading conversation KPIs..." />
      </div>
    );
  } else if (kpi.error && kpi.rows.length === 0) {
    bodyOverride = (
      <div className={styles.state} role="alert">
        <ErrorCircle20Regular className={styles.errorIcon} aria-hidden="true" />
        <Subtitle2>Conversation KPIs could not be loaded</Subtitle2>
        <Body1 className={styles.stateText}>{kpi.error.message}</Body1>
        <Button
          appearance="primary"
          disabledFocusable={kpi.isFetching}
          icon={kpi.isFetching ? <Spinner size="tiny" /> : undefined}
          onClick={() => void kpi.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  } else if (kpi.rows.length === 0 && !kpi.isFetching) {
    bodyOverride = (
      <div className={styles.state}>
        <DocumentSearch20Regular className={styles.stateIcon} aria-hidden="true" />
        <Subtitle2>
          {kpi.query.search ? "No conversation KPIs match your search" : "No conversation KPIs found"}
        </Subtitle2>
        {kpi.query.search && (
          <Body1 className={styles.stateText}>
            Search matches any part of an agent name, or the start of a conversation ID (start with * to match any part of the ID).
          </Body1>
        )}
      </div>
    );
  }

  return (
    <div className={styles.stack}>
      {kpi.error && kpi.rows.length > 0 && (
        <MessageBar intent="error">
          <MessageBarBody>
            The latest records could not be loaded. Showing the previously loaded page.
          </MessageBarBody>
          <MessageBarActions>
            <Button size="small" disabledFocusable={kpi.isFetching} onClick={() => void kpi.refetch()}>
              Retry
            </Button>
          </MessageBarActions>
        </MessageBar>
      )}
      {kpi.agentNamesError && (
        <MessageBar intent="warning">
          <MessageBarBody>Agent names could not be loaded.</MessageBarBody>
          <MessageBarActions>
            <Button size="small" onClick={() => void kpi.refetchAgentNames()}>
              Retry
            </Button>
          </MessageBarActions>
        </MessageBar>
      )}
    <FluentDataGrid<KpiDetailsRow>
      title="All Conversation KPIs"
      titleTooltip="Conversation KPI records from Dataverse. Search by conversation ID or agent name. Sorting, search and paging run on the server, one sort column at a time."
      columns={columns}
      data={kpi.rows}
      rowKey={(row) => row.id}
      searchPlaceholder="Search conversation ID or agent"
      actions={
        <Button
          appearance="subtle"
          size="small"
          icon={<ArrowSync20Regular />}
          aria-label="Refresh conversation KPIs"
          disabledFocusable={kpi.isFetching}
          onClick={() => void kpi.refetch()}
        />
      }
      serverMode={{
        sortState,
        onSortChange: (next) => {
          const key = next.sortColumn as KpiDetailsSortKey;
          if (SORTABLE_KEYS.has(key)) kpi.setSort(key, next.sortDirection);
        },
        search: kpi.searchInput,
        onSearchChange: kpi.setSearchInput,
        bodyOverride,
        footer: (
          <KpiDetailsPagination
            pageIndex={kpi.pageIndex}
            pageSize={kpi.query.pageSize}
            rowCount={kpi.rows.length}
            hasNextPage={kpi.hasNextPage}
            isFetching={kpi.isFetching}
            onPreviousPage={kpi.goToPreviousPage}
            onNextPage={kpi.goToNextPage}
            onPageSizeChange={kpi.setPageSize}
          />
        ),
      }}
    />
    </div>
  );
};

export default KpiDetailsGrid;
