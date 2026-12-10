import {
  DataGrid, DataGridBody, DataGridCell, DataGridHeader, DataGridHeaderCell, DataGridRow, createTableColumn, makeStyles, mergeClasses, tokens,
  type SortDirection, type TableColumnDefinition,
} from "@fluentui/react-components";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Pager } from "./Pager";

export interface Column<T> {
  key: string;
  label: string;
  /** Width in pixels, used as the column's share of the card: columns grow and shrink together to fill it exactly. */
  width: number;
  /** Narrowest the column gets before the table scrolls instead; by default about half its width. */
  minWidth?: number;
  numeric?: boolean;
  sort?: (row: T) => string | number;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  items: T[];
  columns: Column<T>[];
  getRowId: (row: T) => string;
  ariaLabel: string;
  /** Text the search box matches against. */
  searchText?: (row: T) => string;
  query?: string;
  defaultSort?: { key: string; direction: SortDirection };
  empty?: ReactNode;
  /** Singular noun for the pager's label, e.g. "Agent". */
  noun?: string;
  /** Makes rows clickable (and Enter-able), e.g. to open a details panel. */
  onRowClick?: (row: T) => void;
  /** Name of the row for screen readers when it's clickable. */
  rowLabel?: (row: T) => string;
}

const useStyles = makeStyles({
  scroll: { overflowX: "auto", maxWidth: "100%" },
  num: { justifyContent: "flex-end", textAlign: "right", fontVariantNumeric: "tabular-nums", "& .fui-TableHeaderCell__button": { justifyContent: "flex-end" } },
  // Header labels stay on one line and are cut off inside their own column rather than spilling into the next.
  head: { minWidth: 0, "& .fui-TableHeaderCell__button": { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", resize: "none" } },
  fill: { minWidth: 0 },
  row: { minHeight: "48px" },
  click: { cursor: "pointer", ":focus-visible": { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: "-2px" } },
  cell: { paddingTop: tokens.spacingVerticalS, paddingBottom: tokens.spacingVerticalS },
});

const minOf = <T,>(c: Column<T>) => c.minWidth ?? Math.min(c.width, c.numeric ? 80 : Math.max(100, Math.round(c.width / 2)));

/** DataGrid with explicit column widths, controlled sort, search and pagination (DataGrid.md, Table.md, Pagination.md). */
export function DataTable<T>({ items, columns, getRowId, ariaLabel, searchText, query = "", defaultSort, empty, noun, onRowClick, rowLabel }: DataTableProps<T>) {
  const s = useStyles();
  const [sort, setSort] = useState(defaultSort ?? { key: columns[0].key, direction: "ascending" as SortDirection });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => (q && searchText ? items.filter((r) => searchText(r).toLowerCase().includes(q)) : items), [items, q, searchText]);
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return filtered;
    const dir = sort.direction === "ascending" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const x = col.sort!(a), y = col.sort!(b);
      return (typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : Number(x) - Number(y)) * dir;
    });
  }, [filtered, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  // A new search starts on the first page.
  const [pageQuery, setPageQuery] = useState(q);
  if (pageQuery !== q) { setPageQuery(q); setPage(1); }
  const current = Math.min(page, pages);
  const shown = sorted.slice((current - 1) * pageSize, current * pageSize);

  const defs: TableColumnDefinition<T>[] = useMemo(() => columns.map((c) => createTableColumn<T>({
    columnId: c.key,
    // Rows arrive sorted, so the grid's own compare is a no-op (paging stays correct). Fluent treats a column as sortable
    // only when compare declares parameters, so sortable columns get a two-parameter no-op and the rest a zero-parameter one.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    compare: c.sort ? (_a: T, _b: T) => 0 : () => 0,
    renderHeaderCell: () => c.label,
    renderCell: (row) => c.render(row),
  })), [columns]);
  // Each column takes its width's share of the row (flex), so the columns always fill the card exactly, whatever its
  // size, and never overlap. No Fluent column sizing: it measured the card once and left gaps or overlaps on resize.
  const flex = useMemo(() => Object.fromEntries(columns.map((c): [string, CSSProperties] => [c.key, { flex: `${c.width} 1 0px`, minWidth: minOf(c) }])), [columns]);
  // Scroll only when the card is narrower than every column at its narrowest, e.g. on a phone.
  const minWidth = columns.reduce((sum, c) => sum + minOf(c), 0);

  if (!sorted.length) return <>{empty}</>;
  const numeric = new Set(columns.filter((c) => c.numeric).map((c) => c.key));
  const sortable = new Set(columns.filter((c) => c.sort).map((c) => c.key));

  return (
    <div>
      <div className={s.scroll}>
        <DataGrid items={shown} columns={defs} getRowId={getRowId} sortable aria-label={ariaLabel}
          sortState={{ sortColumn: sort.key, sortDirection: sort.direction }}
          onSortChange={(_, d) => { if (sortable.has(String(d.sortColumn))) setSort({ key: String(d.sortColumn), direction: d.sortDirection }); }}
          style={{ minWidth }}>
          <DataGridHeader>
            <DataGridRow>
              {({ columnId, renderHeaderCell }) => (
                <DataGridHeaderCell className={numeric.has(String(columnId)) ? mergeClasses(s.head, s.num) : s.head} style={flex[String(columnId)]}>{renderHeaderCell()}</DataGridHeaderCell>
              )}
            </DataGridRow>
          </DataGridHeader>
          <DataGridBody<T>>
            {({ item, rowId }) => (
              <DataGridRow<T> key={rowId} className={onRowClick ? mergeClasses(s.row, s.click) : s.row}
                {...(onRowClick ? {
                  tabIndex: 0, "aria-label": rowLabel?.(item),
                  // Links and buttons inside the row keep their own action.
                  onClick: (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest("a, button, [role=button], [role=dialog]")) onRowClick(item); },
                  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" && e.target === e.currentTarget) onRowClick(item); },
                } : {})}>
                {({ columnId, renderCell }) => (
                  <DataGridCell className={numeric.has(String(columnId)) ? mergeClasses(s.cell, s.fill, s.num) : mergeClasses(s.cell, s.fill)} style={flex[String(columnId)]}>{renderCell(item)}</DataGridCell>
                )}
              </DataGridRow>
            )}
          </DataGridBody>
        </DataGrid>
      </div>
      <Pager noun={noun} total={sorted.length} page={current} pageSize={pageSize} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
    </div>
  );
}
