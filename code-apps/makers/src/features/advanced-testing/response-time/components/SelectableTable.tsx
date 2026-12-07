import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Body1Strong,
  Caption1,
  InfoButton,
  Card,
  CardHeader,
  SearchBox,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  TableSelectionCell,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { NARROW_MEDIA } from "../hooks/useMediaQuery";
import { GridPagination } from "../../../../shared/components/GridPagination";

export interface TableColumn<T> {
  key: string;
  label: string;
  width: string;
  render: (row: T) => ReactNode;
  /** Value used for sorting; omit to make the column not sortable. */
  sortValue?: (row: T) => string | number | null;
  /** Text matched by the search box. */
  searchText?: (row: T) => string;
  align?: "start" | "end";
}

const useStyles = makeStyles({
  // Same grid card as Model Assessment / the Tests grid: bordered, no padding, header padded.
  card: { width: "100%", padding: 0, gap: 0, overflow: "hidden", borderRadius: tokens.borderRadiusLarge, border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
  headerRow: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM, flexWrap: "wrap", width: "100%", padding: tokens.spacingHorizontalM, boxSizing: "border-box" },
  heading: { margin: 0 },
  titleArea: { flex: "1 1 auto", display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  actionsArea: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: tokens.spacingHorizontalS, [NARROW_MEDIA]: { width: "100%" } },
  searchBox: { minWidth: "160px", maxWidth: "260px", [NARROW_MEDIA]: { flex: "1 1 100%", minWidth: 0, maxWidth: "none" } },
  wrap: { overflowX: "auto", paddingLeft: tokens.spacingHorizontalM, paddingRight: tokens.spacingHorizontalM, paddingBottom: tokens.spacingVerticalM },
  end: { textAlign: "right", "& .fui-TableHeaderCell__button": { justifyContent: "flex-end" } },
  footer: { color: tokens.colorNeutralForeground3, paddingTop: tokens.spacingVerticalS },
  empty: { color: tokens.colorNeutralForeground3, paddingTop: tokens.spacingVerticalL, paddingBottom: tokens.spacingVerticalL, textAlign: "center" },
  loading: { paddingTop: tokens.spacingVerticalXXL, paddingBottom: tokens.spacingVerticalXXL },
  visuallyHidden: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
});

interface SelectableTableProps<T> {
  title: string;
  info?: string;
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowLabel: (row: T) => string;
  selected: Set<string>;
  onSelectionChange: (next: Set<string>) => void;
  searchPlaceholder: string;
  actions?: ReactNode;
  filters?: ReactNode;
  minWidth: string;
  /** Shown inside the table when there are no rows. */
  emptyText?: string;
  headingLevel?: "h2" | "h3";
  /** Singular and plural row name for the pagination status. */
  itemName?: [singular: string, plural: string];
  /** While the rows load: a spinner inside the table with `loadingLabel` (what is loading and from where). */
  loading?: boolean;
  loadingLabel?: string;
}

/** Lists longer than this get pagination (Table.md: sorting, search and pagination). */
const PAGE_THRESHOLD = 25;

type Sort = { key: string; direction: "ascending" | "descending" } | null;

/**
 * Card with a native Fluent Table: checkbox selection, sortable headers and search.
 * Used instead of the shared FluentDataGrid where cells hold links and checkboxes, because
 * the grid's cell focus mode keeps keyboard users out of interactive cell content.
 */
export function SelectableTable<T>({
  title, info, columns, rows, rowKey, rowLabel, selected, onSelectionChange, searchPlaceholder, actions, filters, minWidth,
  emptyText = "No items yet.", headingLevel = "h2", itemName = ["item", "items"], loading = false, loadingLabel = "Loading",
}: SelectableTableProps<T>) {
  const styles = useStyles();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_THRESHOLD);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = term
      ? rows.filter((r) => columns.some((c) => c.searchText?.(r).toLowerCase().includes(term)))
      : rows;
    const column = sort ? columns.find((c) => c.key === sort.key) : undefined;
    if (!column?.sortValue || !sort) return filtered;
    const value = column.sortValue;
    return [...filtered].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      if (av === null || bv === null) return av === bv ? 0 : av === null ? 1 : -1;
      const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sort.direction === "ascending" ? cmp : -cmp;
    });
  }, [rows, columns, search, sort]);

  const paged = rows.length > PAGE_THRESHOLD;
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(pageIndex, pageCount - 1);
  const pageRows = paged ? visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize) : visible;
  const visibleKeys = pageRows.map(rowKey);
  const selectedVisible = visibleKeys.filter((k) => selected.has(k)).length;
  const allState = selectedVisible === 0 ? false : selectedVisible === visibleKeys.length ? true : "mixed";
  const showFooter = rows.length > 0;

  const toggleAll = () => {
    const next = new Set(selected);
    if (allState === true) visibleKeys.forEach((k) => next.delete(k));
    else visibleKeys.forEach((k) => next.add(k));
    onSelectionChange(next);
  };
  const toggle = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectionChange(next);
  };
  const sortBy = (key: string) => {
    setSort((prev) => ({ key, direction: prev?.key === key && prev.direction === "ascending" ? "descending" : "ascending" }));
    setPageIndex(0);
  };

  return (
    <Card className={styles.card}>
      <CardHeader
        header={
          <div className={styles.headerRow}>
            <div className={styles.titleArea}>
              <Body1Strong as={headingLevel} className={styles.heading}>{title}</Body1Strong>
              {info && <InfoButton aria-label={`About ${title}`} info={info} inline={false} />}
            </div>
            <div className={styles.actionsArea}>
              {actions}
              {filters}
              <SearchBox className={styles.searchBox} placeholder={searchPlaceholder} aria-label={searchPlaceholder}
                value={search} onChange={(_, d) => { setSearch(d.value); setPageIndex(0); }} />
            </div>
          </div>
        }
      />
      <div className={styles.wrap}>
        <Table size="small" sortable aria-label={title} aria-busy={loading || undefined} style={{ minWidth, tableLayout: "fixed" }}>
          <TableHeader>
            <TableRow>
              <TableSelectionCell type="checkbox" checked={allState} onClick={toggleAll}
                checkboxIndicator={{ "aria-label": `${allState === true ? "Clear selection" : "Select all rows"}${paged ? " on this page" : ""}` }} />
              {columns.map((c) => (
                <TableHeaderCell
                  key={c.key}
                  style={{ width: c.width }}
                  className={c.align === "end" ? styles.end : undefined}
                  sortable={Boolean(c.sortValue)}
                  sortDirection={sort?.key === c.key ? sort.direction : undefined}
                  onClick={c.sortValue ? () => sortBy(c.key) : undefined}
                >
                  {c.label}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              // A labelled spinner rather than a skeleton, so the maker sees where the rows are being read from.
              <TableRow>
                <TableCell colSpan={columns.length + 1}>
                  <Spinner size="small" label={loadingLabel} className={styles.loading} />
                </TableCell>
              </TableRow>
            )}
            {!loading && visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length + 1} className={styles.empty}>
                  {rows.length === 0 ? emptyText : "No items match the search."}
                </TableCell>
              </TableRow>
            )}
            {!loading && pageRows.map((row) => {
              const key = rowKey(row);
              return (
                <TableRow key={key} aria-selected={selected.has(key)}>
                  <TableSelectionCell type="checkbox" checked={selected.has(key)} onClick={() => toggle(key)}
                    checkboxIndicator={{ "aria-label": `Select ${rowLabel(row)}` }} />
                  {columns.map((c) => (
                    <TableCell key={c.key} className={c.align === "end" ? styles.end : undefined}>{c.render(row)}</TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {showFooter && !paged && !loading && <Caption1 className={styles.footer} role="status">
          {visible.length === rows.length ? `${rows.length} item${rows.length === 1 ? "" : "s"}` : `${visible.length} of ${rows.length} items`}
          {selected.size > 0 ? `, ${selected.size} selected` : ""}
        </Caption1>}
      </div>
      {paged && (
        <GridPagination totalRecords={visible.length} currentPage={currentPage} pageSize={pageSize} itemName={itemName}
          onPageChange={setPageIndex} onPageSizeChange={(size) => { setPageSize(size); setPageIndex(0); }} />
      )}
    </Card>
  );
}
