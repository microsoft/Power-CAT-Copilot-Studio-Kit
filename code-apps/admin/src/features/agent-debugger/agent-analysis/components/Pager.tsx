import { Button, Dropdown, Input, Label, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Option, Text, makeStyles, tokens, useId } from "@fluentui/react-components";
import { ChevronLeft20Regular, ChevronRight20Regular, MoreHorizontal20Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { PAGE_SIZES } from "../lib/pagination";

const useStyles = makeStyles({
  root: { display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: tokens.spacingVerticalS, paddingTop: tokens.spacingVerticalM },
  side: { flex: "1 1 0", minWidth: 0, color: tokens.colorNeutralForeground2, fontVariantNumeric: "tabular-nums" },
  pages: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalXXS, justifyContent: "center" },
  perPage: { flex: "1 1 0", display: "flex", alignItems: "center", justifyContent: "flex-end", columnGap: tokens.spacingHorizontalS, minWidth: "200px" },
  page: { minWidth: "32px" },
  dropdown: { minWidth: "80px" },
  jump: { width: "88px" },
});

/** Up to this many hidden pages the overflow is a menu; beyond it, a box to type the page number (Pagination.md). */
const MENU_MAX = 10;

interface PagerProps {
  total: number;
  page: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}

/** Pagination.md: centered page list with icon-only prev/next, overflow beyond five pages, items-per-page on the right. */
export function Pager({ total, page, pageSize, onPage, onPageSize, noun = "Item" }: PagerProps & { noun?: string }) {
  const s = useStyles();
  const id = useId("per-page");
  const [typing, setTyping] = useState(false);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= PAGE_SIZES[0]) return null;

  const visible = pages <= 5 ? range(1, pages) : windowAround(page, pages);
  const hidden = range(1, pages).filter((p) => !visible.includes(p));
  const pageButton = (p: number) => (
    <Button key={p} className={s.page} appearance={p === page ? "primary" : "subtle"} aria-current={p === page ? "page" : undefined}
      aria-label={`Page ${p}`} onClick={() => onPage(p)}>{p}</Button>
  );
  const jump = (value: string) => {
    const n = Math.round(Number(value));
    if (n >= 1 && n <= pages) onPage(n);
    setTyping(false);
  };
  const overflow = hidden.length > MENU_MAX ? (
    typing ? (
      <Input className={s.jump} type="number" min={1} max={pages} autoFocus placeholder="Page" aria-label={`Go to page, 1 to ${pages}`}
        onKeyDown={(e) => { if (e.key === "Enter") jump(e.currentTarget.value); else if (e.key === "Escape") { e.currentTarget.value = ""; setTyping(false); } }}
        onBlur={(e) => jump(e.currentTarget.value)} />
    ) : (
      <Button appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label="Go to page" onClick={() => setTyping(true)} />
    )
  ) : (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label="More pages" />
      </MenuTrigger>
      <MenuPopover style={{ maxHeight: 300, overflowY: "auto" }}>
        <MenuList>{hidden.map((p) => <MenuItem key={p} onClick={() => onPage(p)}>Page {p}</MenuItem>)}</MenuList>
      </MenuPopover>
    </Menu>
  );

  return (
    <div className={s.root}>
      <Text className={s.side}>{(page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of {total.toLocaleString()}</Text>
      <nav className={s.pages} aria-label={`${noun} pages`}>
        <Button appearance="subtle" icon={<ChevronLeft20Regular />} aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} />
        {visible.map(pageButton)}
        {hidden.length > 0 && overflow}
        <Button appearance="subtle" icon={<ChevronRight20Regular />} aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)} />
      </nav>
      <div className={s.perPage}>
        <Label id={id}>Items per page</Label>
        <Dropdown className={s.dropdown} aria-labelledby={id} value={String(pageSize)} selectedOptions={[String(pageSize)]}
          onOptionSelect={(_, d) => onPageSize(Number(d.optionValue))}>
          {PAGE_SIZES.map((n) => <Option key={n} value={String(n)}>{String(n)}</Option>)}
        </Dropdown>
      </div>
    </div>
  );
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => from + k);
function windowAround(page: number, pages: number) {
  const start = Math.min(Math.max(1, page - 1), pages - 2);
  return [...new Set([1, ...range(start, start + 2), pages])].sort((a, b) => a - b);
}
