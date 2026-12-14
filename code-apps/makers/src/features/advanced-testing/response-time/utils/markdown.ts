/**
 * A small Markdown reader for agent replies: the syntax Copilot Studio agents write and Agent Debugger shows (headings,
 * paragraphs, lists, tables, block quotes, code, rules; bold, italic, inline code and links). It returns blocks to render
 * as React elements, so the reply's text is never inserted as HTML.
 */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "strong" | "em"; children: Inline[] }
  | { kind: "code"; text: string }
  | { kind: "link"; href: string; children: Inline[] };

export type MarkdownBlock =
  | { kind: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; content: Inline[] }
  | { kind: "paragraph"; lines: Inline[][] }
  | { kind: "list"; ordered: boolean; start: number; items: { depth: number; content: Inline[] }[] }
  | { kind: "table"; header: Inline[][]; rows: Inline[][][] }
  | { kind: "quote"; lines: Inline[][] }
  | { kind: "code"; text: string }
  | { kind: "rule" };

const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const NUMBERED = /^(\s*)(\d{1,9})[.)]\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const FENCE = /^\s{0,3}(```|~~~)/;
const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

const isTableRow = (line: string) => line.trim().startsWith("|");
function cellsOf(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}
const isTableSeparator = (line: string) => isTableRow(line) && cellsOf(line).every((c) => /^:?-+:?$/.test(c));

/** Bold, italic, inline code and links in one line. Links are kept only for https and mailto addresses. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const pattern = /`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|\[([^\]]+)\]\(([^)\s]+)\)|\*([^*\s](?:[^*]*?[^*\s])?)\*|(?<![\w])_([^_\s](?:[^_]*?[^_\s])?)_(?![\w])/g;
  let last = 0;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ kind: "code", text: m[1] });
    else if (m[2] !== undefined || m[3] !== undefined) out.push({ kind: "strong", children: parseInline(m[2] ?? m[3]) });
    else if (m[4] !== undefined) {
      out.push(SAFE_LINK.test(m[5]) ? { kind: "link", href: m[5], children: parseInline(m[4]) } : { kind: "text", text: m[4] });
    } else out.push({ kind: "em", children: parseInline(m[6] ?? m[7]) });
    last = pattern.lastIndex;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

/** The blocks of a Markdown text. */
export function parseMarkdown(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;
  const startsBlock = (line: string, next?: string) => RULE.test(line) || HEADING.test(line) || FENCE.test(line) || QUOTE.test(line)
    || BULLET.test(line) || NUMBERED.test(line) || (isTableRow(line) && next !== undefined && isTableSeparator(next));
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = FENCE.exec(line);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i++]);
      i++;
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    if (RULE.test(line)) { blocks.push({ kind: "rule" }); i++; continue; }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6, content: parseInline(heading[2]) });
      i++;
      continue;
    }
    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = cellsOf(line);
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        const cells = cellsOf(lines[i++]);
        rows.push(header.map((_, c) => parseInline(cells[c] ?? "")));
      }
      blocks.push({ kind: "table", header: header.map(parseInline), rows });
      continue;
    }
    if (QUOTE.test(line)) {
      const quoted: Inline[][] = [];
      while (i < lines.length && QUOTE.test(lines[i])) quoted.push(parseInline((QUOTE.exec(lines[i++]) as RegExpExecArray)[1]));
      blocks.push({ kind: "quote", lines: quoted });
      continue;
    }
    const numbered = NUMBERED.exec(line);
    if (numbered || BULLET.test(line)) {
      const ordered = Boolean(numbered);
      const items: { depth: number; content: Inline[] }[] = [];
      const indent = (numbered ?? (BULLET.exec(line) as RegExpExecArray))[1].length;
      while (i < lines.length) {
        const item = ordered ? NUMBERED.exec(lines[i]) : BULLET.exec(lines[i]);
        const nested = !item && (BULLET.exec(lines[i]) ?? NUMBERED.exec(lines[i]));
        if (item && item[1].length <= indent + 1) items.push({ depth: 0, content: parseInline(item[item.length - 1]) });
        else if (item || (nested && nested[1].length > indent)) {
          const m = (item || nested) as RegExpExecArray;
          items.push({ depth: 1, content: parseInline(m[m.length - 1]) });
        } else break;
        i++;
      }
      blocks.push({ kind: "list", ordered, start: numbered ? Number(numbered[2]) : 1, items });
      continue;
    }
    const paragraph: Inline[][] = [];
    while (i < lines.length && lines[i].trim() && !(paragraph.length && startsBlock(lines[i], lines[i + 1]))) {
      paragraph.push(parseInline(lines[i++].trim()));
    }
    blocks.push({ kind: "paragraph", lines: paragraph });
  }
  return blocks;
}
