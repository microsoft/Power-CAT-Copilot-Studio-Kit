import type { ReactNode } from 'react';

export interface BasicDataGridColumn<TRecord extends object> {
  key: string;
  label: string;
  renderHeader?: (filteredRecords: readonly TRecord[]) => ReactNode;
  width: string;
  sortable?: boolean;
  alignment?: 'start' | 'end';
  render?: (record: TRecord) => ReactNode;
  searchValue?: (record: TRecord) => string;
  sortValue?: (record: TRecord) => unknown;
  truncate?: boolean;
  /** Use `none` when every cell in the column holds one focusable element, so arrow keys move to that element. */
  focusMode?: 'cell' | 'none' | 'group';
}

export interface BasicDataGridProps<TRecord extends object> {
  title: string;
  subtitle?: string;
  /** Extra guidance shown in an info button next to the title (default header layout only). */
  titleInfo?: string;
  columns: BasicDataGridColumn<TRecord>[];
  records: TRecord[];
  getRecordId: (record: TRecord) => string;
  pageSize?: number;
  searchPlaceholder?: string;
  searchLabel?: string;
  emptyMessage?: string;
  searchEmptyMessage?: string;
  actions?: ReactNode;
  showSearch?: boolean;
  showPagination?: boolean;
  cardClassName?: string;
  headerClassName?: string;
  gridWrapperClassName?: string;
  searchBoxClassName?: string;
  headerLayout?: 'default' | 'search-actions';
  minimumGridWidth?: string;
}
