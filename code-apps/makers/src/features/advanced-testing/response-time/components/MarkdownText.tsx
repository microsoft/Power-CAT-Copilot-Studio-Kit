import { Fragment, useMemo, type ReactNode } from "react";
import { Link, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { parseMarkdown, type Inline, type MarkdownBlock } from "../utils/markdown";

const useStyles = makeStyles({
  // Inside ClampedText, which keeps a plain text's line breaks: Markdown sets its own.
  root: { display: "block", whiteSpace: "normal", "& > :first-child": { marginTop: 0 }, "& > :last-child": { marginBottom: 0 } },
  block: { display: "block", marginTop: 0, marginBottom: tokens.spacingVerticalS },
  heading: { display: "block", marginTop: tokens.spacingVerticalS, marginBottom: tokens.spacingVerticalXS, fontWeight: tokens.fontWeightSemibold },
  h1: { fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500 },
  h2: { fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400 },
  h3: { fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300 },
  list: { marginTop: 0, marginBottom: tokens.spacingVerticalS, paddingLeft: tokens.spacingHorizontalXXL },
  nested: { marginLeft: tokens.spacingHorizontalXL },
  item: { marginBottom: tokens.spacingVerticalXXS },
  table: { width: "auto", minWidth: "50%", marginBottom: tokens.spacingVerticalS, border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
  cell: { borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`, verticalAlign: "top" },
  headerCell: { fontWeight: tokens.fontWeightSemibold, backgroundColor: tokens.colorNeutralBackground3, borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
  quote: {
    display: "block", marginTop: 0, marginBottom: tokens.spacingVerticalS, paddingLeft: tokens.spacingHorizontalM,
    borderLeft: `${tokens.strokeWidthThick} solid ${tokens.colorNeutralStroke1}`, color: tokens.colorNeutralForeground2,
  },
  codeBlock: {
    display: "block", marginTop: 0, marginBottom: tokens.spacingVerticalS, padding: tokens.spacingHorizontalS, overflowX: "auto",
    whiteSpace: "pre", fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200,
    backgroundColor: tokens.colorNeutralBackground3, borderRadius: tokens.borderRadiusMedium,
  },
  code: { fontFamily: tokens.fontFamilyMonospace, fontSize: "0.9em", backgroundColor: tokens.colorNeutralBackground3, borderRadius: tokens.borderRadiusSmall, padding: "0 2px" },
  rule: { border: "none", borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`, marginTop: tokens.spacingVerticalS, marginBottom: tokens.spacingVerticalS },
});

function InlineText({ parts }: { parts: Inline[] }): ReactNode {
  const styles = useStyles();
  return parts.map((p, i) => {
    switch (p.kind) {
      case "text": return <Fragment key={i}>{p.text}</Fragment>;
      case "strong": return <strong key={i}><InlineText parts={p.children} /></strong>;
      case "em": return <em key={i}><InlineText parts={p.children} /></em>;
      case "code": return <code key={i} className={styles.code}>{p.text}</code>;
      case "link": return <Link key={i} inline href={p.href} target="_blank" rel="noopener noreferrer"><InlineText parts={p.children} /></Link>;
    }
  });
}

/** Lines of a paragraph or quote, each on its own line (agents use single line breaks for that). */
function Lines({ lines }: { lines: Inline[][] }) {
  return lines.map((line, i) => <Fragment key={i}>{i > 0 && <br />}<InlineText parts={line} /></Fragment>);
}

function Block({ block }: { block: MarkdownBlock }) {
  const styles = useStyles();
  switch (block.kind) {
    case "heading": {
      const size = block.level === 1 ? styles.h1 : block.level === 2 ? styles.h2 : styles.h3;
      return <span role="heading" aria-level={Math.min(6, block.level + 3)} className={mergeClasses(styles.heading, size)}><InlineText parts={block.content} /></span>;
    }
    case "paragraph": return <span className={styles.block}><Lines lines={block.lines} /></span>;
    case "quote": return <span className={styles.quote}><Lines lines={block.lines} /></span>;
    case "code": return <code className={styles.codeBlock}>{block.text}</code>;
    case "rule": return <hr className={styles.rule} />;
    case "list": {
      const items = block.items.map((item, i) => (
        <li key={i} className={mergeClasses(styles.item, item.depth > 0 && styles.nested)}><InlineText parts={item.content} /></li>
      ));
      return block.ordered
        ? <ol className={styles.list} start={block.start}>{items}</ol>
        : <ul className={styles.list}>{items}</ul>;
    }
    case "table":
      return (
        <Table size="extra-small" className={styles.table}>
          <TableHeader>
            <TableRow>{block.header.map((h, i) => <TableHeaderCell key={i} className={styles.headerCell}><InlineText parts={h} /></TableHeaderCell>)}</TableRow>
          </TableHeader>
          <TableBody>
            {block.rows.map((row, r) => (
              <TableRow key={r}>{row.map((c, i) => <TableCell key={i} className={styles.cell}><InlineText parts={c} /></TableCell>)}</TableRow>
            ))}
          </TableBody>
        </Table>
      );
  }
}

/** An agent's Markdown reply, formatted (tables, lists, bold, links…) instead of showing its raw syntax. */
export function MarkdownText({ text }: { text: string }) {
  const styles = useStyles();
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return <span className={styles.root}>{blocks.map((b, i) => <Block key={i} block={b} />)}</span>;
}
