/**
 * SimpleDataGrid - Lightweight Fluent v9 DataGrid wrapper.
 *
 * Renders inside a Card with: title, optional toolbar, search box, sortable
 * columns, client-side pagination. Designed for the per-tab detail tables
 * on the Conversation KPIs page.
 */

import React, { useMemo, useState, useCallback, useEffect, useRef } from "react";
import {
  makeStyles,
  tokens,
  Card,
  CardHeader,
  Subtitle2,
  Body1,
  Body1Strong,
  Button,
  SearchBox,
  Spinner,
  Tooltip,
  DataGrid,
  DataGridHeader,
  DataGridHeaderCell,
  DataGridRow,
  DataGridBody,
  DataGridCell,
  createTableColumn,
  mergeClasses,
} from "@fluentui/react-components";
import type {
  SortDirection,
  TableColumnId,
  TableColumnDefinition,
  TableColumnSizingOptions,
  TableRowData,
} from "@fluentui/react-components";
import { ChevronLeft16Regular, ChevronRight16Regular } from "@fluentui/react-icons";
import { DEFAULT_PAGE_SIZE } from "../contracts/types";
import InfoTooltip from "./InfoTooltip";

export interface SimpleGridColumn<T> {
  key: string;
  label: string;
  /** Initial pixel width used by the resizable DataGrid column. */
  width?: string;
  /** Minimum pixel width allowed while resizing. */
  minWidth?: string;
  alignment?: "start" | "end";
  sortable?: boolean;
  render: (item: T) => React.ReactNode;
  /** String used for sorting + search. Defaults to render's string content. */
  searchValue?: (item: T) => string;
}

export interface SimpleDataGridProps<T extends object> {
  title: string;
  tooltip?: string;
  columns: SimpleGridColumn<T>[];
  data: T[];
  rowKey: (row: T, index: number) => string;
  pageSize?: number;
  searchPlaceholder?: string;
  toolbar?: React.ReactNode;
  emptyMessage?: string;
  /**
   * When true, the grid body is replaced by a centered spinner. Use this
   * while the underlying React Query is in flight so the section signals
   * "loading in background" instead of looking like an empty table.
   */
  isLoading?: boolean;
  /**
   * Optional initial sort column key. When provided, the grid renders
   * pre-sorted by this column on first render (the user can still click
   * any header to override). Matches the PBI report's default sort.
   */
  initialSortColumn?: string;
  /** Direction for `initialSortColumn`. Defaults to "asc". */
  initialSortDir?: "asc" | "desc";
  /**
   * Optional row-scope hover tooltip. When set, every cell uses the
   * returned string as its native browser `title` (multi-line via `\n`)
   * instead of the per-cell search value. Mirrors the PBI tableEx
   * "row context" tooltip that lists every column's value when a user
   * hovers any cell in a row. Render blanks as em-dash, never as the
   * literal string "(Blank)".
   */
  rowTitle?: (row: T) => string;
}

const useStyles = makeStyles({
  card: { width: "100%" },
  headerRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    flexWrap: "wrap",
    width: "100%",
  },
  titleArea: {
    flex: "1 1 auto",
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
  actionsArea: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    flexShrink: 0,
  },
  searchBox: {
    minWidth: "200px",
    maxWidth: "300px",
  },
  gridWrapper: {
    overflowX: "auto",
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalM,
  },
  dataGrid: {
    width: "100%",
    "& .fui-TableResizeHandle": {
      opacity: "0 !important",
    },
    "& .fui-TableResizeHandle::after": {
      display: "none !important",
    },
  },
  cellContent: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
  },
  alignEnd: {
    textAlign: "end",
    justifyContent: "flex-end",
  },
  alignEndHeaderButton: {
    justifyContent: "flex-end",
    textAlign: "end",
  },
  headerButton: {
    width: "100%",
    minWidth: 0,
    overflow: "hidden",
    whiteSpace: "nowrap",
    "&.fui-DataGridHeaderCell__button": {
      resize: "none",
    },
  },
  headerText: {
    display: "block",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  sortableHeader: {
    cursor: "pointer",
  },
  staticHeader: {
    cursor: "default",
  },
  pagination: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalS,
    paddingRight: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalS,
  },
  pageInfo: {
    color: tokens.colorNeutralForeground3,
  },
  emptyState: {
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalXXL,
    textAlign: "center",
    color: tokens.colorNeutralForeground3,
  },
  loaderOverlay: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalXXL,
    width: "100%",
  },
});

function defaultSearchValue<T>(col: SimpleGridColumn<T>, row: T): string {
  if (col.searchValue) return col.searchValue(row);
  const v = col.render(row);
  if (typeof v === "string" || typeof v === "number") return String(v);
  return "";
}

function parsePixelWidth(value: string | undefined): number | undefined {
  if (!value?.endsWith("px")) return undefined;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

interface ColumnWidth {
  defaultWidth: number;
  minWidth: number;
}

const GRID_CELL_HORIZONTAL_PADDING = 16;
/** Fluent sort arrow plus its gap, shown on the sorted column header. */
const SORT_ICON_WIDTH = 28;
/** Body1Strong: fontSizeBase300 (14px), semibold. */
const HEADER_FONT = '600 14px "Segoe UI", "Segoe UI Web (West European)", -apple-system, sans-serif';

let measureContext: CanvasRenderingContext2D | null | undefined;
/** Rendered width of a header label (falls back to an estimate without canvas). */
function measureHeaderText(text: string): number {
  if (measureContext === undefined) {
    measureContext =
      typeof document !== "undefined"
        ? document.createElement("canvas").getContext("2d")
        : null;
    if (measureContext) measureContext.font = HEADER_FONT;
  }
  return measureContext
    ? Math.ceil(measureContext.measureText(text).width)
    : Math.ceil(text.length * 7.5);
}

function keepPresortedOrder(a: unknown, b: unknown): number {
  return a === b ? 0 : 0;
}

function fitColumnWidths(widths: ColumnWidth[], availableWidth: number): number[] {
  const desiredTotal = widths.reduce((total, width) => total + width.defaultWidth, 0);
  const minimumTotal = widths.reduce((total, width) => total + width.minWidth, 0);
  const targetWidth = Math.max(0, Math.floor(availableWidth));

  if (targetWidth <= 0) {
    return widths.map((width) => width.defaultWidth);
  }
  if (minimumTotal >= targetWidth) {
    return widths.map((width) => width.minWidth);
  }

  const distributableWidth = targetWidth - minimumTotal;
  const flexibleWidth = desiredTotal - minimumTotal;
  if (flexibleWidth <= 0) {
    const widthPerColumn = distributableWidth / widths.length;
    return widths.map((width) => width.minWidth + widthPerColumn);
  }

  const fittedWidths = widths.map(
    (width) =>
      width.minWidth +
      (distributableWidth * (width.defaultWidth - width.minWidth)) / flexibleWidth,
  );

  const roundedWidths = fittedWidths.map(Math.floor);
  let remainingPixels =
    targetWidth - roundedWidths.reduce((total, width) => total + width, 0);
  const remainderOrder = fittedWidths
    .map((width, index) => ({ index, remainder: width - roundedWidths[index] }))
    .sort((a, b) => b.remainder - a.remainder);

  for (let index = 0; index < remainderOrder.length && remainingPixels > 0; index += 1) {
    roundedWidths[remainderOrder[index].index] += 1;
    remainingPixels -= 1;
  }

  return roundedWidths;
}

interface GridCellContentProps {
  children: React.ReactNode;
  className: string;
  fullText: string;
}

const GridCellContent: React.FC<GridCellContentProps> = ({
  children,
  className,
  fullText,
}) => {
  const content = <span className={className}>{children}</span>;
  if (!fullText.trim()) return content;

  return (
    <Tooltip content={fullText} relationship="description" withArrow>
      {content}
    </Tooltip>
  );
};

function SimpleDataGridInner<T extends object>({
  title,
  tooltip,
  columns,
  data,
  rowKey,
  pageSize = DEFAULT_PAGE_SIZE,
  searchPlaceholder = "Search...",
  toolbar,
  emptyMessage = "No rows match the current filters.",
  isLoading = false,
  initialSortColumn,
  initialSortDir = "asc",
  rowTitle,
}: SimpleDataGridProps<T>) {
  const styles = useStyles();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [sortColumn, setSortColumn] = useState<string | null>(initialSortColumn ?? null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">(initialSortDir);
  const [availableGridWidth, setAvailableGridWidth] = useState(0);
  const gridWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrapper = gridWrapperRef.current;
    if (!wrapper) return;

    const updateWidth = (width: number) => {
      setAvailableGridWidth((currentWidth) =>
        Math.abs(currentWidth - width) >= 1 ? width : currentWidth,
      );
    };

    const style = getComputedStyle(wrapper);
    updateWidth(
      wrapper.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight),
    );

    const observer = new ResizeObserver(([entry]) => {
      updateWidth(entry.contentRect.width);
    });
    observer.observe(wrapper);

    return () => observer.disconnect();
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return data;
    const q = search.toLowerCase();
    return data.filter((row) =>
      columns.some((c) => defaultSearchValue(c, row).toLowerCase().includes(q))
    );
  }, [data, columns, search]);

  const sorted = useMemo(() => {
    if (!sortColumn) return filtered;
    const col = columns.find((c) => c.key === sortColumn);
    if (!col) return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = defaultSearchValue(col, a);
      const bv = defaultSearchValue(col, b);
      // try numeric compare first
      const an = Number(av);
      const bn = Number(bv);
      if (!isNaN(an) && !isNaN(bn)) return (an - bn) * dir;
      return av.localeCompare(bv) * dir;
    });
  }, [filtered, columns, sortColumn, sortDir]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const visible = useMemo(
    () => sorted.slice(safePage * pageSize, (safePage + 1) * pageSize),
    [sorted, safePage, pageSize]
  );

  // Rows are sorted above across all pages; the DataGrid only reflects the
  // sort state so it renders its own (single) sort indicator.
  const sortState = useMemo(
    () => ({
      sortColumn: sortColumn ?? undefined,
      sortDirection:
        sortDir === "asc" ? ("ascending" as const) : ("descending" as const),
    }),
    [sortColumn, sortDir],
  );

  const handleSortChange = useCallback(
    (
      _: unknown,
      next: { sortColumn?: TableColumnId; sortDirection: SortDirection },
    ) => {
      if (next.sortColumn === undefined) return;
      setSortColumn(String(next.sortColumn));
      setSortDir(next.sortDirection === "ascending" ? "asc" : "desc");
    },
    [],
  );

  // Build Fluent DataGrid column definitions on the fly
  const gridColumns: TableColumnDefinition<T>[] = useMemo(
    () =>
      columns.map((c) =>
        createTableColumn<T>({
          columnId: c.key,
          // Fluent treats a column as sortable only when `compare` declares
          // parameters; returning 0 keeps the pre-sorted page order.
          compare: c.sortable === false ? () => 0 : keepPresortedOrder,
          renderHeaderCell: () => c.label,
          renderCell: (row) => (
            <GridCellContent
              className={styles.cellContent}
              fullText={rowTitle ? rowTitle(row) : defaultSearchValue(c, row)}
            >
              {c.render(row)}
            </GridCellContent>
          ),
        })
      ),
    [columns, styles.cellContent, rowTitle]
  );

  const columnSizingOptions = useMemo<TableColumnSizingOptions>(
    () => {
      // Fluent column widths include the cell's horizontal padding.
      const widths = columns.map((column) => {
        const requestedDefaultWidth =
          parsePixelWidth(column.width) ??
          (column.alignment === "end" ? 104 : 180);
        const configuredMinWidth =
          parsePixelWidth(column.minWidth) ??
          Math.min(requestedDefaultWidth, column.alignment === "end" ? 72 : 120);
        // Room for the full header label and the cell padding, plus the
        // sort arrow on the sorted column, so headers never collapse to "C…".
        const headerMinWidth =
          measureHeaderText(column.label) +
          GRID_CELL_HORIZONTAL_PADDING +
          (column.key === sortColumn ? SORT_ICON_WIDTH : 0);
        const minWidth = Math.max(configuredMinWidth, headerMinWidth);

        return {
          defaultWidth: Math.max(minWidth, requestedDefaultWidth),
          minWidth,
        };
      });
      const fittedWidths = fitColumnWidths(widths, availableGridWidth);

      return Object.fromEntries(
        columns.map((column, index) => [
          column.key,
          {
            minWidth: widths[index].minWidth,
            defaultWidth: fittedWidths[index],
            idealWidth: fittedWidths[index],
          },
        ]),
      );
    },
    [availableGridWidth, columns, sortColumn],
  );

  const totalLabel = `${sorted.length.toLocaleString()} ${sorted.length === 1 ? "row" : "rows"}`;

  return (
    <Card appearance="filled" className={styles.card}>
      <CardHeader
        header={
          <div className={styles.headerRow}>
            <div className={styles.titleArea}>
              <Subtitle2>{title}</Subtitle2>
              {tooltip && <InfoTooltip content={tooltip} subject={title} />}
              <Body1 style={{ color: tokens.colorNeutralForeground3 }}>
                {isLoading ? "· loading…" : `· ${totalLabel}`}
              </Body1>
            </div>
            <div className={styles.actionsArea}>
              {toolbar}
              <SearchBox
                className={styles.searchBox}
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={search}
                onChange={(_, d) => {
                  setSearch(d.value);
                  setPage(0);
                }}
                size="small"
              />
            </div>
          </div>
        }
      />
      <div ref={gridWrapperRef} className={styles.gridWrapper}>
        {isLoading ? (
          <div className={styles.loaderOverlay}>
            <Spinner size="medium" label="Loading..." />
          </div>
        ) : visible.length === 0 ? (
          <div className={styles.emptyState}>
            <Body1>{emptyMessage}</Body1>
          </div>
        ) : (
          <DataGrid
            className={styles.dataGrid}
            items={visible}
            columns={gridColumns}
            getRowId={(item) =>
              rowKey(item as T, sorted.indexOf(item as T))
            }
            sortable
            sortState={sortState}
            onSortChange={handleSortChange}
            resizableColumns
            resizableColumnsOptions={{ autoFitColumns: false }}
            columnSizingOptions={columnSizingOptions}
            focusMode="composite"
            size="small"
          >
            <DataGridHeader>
              <DataGridRow>
                {({ columnId }) => {
                  const col = columns.find((c) => c.key === String(columnId));
                  if (!col) return <DataGridHeaderCell>{String(columnId)}</DataGridHeaderCell>;
                  return (
                    <DataGridHeaderCell
                      button={
                        {
                          className: mergeClasses(
                            styles.headerButton,
                            col.alignment === "end" && styles.alignEndHeaderButton,
                          ),
                        }
                      }
                      className={mergeClasses(
                        col.sortable !== false
                          ? styles.sortableHeader
                          : styles.staticHeader,
                      )}
                    >
                      <Tooltip content={col.label} relationship="description" withArrow>
                        <Body1Strong className={styles.headerText}>
                          {col.label}
                        </Body1Strong>
                      </Tooltip>
                    </DataGridHeaderCell>
                  );
                }}
              </DataGridRow>
            </DataGridHeader>
            <DataGridBody<T>>
              {({ item, rowId }: TableRowData<T>) => (
                <DataGridRow<T> key={rowId}>
                  {({ columnId }) => {
                    const col = columns.find((c) => c.key === String(columnId));
                    if (!col) return <DataGridCell>—</DataGridCell>;
                    return (
                      <DataGridCell
                        className={mergeClasses(
                          col.alignment === "end" && styles.alignEnd,
                        )}
                      >
                        <GridCellContent
                          className={styles.cellContent}
                          fullText={
                            rowTitle
                              ? rowTitle(item)
                              : defaultSearchValue(col, item)
                          }
                        >
                          {col.render(item)}
                        </GridCellContent>
                      </DataGridCell>
                    );
                  }}
                </DataGridRow>
              )}
            </DataGridBody>
          </DataGrid>
        )}
      </div>
      {sorted.length > pageSize && (
        <div className={styles.pagination}>
          <Body1 className={styles.pageInfo}>
            Page {safePage + 1} of {pageCount}
          </Body1>
          <Button
            appearance="subtle"
            icon={<ChevronLeft16Regular />}
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            aria-label="Previous page"
          />
          <Button
            appearance="subtle"
            icon={<ChevronRight16Regular />}
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            aria-label="Next page"
          />
        </div>
      )}
    </Card>
  );
}

const SimpleDataGrid = React.memo(SimpleDataGridInner) as <T extends object>(
  props: SimpleDataGridProps<T>
) => React.ReactElement;

export default SimpleDataGrid;
