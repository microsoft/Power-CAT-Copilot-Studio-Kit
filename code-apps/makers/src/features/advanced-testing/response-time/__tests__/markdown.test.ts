import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "../utils/markdown";

const REPLY = [
  "Seattle Downtown (SEA-01) has **18 units of SKU 1042, TrailLite Daypack 24 L, available to sell**[1].",
  "",
  "| Measure | Units |",
  "|---|---|",
  "| On hand | 22 |",
  "| **Available** (on hand minus reserved) | **18** |",
  "",
  "**Other figures:**",
  "- **Stock threshold:** Safety stock is 12.",
  "- **Target:** The target level is 36.",
  "",
  "**Recommendation:** Use the 18 available units.",
  "These numbers are from the reference snapshot[1].",
].join("\r\n");

describe("parseMarkdown", () => {
  it("reads an agent reply's paragraphs, table, list and bold text", () => {
    const blocks = parseMarkdown(REPLY);
    expect(blocks.map((b) => b.kind)).toEqual(["paragraph", "table", "paragraph", "list", "paragraph"]);
    expect(blocks[0]).toEqual({ kind: "paragraph", lines: [[
      { kind: "text", text: "Seattle Downtown (SEA-01) has " },
      { kind: "strong", children: [{ kind: "text", text: "18 units of SKU 1042, TrailLite Daypack 24 L, available to sell" }] },
      { kind: "text", text: "[1]." },
    ]] });
    const table = blocks[1];
    expect(table.kind === "table" && table.header).toEqual([[{ kind: "text", text: "Measure" }], [{ kind: "text", text: "Units" }]]);
    expect(table.kind === "table" && table.rows.map((r) => r[1])).toEqual([
      [{ kind: "text", text: "22" }], [{ kind: "strong", children: [{ kind: "text", text: "18" }] }],
    ]);
    const list = blocks[3];
    expect(list.kind === "list" && !list.ordered && list.items.length).toBe(2);
    // Single line breaks inside a paragraph are kept as lines.
    const last = blocks[4];
    expect(last.kind === "paragraph" && last.lines.length).toBe(2);
  });

  it("reads headings, numbered and nested lists, quotes, code and rules", () => {
    const blocks = parseMarkdown("## Steps\n3. First\n4. Second\n   - detail\n> quoted\n---\n```\nconst a = 1;\n```");
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "list", "quote", "rule", "code"]);
    const list = blocks[1];
    expect(list.kind === "list" && [list.ordered, list.start, list.items.map((i) => i.depth)]).toEqual([true, 3, [0, 0, 1]]);
    expect(blocks[4]).toEqual({ kind: "code", text: "const a = 1;" });
  });
});

describe("parseInline", () => {
  it("keeps links only to https and mailto addresses", () => {
    expect(parseInline("[docs](https://learn.microsoft.com)")).toEqual([
      { kind: "link", href: "https://learn.microsoft.com", children: [{ kind: "text", text: "docs" }] },
    ]);
    expect(parseInline("[click](javascript:alert(1))")[0]).toEqual({ kind: "text", text: "click" });
  });

  it("reads italic and inline code, and leaves snake_case words alone", () => {
    expect(parseInline("*soon* `SKU_1042` stock_level")).toEqual([
      { kind: "em", children: [{ kind: "text", text: "soon" }] }, { kind: "text", text: " " },
      { kind: "code", text: "SKU_1042" }, { kind: "text", text: " stock_level" },
    ]);
  });
});
