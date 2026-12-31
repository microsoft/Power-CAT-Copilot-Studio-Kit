/**
 * KpiDetailsPagination - Server-side pagination footer (Pagination.md):
 * centred previous / page / next with an items-per-page control on the right.
 * Dataverse does not return a total count, so the visible row range is shown
 * and "Next page" is enabled only when another page exists.
 */

import React from "react";
import {
  Body1,
  Button,
  Dropdown,
  Label,
  Option,
  Spinner,
  makeStyles,
  tokens,
  useId,
} from "@fluentui/react-components";
import { ChevronLeft20Regular, ChevronRight20Regular } from "@fluentui/react-icons";
import { PAGE_SIZE_OPTIONS } from "../models/kpiDetailsTypes";

const useStyles = makeStyles({
  footer: {
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalS,
    paddingRight: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    "@media (max-width: 639px)": {
      gridTemplateColumns: "1fr",
      justifyItems: "center",
    },
  },
  rangeInfo: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground3,
  },
  pager: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  pageSize: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: tokens.spacingHorizontalS,
  },
  pageSizeDropdown: { minWidth: "80px" },
});

export interface KpiDetailsPaginationProps {
  pageIndex: number;
  pageSize: number;
  rowCount: number;
  hasNextPage: boolean;
  isFetching: boolean;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
}

const KpiDetailsPagination: React.FC<KpiDetailsPaginationProps> = ({
  pageIndex,
  pageSize,
  rowCount,
  hasNextPage,
  isFetching,
  onPreviousPage,
  onNextPage,
  onPageSizeChange,
}) => {
  const styles = useStyles();
  const pageSizeLabelId = useId("kpi-details-page-size");
  const firstRow = pageIndex * pageSize + 1;
  const lastRow = pageIndex * pageSize + rowCount;

  return (
    <div className={styles.footer}>
      <div className={styles.rangeInfo} aria-live="polite">
        <Body1>{rowCount === 0 ? "No rows" : `Rows ${firstRow.toLocaleString()}–${lastRow.toLocaleString()}`}</Body1>
        {isFetching && <Spinner size="extra-tiny" label="Loading records" labelPosition="after" />}
      </div>
      <div className={styles.pager}>
        <Button
          appearance="subtle"
          icon={<ChevronLeft20Regular />}
          aria-label="Previous page"
          disabledFocusable={pageIndex === 0 || isFetching}
          onClick={onPreviousPage}
        />
        <Body1>Page {pageIndex + 1}</Body1>
        <Button
          appearance="subtle"
          icon={<ChevronRight20Regular />}
          aria-label="Next page"
          disabledFocusable={!hasNextPage || isFetching}
          onClick={onNextPage}
        />
      </div>
      <div className={styles.pageSize}>
        <Label id={pageSizeLabelId} size="small">Items per page</Label>
        <Dropdown
          className={styles.pageSizeDropdown}
          aria-labelledby={pageSizeLabelId}
          size="small"
          value={String(pageSize)}
          selectedOptions={[String(pageSize)]}
          onOptionSelect={(_, data) => {
            if (data.optionValue) onPageSizeChange(Number(data.optionValue));
          }}
        >
          {PAGE_SIZE_OPTIONS.map((option) => (
            <Option key={option} value={String(option)}>
              {String(option)}
            </Option>
          ))}
        </Dropdown>
      </div>
    </div>
  );
};

export default React.memo(KpiDetailsPagination);
