import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Body1,
  Button,
  Caption1,
  Card,
  Combobox,
  DataGrid,
  DataGridBody,
  DataGridCell,
  DataGridHeader,
  DataGridHeaderCell,
  DataGridRow,
  FluentProvider,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Option,
  SearchBox,
  Skeleton,
  SkeletonItem,
  Spinner,
  Subtitle2,
  Tooltip,
  createTableColumn,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import type { SortDirection, TableColumnDefinition, TableColumnId, TableColumnSizingOptions } from "@fluentui/react-components";
import { ArrowSync20Regular, BotSparkle24Color, BotSparkle24Regular, History20Regular } from "@fluentui/react-icons";
import { GridPagination } from "../../../../shared/components/GridPagination";
import { responseAnalyzerReviewTheme } from "../theme";
import { formatRelativeReviewDate } from "../../../agent-review-tool/utils/reviewGridFormat";
import type { Benchmark, ResponseTimeAgent } from "../models/types";
import { FEATURE_NAME, FEATURE_PATH, START_ACTION, WAIT_BETWEEN_RUNS_MINUTES, poweredByLabel } from "../models/types";
import { useAgentLiveDetails, useAgents, useBenchmarks, useCurrentEnvironmentId, useEnvironments, useResponseTimeSettings } from "../hooks/useResponseTime";
import { useMeasuredWidth } from "../hooks/useMeasuredWidth";
import { NARROW_MEDIA } from "../hooks/useMediaQuery";
import { useResponseAnalyzerRunner } from "../context/responseAnalyzerRunnerContext";
import { ErrorDetails, PageHeader, ScreenSection } from "./shared";
import type { UiState } from "./shared";

/** Settings opens the Response Analyzer Setup page (same layout as Advanced Testing's Setup). */
const SETUP_PATH = `/advanced-testing/${FEATURE_PATH}/setup`;

const DEFAULT_PAGE_SIZE = 10;
const ENVIRONMENT_STORAGE_KEY = "copilotStudioKit.responseAnalyzer.environmentId";
const SEARCH_STORAGE_KEY = "copilotStudioKit.responseAnalyzer.agentSearch";
const PAGE_STORAGE_KEY = "copilotStudioKit.responseAnalyzer.agentPage";
const SORT_STORAGE_KEY = "copilotStudioKit.responseAnalyzer.agentSort";

function readSession(key: string): string | null {
  try { return sessionStorage.getItem(key); } catch { return null; }
}

function writeSession(key: string, value: string) {
  // Storage can be unavailable (privacy settings); the value then lasts until the page reloads.
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch { /* ignored */ }
}

function readPage(): { index: number; size: number } {
  const [index, size] = (readSession(PAGE_STORAGE_KEY) ?? "").split(",").map(Number);
  return { index: Number.isInteger(index) && index >= 0 ? index : 0, size: Number.isInteger(size) && size > 0 ? size : DEFAULT_PAGE_SIZE };
}

type AgentSort = { sortColumn: TableColumnId | undefined; sortDirection: SortDirection };

/** The remembered sort ("column,direction"); an unknown column (e.g. renamed) means no sort. */
function readSort(): AgentSort {
  const [column, direction] = (readSession(SORT_STORAGE_KEY) ?? "").split(",");
  return column && column in SORT_COMPARE
    ? { sortColumn: column, sortDirection: direction === "descending" ? "descending" : "ascending" }
    : { sortColumn: undefined, sortDirection: "ascending" };
}

const sameId = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

interface AgentRow {
  agent: ResponseTimeAgent;
  tests: Benchmark[];
  lastAnalyzed: Date | undefined;
}

// Column widths at the narrowest layout (px); wider cards scale them up together.
const BASE_COLUMNS = {
  name: { width: 360, minWidth: 200 },
  poweredBy: { width: 150, minWidth: 120 },
  lastAnalyzed: { width: 140, minWidth: 110 },
  analyze: { width: 140, minWidth: 120 },
  runs: { width: 140, minWidth: 110 },
};
const BASE_TOTAL = Object.values(BASE_COLUMNS).reduce((sum, c) => sum + c.width, 0);

// Model Assessment search scope (review theme corners, Model Assessment font), shared by the environment picker so both match.
const TOOLBAR_THEME = responseAnalyzerReviewTheme;

// Agent Review Tool layout (environment picker and search above a bordered grid, Analyze / Runs buttons per agent).
const useStyles = makeStyles({
  toolbar: { display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: tokens.spacingHorizontalL },
  // Title of the grid, left of the toolbar actions.
  toolbarTitle: { marginRight: "auto" },
  env: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS, [NARROW_MEDIA]: { flex: "1 1 100%", minWidth: 0 } },
  envPicker: { minWidth: "240px", [NARROW_MEDIA]: { minWidth: 0, width: "100%" } },
  searchScope: { width: "300px", minWidth: 0, maxWidth: "100%", [NARROW_MEDIA]: { width: "100%" } },
  search: { width: "100%", minWidth: 0, maxWidth: "400px", boxSizing: "border-box" },
  gridCard: {
    padding: 0, gap: 0, overflow: "hidden", minWidth: 0, borderRadius: tokens.borderRadiusLarge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  scroll: { width: "100%", overflowX: "auto" },
  row: { height: "60px" },
  nameCell: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, minWidth: 0, width: "100%" },
  nameIcon: { width: "36px", height: "36px", flexShrink: 0, marginLeft: tokens.spacingHorizontalS, borderRadius: tokens.borderRadiusMedium, objectFit: "cover" },
  nameHeader: { marginLeft: tokens.spacingHorizontalS },
  nameText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
  badge: { whiteSpace: "nowrap" },
  actionButton: { minWidth: "96px", whiteSpace: "nowrap" },
  // About the width of "3 days ago" while the runs load.
  dateSkeleton: { width: "72px" },
  muted: { color: tokens.colorNeutralForeground3 },
  center: { display: "flex", justifyContent: "center", padding: tokens.spacingVerticalXXL },
  empty: { display: "flex", flexDirection: "column", alignItems: "center", gap: tokens.spacingVerticalS, padding: tokens.spacingVerticalXXL, textAlign: "center" },
  // Message bar text: long service text wraps instead of widening the page.
  messageBody: { minWidth: 0, overflowWrap: "anywhere" },
});

const SORT_COMPARE: Record<string, (a: AgentRow, b: AgentRow) => number> = {
  name: (a, b) => a.agent.name.localeCompare(b.agent.name),
  poweredBy: (a, b) => poweredByLabel(a.agent).localeCompare(poweredByLabel(b.agent)),
  lastAnalyzed: (a, b) => (a.lastAnalyzed?.getTime() ?? 0) - (b.lastAnalyzed?.getTime() ?? 0),
};

interface AgentsViewProps {
  onAnalyze: (agentId: string) => void;
  onOpenResults: (benchmarkId: string) => void;
}

/**
 * Landing view: the agents of one environment (the current environment by default), each with **Analyze** (start a
 * new response test) and **Runs** (its existing tests). Laid out like the Agent Review Tool agents grid.
 */
export function AgentsView({ onAnalyze, onOpenResults }: AgentsViewProps) {
  const styles = useStyles();
  const runner = useResponseAnalyzerRunner();
  const environmentsQuery = useEnvironments();
  const testsQuery = useBenchmarks();
  // Until every agent's runs are read, View and Last analyzed show that they're loading (not "no runs" / "Never").
  const runsLoading = testsQuery.isPending && testsQuery.fetchStatus !== "idle";
  const { data: currentEnvironmentId } = useCurrentEnvironmentId();
  const { settings } = useResponseTimeSettings();
  const navigate = useNavigate();

  // Kept for the browser session, so coming back from Analyze, a run's results or Settings shows the same environment,
  // search text, sort and page.
  const [pickedEnvironmentId, setPickedEnvironmentId] = useState<string | null>(() => readSession(ENVIRONMENT_STORAGE_KEY));
  const [envQuery, setEnvQuery] = useState<string | null>(null);
  const [search, setSearchState] = useState(() => readSession(SEARCH_STORAGE_KEY) ?? "");
  const [pageIndex, setPageIndexState] = useState(() => readPage().index);
  const [pageSize, setPageSizeState] = useState(() => readPage().size);
  const setSearch = (value: string) => { setSearchState(value); writeSession(SEARCH_STORAGE_KEY, value); };
  const setPageIndex = (index: number) => { setPageIndexState(index); writeSession(PAGE_STORAGE_KEY, `${index},${pageSize}`); };
  // A new page size starts again at the first page.
  const setPageSize = (size: number) => { setPageSizeState(size); setPageIndexState(0); writeSession(PAGE_STORAGE_KEY, `0,${size}`); };

  // Environments with Dataverse the user can open; the app's own environment first.
  const environments = useMemo(() => (environmentsQuery.data ?? [])
    .map((e) => ({ id: e.id.toLowerCase(), name: e.name, current: sameId(e.id, currentEnvironmentId), label: sameId(e.id, currentEnvironmentId) ? `${e.name} (current)` : e.name }))
    .sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name)), [environmentsQuery.data, currentEnvironmentId]);

  // A remembered environment that no longer has agents falls back to the current one.
  const pickedKnown = pickedEnvironmentId && (environments.length === 0 || environments.some((e) => e.id === pickedEnvironmentId)) ? pickedEnvironmentId : null;
  const environmentId = pickedKnown ?? currentEnvironmentId?.toLowerCase() ?? environments[0]?.id ?? null;
  const environment = environments.find((e) => e.id === environmentId);
  // The chosen environment's agents, read live from its bots table (current names and published state).
  const agentsQuery = useAgents(environments.length ? environmentId : null);

  const testsByAgent = useMemo(() => {
    const map = new Map<string, Benchmark[]>();
    for (const t of testsQuery.data ?? []) {
      const list = map.get(t.agentId) ?? [];
      list.push(t);
      map.set(t.agentId, list);
    }
    for (const list of map.values()) list.sort((a, b) => b.startedOn.localeCompare(a.startedOn));
    return map;
  }, [testsQuery.data]);

  const environmentAgents = useMemo(() => agentsQuery.data ?? [], [agentsQuery.data]);
  const { data: live } = useAgentLiveDetails(environmentAgents.map((a) => ({ agentId: a.id, environmentUrl: a.environmentUrl })));
  const icons = live?.icons;

  const rows = useMemo<AgentRow[]>(() => {
    const term = search.trim().toLowerCase();
    return environmentAgents
      .filter((a) => !term || a.name.toLowerCase().includes(term))
      .map((agent) => {
        const tests = testsByAgent.get(agent.id) ?? [];
        return { agent, tests, lastAnalyzed: tests[0] ? new Date(tests[0].startedOn) : undefined };
      })
      .sort((a, b) => a.agent.name.localeCompare(b.agent.name));
  }, [environmentAgents, testsByAgent, search]);

  // Sorting applies to every agent, then the page is cut (the grid would otherwise sort only the current page).
  const [sortState, setSortStateValue] = useState<AgentSort>(readSort);
  const setSortState = (next: AgentSort) => {
    setSortStateValue(next);
    writeSession(SORT_STORAGE_KEY, next.sortColumn === undefined ? "" : `${String(next.sortColumn)},${next.sortDirection}`);
  };
  const sortedRows = useMemo(() => {
    const compare = SORT_COMPARE[String(sortState.sortColumn)];
    if (!compare) return rows;
    const sorted = [...rows].sort(compare);
    return sortState.sortDirection === "descending" ? sorted.reverse() : sorted;
  }, [rows, sortState]);
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const currentPage = Math.min(pageIndex, pageCount - 1);
  const pageRows = sortedRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  // Columns grow in proportion to fill the card (Fluent would otherwise stretch only the last column).
  const [gridRef, gridWidth] = useMeasuredWidth<HTMLDivElement>();
  const scale = gridWidth > BASE_TOTAL ? (gridWidth - 4) / BASE_TOTAL : 1;
  const columnSizing: TableColumnSizingOptions = Object.fromEntries(
    Object.entries(BASE_COLUMNS).map(([id, c]) => [id, { defaultWidth: Math.floor(c.width * scale), minWidth: c.minWidth }]),
  );

  const columns: TableColumnDefinition<AgentRow>[] = [
    createTableColumn<AgentRow>({
      columnId: "name",
      compare: SORT_COMPARE.name,
      renderHeaderCell: () => <span className={styles.nameHeader}>Name</span>,
      renderCell: ({ agent }) => (
        <div className={styles.nameCell}>
          {icons?.[agent.id]
            ? <img src={icons[agent.id]} alt="" className={styles.nameIcon} />
            : <BotSparkle24Regular className={styles.nameIcon} aria-hidden />}
          <span className={styles.nameText} title={agent.name}>{agent.name}</span>
        </div>
      ),
    }),
    createTableColumn<AgentRow>({
      columnId: "poweredBy",
      compare: SORT_COMPARE.poweredBy,
      renderHeaderCell: () => "Powered by",
      renderCell: ({ agent }) => (
        <Badge appearance="tint" color="subtle" size="small" shape="circular" className={styles.badge}>{poweredByLabel(agent)}</Badge>
      ),
    }),
    createTableColumn<AgentRow>({
      columnId: "lastAnalyzed",
      compare: SORT_COMPARE.lastAnalyzed,
      renderHeaderCell: () => "Last analyzed",
      renderCell: ({ lastAnalyzed }) => (runsLoading
        ? <Skeleton aria-label="Loading" className={styles.dateSkeleton}><SkeletonItem size={12} /></Skeleton>
        : <Caption1>{formatRelativeReviewDate(lastAnalyzed)}</Caption1>),
    }),
    createTableColumn<AgentRow>({
      columnId: "analyze",
      renderHeaderCell: () => "Analyze",
      renderCell: ({ agent }) => {
        const button = (
          <Button className={styles.actionButton} icon={<BotSparkle24Color />} disabledFocusable={Boolean(agent.notRunnableReason)}
            aria-label={`${START_ACTION} ${agent.name}`} onClick={() => onAnalyze(agent.id)}>
            {START_ACTION}
          </Button>
        );
        return agent.notRunnableReason
          ? <Tooltip content={agent.notRunnableReason} relationship="description" withArrow>{button}</Tooltip>
          : button;
      },
    }),
    createTableColumn<AgentRow>({
      columnId: "runs",
      renderHeaderCell: () => "Runs",
      renderCell: ({ agent, tests }) => {
        // The newest finished analysis opens its results; with only running analyses, the newest one's progress dialog.
        const latestFinished = tests.find((t) => t.status !== "running");
        const latest = tests[0];
        if (runsLoading) {
          return (
            <Button appearance="outline" className={styles.actionButton} icon={<Spinner size="extra-tiny" />} disabledFocusable
              aria-label={`Loading runs of ${agent.name}`}>
              View
            </Button>
          );
        }
        return (
          <Button appearance="outline" className={styles.actionButton} icon={<History20Regular />} disabled={!latest}
            aria-label={latestFinished ? `View the latest run of ${agent.name}` : latest ? `View the progress of the run in progress for ${agent.name}` : `No runs yet for ${agent.name}`}
            onClick={() => (latestFinished ? onOpenResults(latestFinished.id) : latest && runner.track(latest))}>
            {tests.length > 0 ? `View (${tests.length})` : "View"}
          </Button>
        );
      },
    }),
  ];

  // Environments first, then the chosen environment's agents.
  const loading = environmentsQuery.isLoading || agentsQuery.isLoading;
  const loadError = environmentsQuery.error ?? agentsQuery.error;
  const retryLoad = () => { if (environmentsQuery.isError) void environmentsQuery.refetch(); else void agentsQuery.refetch(); };
  const uiState: UiState = loading ? "loading" : loadError ? "error" : rows.length === 0 ? "empty" : "ready";

  return (
    <ScreenSection screenId="response-time-agents" uiState={uiState} label={`${FEATURE_NAME} agents`}>
      <PageHeader
        onSettings={() => navigate(SETUP_PATH)}
        help={
          <Body1>
            <strong>Analyze</strong> sends up to {settings.maxPrompts} prompts to an agent {settings.runCount} times, {WAIT_BETWEEN_RUNS_MINUTES === 1 ? "1 minute" : `${WAIT_BETWEEN_RUNS_MINUTES} minutes`} apart, to
            show which prompts respond at an inconsistent speed. <strong>View</strong> opens the agent&apos;s latest results. Change the
            number of prompts and runs in <strong>Settings</strong>.
          </Body1>
        }
      />

      {testsQuery.isError && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody className={styles.messageBody}>
            <MessageBarTitle>Earlier runs couldn&apos;t be loaded</MessageBarTitle>
            {testsQuery.error.message}
            <ErrorDetails error={testsQuery.error} />
          </MessageBarBody>
          <MessageBarActions><Button onClick={() => testsQuery.refetch()}>Retry</Button></MessageBarActions>
        </MessageBar>
      )}

      <div className={styles.toolbar}>
        <Subtitle2 as="h2" className={styles.toolbarTitle}>Agents</Subtitle2>
        <Tooltip content="Refresh" relationship="label" withArrow>
          <Button appearance="subtle" icon={<ArrowSync20Regular />} aria-label="Refresh agents and runs"
            disabledFocusable={environmentsQuery.isFetching || agentsQuery.isFetching || testsQuery.isFetching}
            onClick={() => { void (environmentsQuery.isError ? environmentsQuery.refetch() : agentsQuery.refetch()); void testsQuery.refetch(); }} />
        </Tooltip>
        <div className={styles.env}>
          <FluentProvider theme={TOOLBAR_THEME} applyStylesToPortals={false} style={{ backgroundColor: "transparent" }}>
          <Combobox
            className={styles.envPicker}
            inlinePopup
            aria-label="Environment"
            placeholder="Current environment"
            disabled={environments.length === 0}
            value={envQuery ?? environment?.label ?? ""}
            selectedOptions={environmentId ? [environmentId] : []}
            onChange={(e) => setEnvQuery(e.target.value)}
            onBlur={() => setEnvQuery(null)}
            onOptionSelect={(_, d) => {
              if (!d.optionValue) return;
              setPickedEnvironmentId(d.optionValue);
              writeSession(ENVIRONMENT_STORAGE_KEY, d.optionValue);
              setEnvQuery(null);
              setPageIndex(0);
            }}
          >
            {environments
              .filter((e) => !envQuery || e.label.toLowerCase().includes(envQuery.trim().toLowerCase()))
              .map((e) => <Option key={e.id} value={e.id} text={e.label}>{e.label}</Option>)}
          </Combobox>
          </FluentProvider>
        </div>
        {/* Same search scope as Model Assessment: review theme corners, Model Assessment font. */}
        <FluentProvider theme={TOOLBAR_THEME}
          applyStylesToPortals={false} className={styles.searchScope} style={{ backgroundColor: "transparent" }}>
          <SearchBox className={styles.search} aria-label="Search agents" placeholder="Search agents..." value={search}
            disabled={environmentAgents.length === 0} onChange={(_, d) => { setSearch(d.value); setPageIndex(0); }} />
        </FluentProvider>
      </div>

      <Card className={styles.gridCard}>
        {loading ? (
          <div className={styles.center}><Spinner label={environmentsQuery.isLoading ? "Loading environments" : "Loading agents"} /></div>
        ) : loadError ? (
          <div className={styles.empty}>
            <Subtitle2>{environmentsQuery.isError ? "Environments couldn't be loaded" : "Agents couldn't be loaded"}</Subtitle2>
            <Body1 className={styles.muted}>{loadError.message}</Body1>
            <ErrorDetails error={loadError} />
            <Button appearance="primary" onClick={retryLoad}>Retry</Button>
          </div>
        ) : rows.length === 0 ? (
          <div className={styles.empty}>
            <Subtitle2>{search ? "No agents match your search" : "No agents in this environment"}</Subtitle2>
            <Body1 className={styles.muted}>
              {search ? "Try another name." : "This environment has no active Copilot Studio agents. Pick another environment."}
            </Body1>
          </div>
        ) : (
          <>
            <div className={styles.scroll} ref={gridRef}>
              {/* Re-created when the card width changes so the scaled default widths apply. */}
              <DataGrid key={Math.round(scale * 100)} items={pageRows} columns={columns} sortable resizableColumns columnSizingOptions={columnSizing}
                sortState={sortState} onSortChange={(_, next) => { setSortState(next); setPageIndex(0); }}
                getRowId={(r: AgentRow) => r.agent.id} aria-label={`Agents in ${environment?.name ?? "the environment"}`}>
                <DataGridHeader>
                  <DataGridRow>{({ renderHeaderCell }) => <DataGridHeaderCell>{renderHeaderCell()}</DataGridHeaderCell>}</DataGridRow>
                </DataGridHeader>
                <DataGridBody<AgentRow>>
                  {({ item, rowId }) => (
                    <DataGridRow<AgentRow> key={rowId} className={styles.row}>
                      {({ renderCell }) => <DataGridCell>{renderCell(item)}</DataGridCell>}
                    </DataGridRow>
                  )}
                </DataGridBody>
              </DataGrid>
            </div>
            <GridPagination totalRecords={sortedRows.length} currentPage={currentPage} pageSize={pageSize} itemName={["agent", "agents"]}
              onPageChange={setPageIndex} onPageSizeChange={setPageSize} />
          </>
        )}
      </Card>
    </ScreenSection>
  );
}
