/**
 * TopicsTab - Mirrors the PBI Topics page layout:
 *
 *   1. Topic disambiguation (left)   — pivot table over Intent Candidates,
 *      4-level hierarchical rows:
 *        Title → Ambiguous Utterance → Conversation ID → KPI URL,
 *      value = Occurences (count of intent-candidate rows). Sorted by
 *      Occurences descending at every level.
 *
 *   2. Triggers and topics (right)   — pivot table over Traversed
 *      Components, 4-level hierarchical rows:
 *        Trigger → Topic (component name) → Conversation ID → KPI URL,
 *      pivoted columns = Outcome bucket {Abandoned, Escalated, None,
 *      Resolved}, plus a Total column. Sorted by Total descending at
 *      every level.
 *
 * Both pivots use the existing ConversationKpi plugin endpoints
 * (`listIntentCandidates`, `listTraversedComponents`) — no new contract
 * fields are required. All aggregation happens client-side in useMemo.
 */

import React, { useMemo, useState, useCallback } from "react";
import {
  makeStyles,
  tokens,
  Card,
  CardHeader,
  Subtitle2,
  Caption1,
  Button,
  Spinner,
  mergeClasses,
} from "@fluentui/react-components";
import InfoTooltip from "../InfoTooltip";
import { rowsOf, usePluginRows } from "../../hooks/usePluginRows";
import type {
  IntentCandidateRow,
  TraversedComponentRow,
} from "../../contracts/types";
import PluginPendingBanner from "../PluginPendingBanner";
import KpiUrlLink from "../KpiUrlLink";
import PivotExpandButton from "../PivotExpandButton";

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const useStyles = makeStyles({
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
  },
  row: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: tokens.spacingHorizontalM,
    "@media (max-width: 1100px)": { gridTemplateColumns: "1fr" },
  },
  card: { width: "100%" },
  headerRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    width: "100%",
  },
  bodyWrapper: {
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalM,
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: tokens.fontSizeBase300,
  },
  th: {
    textAlign: "end",
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    color: tokens.colorNeutralForeground2,
    fontWeight: tokens.fontWeightSemibold,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    whiteSpace: "nowrap",
  },
  thFirst: { textAlign: "start" },
  td: {
    textAlign: "end",
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke3}`,
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground1,
  },
  tdLabel: {
    textAlign: "start",
    width: "100%",
  },
  // Per-depth indent: level 1 = no extra indent, level 2 = XXL, level 3
  // = 2*XXL, level 4 (KPI URL leaf) = 3*XXL. PBI's pivot uses a similar
  // visual cadence when all 4 levels are expanded.
  tdLabelL2: {
    paddingLeft: `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalL})`,
  },
  tdLabelL3: {
    paddingLeft: `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalS})`,
  },
  tdLabelL4: {
    paddingLeft: `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalS})`,
  },
  // Mono-ish styling for the conversation ID so it lines up neatly.
  convIdMono: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
  },
  expandSpacer: {
    display: "inline-block",
    width: "20px",
    marginRight: tokens.spacingHorizontalXS,
  },
  loadMoreText: {
    color: tokens.colorNeutralForeground3,
    marginRight: tokens.spacingHorizontalS,
  },
  rowParent: {
    backgroundColor: tokens.colorNeutralBackground2,
  },
  totalRow: {
    fontWeight: tokens.fontWeightSemibold,
    borderTop: `2px solid ${tokens.colorNeutralStroke1}`,
  },
  totalCell: {
    fontWeight: tokens.fontWeightSemibold,
  },
  loaderOverlay: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    minHeight: "320px",
  },
  emptyState: {
    padding: tokens.spacingVerticalXXL,
    textAlign: "center",
    color: tokens.colorNeutralForeground3,
  },
});

// ---------------------------------------------------------------------------
// Topic disambiguation — aggregation (4-level: Title → Utterance →
// Conversation ID → KPI URL).
// ---------------------------------------------------------------------------

/** Conversations expanded per click; large topics list newest first. */
const CONVERSATION_BATCH_SIZE = 200;

/** Newest conversation first; ties keep the busiest conversation first. */
function newestFirst(
  a: { latestDate: string; occurences?: number; total?: number },
  b: { latestDate: string; occurences?: number; total?: number },
): number {
  if (a.latestDate !== b.latestDate) return a.latestDate < b.latestDate ? 1 : -1;
  return (b.occurences ?? b.total ?? 0) - (a.occurences ?? a.total ?? 0);
}

interface TopicLeaf {
  /** PBI shows the raw KPI URL string in the deepest row of the pivot. */
  kpiUrl: string;
  occurences: number;
}

interface TopicConv {
  conversationId: string;
  occurences: number;
  /** Most recent conversation date (ISO); "" when unknown. */
  latestDate: string;
  kpiUrls: TopicLeaf[];
}

interface TopicUtterance {
  utterance: string;
  occurences: number;
  conversations: TopicConv[];
}

interface TopicGroup {
  title: string;
  occurences: number;
  utterances: TopicUtterance[];
}

function aggregateTopicDisambiguation(rows: IntentCandidateRow[]): {
  groups: TopicGroup[];
  total: number;
} {
  const titleMap = new Map<
    string,
    Map<string, Map<string, Map<string, number>>>
  >();
  const convDates = new Map<string, string>();
  for (const r of rows) {
    const title = (r.title ?? "").trim() || "—";
    const utt = (r.ambiguousUtterance ?? "").trim() || "—";
    const convId = (r.conversationId ?? "").trim() || "—";
    const url = (r.kpiUrl ?? "").trim() || "—";
    const dateKey = `${title}|${utt}|${convId}`;
    const date = r.conversationDate ?? "";
    if (date > (convDates.get(dateKey) ?? "")) convDates.set(dateKey, date);
    let utterMap = titleMap.get(title);
    if (!utterMap) {
      utterMap = new Map();
      titleMap.set(title, utterMap);
    }
    let convMap = utterMap.get(utt);
    if (!convMap) {
      convMap = new Map();
      utterMap.set(utt, convMap);
    }
    let urlMap = convMap.get(convId);
    if (!urlMap) {
      urlMap = new Map();
      convMap.set(convId, urlMap);
    }
    urlMap.set(url, (urlMap.get(url) ?? 0) + 1);
  }
  const groups: TopicGroup[] = [];
  let total = 0;
  for (const [title, utterMap] of titleMap) {
    const utterances: TopicUtterance[] = [];
    let titleTotal = 0;
    for (const [utterance, convMap] of utterMap) {
      const convs: TopicConv[] = [];
      let utterTotal = 0;
      for (const [conversationId, urlMap] of convMap) {
        const kpiUrls: TopicLeaf[] = [];
        let convTotal = 0;
        for (const [url, count] of urlMap) {
          kpiUrls.push({ kpiUrl: url, occurences: count });
          convTotal += count;
        }
        kpiUrls.sort((a, b) => b.occurences - a.occurences);
        convs.push({
          conversationId,
          occurences: convTotal,
          latestDate: convDates.get(`${title}|${utterance}|${conversationId}`) ?? "",
          kpiUrls,
        });
        utterTotal += convTotal;
      }
      convs.sort(newestFirst);
      utterances.push({ utterance, occurences: utterTotal, conversations: convs });
      titleTotal += utterTotal;
    }
    utterances.sort((a, b) => b.occurences - a.occurences);
    groups.push({ title, occurences: titleTotal, utterances });
    total += titleTotal;
  }
  groups.sort((a, b) => b.occurences - a.occurences);
  return { groups, total };
}

// ---------------------------------------------------------------------------
// Triggers and topics — aggregation
// ---------------------------------------------------------------------------

const OUTCOMES = ["Abandoned", "Escalated", "None", "Resolved"] as const;
type OutcomeBucket = (typeof OUTCOMES)[number];

/**
 * Bucket each row's outcome into the same four buckets the PBI pivot uses.
 * "None" catches every outcome that isn't one of the three known terminal
 * states (e.g. Unengaged, Engaged, empty/unknown) — this matches the way
 * the PBI report renders an empty Outcome column header as "None".
 */
function bucketOutcome(o: string | undefined): OutcomeBucket {
  switch (o) {
    case "Abandoned":
      return "Abandoned";
    case "Escalated":
      return "Escalated";
    case "Resolved":
      return "Resolved";
    default:
      return "None";
  }
}

interface TriggerLeaf {
  /** Deepest pivot row: one entry per KPI URL string seen for a conv. */
  kpiUrl: string;
  outcomes: Record<OutcomeBucket, number>;
  total: number;
}

interface TriggerConv {
  conversationId: string;
  outcomes: Record<OutcomeBucket, number>;
  total: number;
  /** Most recent conversation date (ISO); "" when unknown. */
  latestDate: string;
  kpiUrls: TriggerLeaf[];
}

interface TriggerTopicRow {
  componentName: string;
  outcomes: Record<OutcomeBucket, number>;
  total: number;
  conversations: TriggerConv[];
}

interface TriggerRow {
  trigger: string;
  outcomes: Record<OutcomeBucket, number>;
  total: number;
  topics: TriggerTopicRow[];
}

function aggregateTriggersAndTopics(rows: TraversedComponentRow[]): {
  triggers: TriggerRow[];
  columnTotals: Record<OutcomeBucket, number>;
  grandTotal: number;
} {
  // PBI's "Triggers and topics" matrix is a DISTINCTCOUNT(Session ID)
  // measure at every aggregation level — NOT a row count of the
  // Traversed Components table. A single session typically produces
  // multiple traversed-component rows (one per visited node) and PBI
  // de-duplicates by Session ID inside each pivot cell AND inside each
  // subtotal / grand total. Naive row-summation overstates Topic
  // Redirect / Intent Recognition counts by ~20% and the Abandoned
  // grand total by ~80% on the live tenant.
  //
  // We mirror PBI by tracking a Set<sessionId> per (trigger, topic,
  // conversation, kpiUrl) × outcome cell AND a parallel "level total"
  // Set per node. The display value is `set.size`; subtotals are the
  // size of the union of children sets (computed via add-during-walk).
  // Sessions with a blank Session ID get a synthetic-unique sentinel so
  // they each count once (matches PBI's behaviour where BLANK is one
  // distinct value but adjacent BLANK rows don't collapse together —
  // the underlying Traversed Component row id is the natural key there).
  type CellSets = {
    totalSet: Set<string>;
    outcomeSets: Record<OutcomeBucket, Set<string>>;
  };
  type UrlNode = CellSets;
  type ConvNode = CellSets & { urls: Map<string, UrlNode>; latestDate: string };
  type TopicNode = CellSets & { convs: Map<string, ConvNode> };
  type TrigNode = CellSets & { topics: Map<string, TopicNode> };

  const emptyCell = (): CellSets => ({
    totalSet: new Set<string>(),
    outcomeSets: {
      Abandoned: new Set<string>(),
      Escalated: new Set<string>(),
      None: new Set<string>(),
      Resolved: new Set<string>(),
    },
  });

  const triggerMap = new Map<string, TrigNode>();
  let rowIdx = 0;
  for (const r of rows) {
    const trig = (r.trigger ?? "").trim() || "—";
    const topic = (r.componentName ?? "").trim() || "—";
    const convId = (r.conversationId ?? "").trim() || "—";
    const url = (r.kpiUrl ?? "").trim() || "—";
    // Blank Session ID → unique sentinel per row so each contributes one
    // distinct "session" to its cell rather than collapsing many blanks
    // into a single distinct value. Matches PBI's DISTINCTCOUNT semantics
    // for the Traversed Components table where Session ID is rarely
    // blank but, when it is, the row's own primary key dedupes.
    const sid =
      (r.sessionId ?? "").trim() ||
      `__blank-${rowIdx}-${convId}-${url}`;
    const bucket = bucketOutcome(r.outcome);
    rowIdx += 1;

    let trigNode = triggerMap.get(trig);
    if (!trigNode) {
      trigNode = { ...emptyCell(), topics: new Map() };
      triggerMap.set(trig, trigNode);
    }
    trigNode.totalSet.add(sid);
    trigNode.outcomeSets[bucket].add(sid);

    let topicNode = trigNode.topics.get(topic);
    if (!topicNode) {
      topicNode = { ...emptyCell(), convs: new Map() };
      trigNode.topics.set(topic, topicNode);
    }
    topicNode.totalSet.add(sid);
    topicNode.outcomeSets[bucket].add(sid);

    let convNode = topicNode.convs.get(convId);
    if (!convNode) {
      convNode = { ...emptyCell(), urls: new Map(), latestDate: "" };
      topicNode.convs.set(convId, convNode);
    }
    if ((r.conversationDate ?? "") > convNode.latestDate) {
      convNode.latestDate = r.conversationDate ?? "";
    }
    convNode.totalSet.add(sid);
    convNode.outcomeSets[bucket].add(sid);

    let urlNode = convNode.urls.get(url);
    if (!urlNode) {
      urlNode = emptyCell();
      convNode.urls.set(url, urlNode);
    }
    urlNode.totalSet.add(sid);
    urlNode.outcomeSets[bucket].add(sid);
  }

  // Snapshot Set.size into the numeric shape the renderer expects.
  const cellToOutcomes = (c: CellSets): Record<OutcomeBucket, number> => ({
    Abandoned: c.outcomeSets.Abandoned.size,
    Escalated: c.outcomeSets.Escalated.size,
    None: c.outcomeSets.None.size,
    Resolved: c.outcomeSets.Resolved.size,
  });

  const triggers: TriggerRow[] = [];
  // Column totals and grand total need a true UNION across every leaf —
  // a session that touches the same outcome under two different triggers
  // counts once in the column total but twice in trigger subtotals. We
  // already added it to every node it appears in; for column totals we
  // walk leaves and union into top-level Sets here.
  const columnSets: Record<OutcomeBucket, Set<string>> = {
    Abandoned: new Set<string>(),
    Escalated: new Set<string>(),
    None: new Set<string>(),
    Resolved: new Set<string>(),
  };
  const grandTotalSet = new Set<string>();

  for (const [trigger, trigNode] of triggerMap) {
    const topics: TriggerTopicRow[] = [];
    for (const [componentName, topicNode] of trigNode.topics) {
      const convs: TriggerConv[] = [];
      for (const [conversationId, convNode] of topicNode.convs) {
        const kpiUrls: TriggerLeaf[] = [];
        for (const [url, urlNode] of convNode.urls) {
          kpiUrls.push({
            kpiUrl: url,
            outcomes: cellToOutcomes(urlNode),
            total: urlNode.totalSet.size,
          });
        }
        kpiUrls.sort((a, b) => b.total - a.total);
        convs.push({
          conversationId,
          outcomes: cellToOutcomes(convNode),
          total: convNode.totalSet.size,
          latestDate: convNode.latestDate,
          kpiUrls,
        });
      }
      convs.sort(newestFirst);
      topics.push({
        componentName,
        outcomes: cellToOutcomes(topicNode),
        total: topicNode.totalSet.size,
        conversations: convs,
      });
    }
    topics.sort((a, b) => b.total - a.total);
    triggers.push({
      trigger,
      outcomes: cellToOutcomes(trigNode),
      total: trigNode.totalSet.size,
      topics,
    });

    // Union session ids into the column / grand totals.
    for (const sid of trigNode.outcomeSets.Abandoned) columnSets.Abandoned.add(sid);
    for (const sid of trigNode.outcomeSets.Escalated) columnSets.Escalated.add(sid);
    for (const sid of trigNode.outcomeSets.None) columnSets.None.add(sid);
    for (const sid of trigNode.outcomeSets.Resolved) columnSets.Resolved.add(sid);
    for (const sid of trigNode.totalSet) grandTotalSet.add(sid);
  }
  triggers.sort((a, b) => b.total - a.total);
  const columnTotals: Record<OutcomeBucket, number> = {
    Abandoned: columnSets.Abandoned.size,
    Escalated: columnSets.Escalated.size,
    None: columnSets.None.size,
    Resolved: columnSets.Resolved.size,
  };
  return { triggers, columnTotals, grandTotal: grandTotalSet.size };
}

// ---------------------------------------------------------------------------
// Shared card shell
// ---------------------------------------------------------------------------

interface PivotCardProps {
  title: string;
  tooltip?: string;
  isLoading?: boolean;
  isEmpty?: boolean;
  children: React.ReactNode;
}

const PivotCard: React.FC<PivotCardProps> = ({
  title,
  tooltip,
  isLoading,
  isEmpty,
  children,
}) => {
  const styles = useStyles();
  return (
    <Card className={styles.card}>
      <CardHeader
        header={
          <div className={styles.headerRow}>
            <Subtitle2>{title}</Subtitle2>
            {tooltip ? <InfoTooltip content={tooltip} subject={title} /> : null}
          </div>
        }
      />
      <div className={styles.bodyWrapper}>
        {isLoading ? (
          <div className={styles.loaderOverlay}>
            <Spinner size="medium" label="Loading..." />
          </div>
        ) : isEmpty ? (
          <div className={styles.emptyState}>No rows in scope.</div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
};

// ---------------------------------------------------------------------------
// Topic disambiguation pivot — 4-level expand/collapse:
// Title → Utterance → Conversation ID → KPI URL.
// Each row carries an Occurences count (intent-candidate row count).
// ---------------------------------------------------------------------------

interface LoadMoreRowProps {
  colSpan: number;
  shown: number;
  total: number;
  onLoadMore: () => void;
}

/**
 * Footer row under an expanded topic: large topics render conversations in
 * batches (newest first) so expanding never freezes the page.
 */
const LoadMoreRow: React.FC<LoadMoreRowProps> = ({ colSpan, shown, total, onLoadMore }) => {
  const styles = useStyles();
  if (total <= shown) return null;
  const next = Math.min(CONVERSATION_BATCH_SIZE, total - shown);
  return (
    <tr>
      <td colSpan={colSpan} className={mergeClasses(styles.td, styles.tdLabel, styles.tdLabelL3)}>
        <span className={styles.expandSpacer} aria-hidden />
        <Caption1 className={styles.loadMoreText}>
          Showing the newest {shown.toLocaleString()} of {total.toLocaleString()} conversations
        </Caption1>
        <Button appearance="transparent" size="small" onClick={onLoadMore}>
          Load {next.toLocaleString()} more
        </Button>
      </td>
    </tr>
  );
};

interface TopicDisambiguationPivotProps {
  rows: IntentCandidateRow[];
  isLoading: boolean;
}

const TopicDisambiguationPivot: React.FC<TopicDisambiguationPivotProps> = ({
  rows,
  isLoading,
}) => {
  const styles = useStyles();
  const { groups, total } = useMemo(
    () => aggregateTopicDisambiguation(rows),
    [rows],
  );
  // Composite-key expansion map. Each level uses a different key namespace:
  //   L1 = `t::${title}`
  //   L2 = `u::${title}|${utterance}`
  //   L3 = `c::${title}|${utterance}|${convId}`
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = useCallback((key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);
  const [shown, setShown] = useState<Record<string, number>>({});
  const loadMore = useCallback((key: string) => {
    setShown((prev) => ({
      ...prev,
      [key]: (prev[key] ?? CONVERSATION_BATCH_SIZE) + CONVERSATION_BATCH_SIZE,
    }));
  }, []);

  return (
    <PivotCard
      title="Topic disambiguation"
      tooltip="Intent candidates the agent surfaced for ambiguous utterances. Expand a topic to see the underlying utterances, then drill into individual conversations and their KPI URLs."
      isLoading={isLoading}
      isEmpty={!isLoading && groups.length === 0}
    >
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={mergeClasses(styles.th, styles.thFirst)} scope="col">
              Topic &middot; Utterance &middot; Conversation &middot; KPI URL
            </th>
            <th className={styles.th} scope="col">Occurences</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const titleKey = `t::${g.title}`;
            const titleOpen = !!expanded[titleKey];
            return (
              <React.Fragment key={titleKey}>
                <tr className={styles.rowParent}>
                  <td className={mergeClasses(styles.td, styles.tdLabel)}>
                    <PivotExpandButton
                      expanded={titleOpen}
                      label={g.title}
                      onClick={() => toggle(titleKey)}
                    />
                    {g.title}
                  </td>
                  <td className={styles.td}>{g.occurences.toLocaleString()}</td>
                </tr>
                {titleOpen
                  ? g.utterances.map((u, ui) => {
                      const uttKey = `u::${g.title}|${u.utterance}`;
                      const uttOpen = !!expanded[uttKey];
                      return (
                        <React.Fragment key={`${titleKey}-${ui}`}>
                          <tr>
                            <td
                              className={mergeClasses(
                                styles.td,
                                styles.tdLabel,
                                styles.tdLabelL2,
                              )}
                            >
                              <PivotExpandButton
                                expanded={uttOpen}
                                label={u.utterance}
                                onClick={() => toggle(uttKey)}
                              />
                              {u.utterance}
                            </td>
                            <td className={styles.td}>
                              {u.occurences.toLocaleString()}
                            </td>
                          </tr>
                          {uttOpen
                            ? u.conversations.slice(0, shown[uttKey] ?? CONVERSATION_BATCH_SIZE).map((c, ci) => {
                                const convKey = `c::${g.title}|${u.utterance}|${c.conversationId}`;
                                const convOpen = !!expanded[convKey];
                                return (
                                  <React.Fragment key={`${uttKey}-${ci}`}>
                                    <tr>
                                      <td
                                        className={mergeClasses(
                                          styles.td,
                                          styles.tdLabel,
                                          styles.tdLabelL3,
                                        )}
                                      >
                                        <PivotExpandButton
                                          expanded={convOpen}
                                          label={c.conversationId}
                                          onClick={() => toggle(convKey)}
                                        />
                                        <span className={styles.convIdMono} title={c.conversationId}>
                                          {c.conversationId}
                                        </span>
                                      </td>
                                      <td className={styles.td}>
                                        {c.occurences.toLocaleString()}
                                      </td>
                                    </tr>
                                    {convOpen
                                      ? c.kpiUrls.map((leaf, li) => (
                                          <tr key={`${convKey}-${li}`}>
                                            <td
                                              className={mergeClasses(
                                                styles.td,
                                                styles.tdLabel,
                                                styles.tdLabelL4,
                                              )}
                                            >
                                              <span
                                                className={styles.expandSpacer}
                                                aria-hidden
                                              />
                                              <KpiUrlLink
                                                href={leaf.kpiUrl && leaf.kpiUrl !== "—" ? leaf.kpiUrl : undefined}
                                                ariaLabel="Open KPI record"
                                              />
                                            </td>
                                            <td className={styles.td}>
                                              {leaf.occurences.toLocaleString()}
                                            </td>
                                          </tr>
                                        ))
                                      : null}
                                  </React.Fragment>
                                );
                              })
                            : null}
                          {uttOpen ? (
                            <LoadMoreRow
                              colSpan={2}
                              shown={shown[uttKey] ?? CONVERSATION_BATCH_SIZE}
                              total={u.conversations.length}
                              onLoadMore={() => loadMore(uttKey)}
                            />
                          ) : null}
                        </React.Fragment>
                      );
                    })
                  : null}
              </React.Fragment>
            );
          })}
          <tr className={styles.totalRow}>
            <td
              className={mergeClasses(
                styles.td,
                styles.tdLabel,
                styles.totalCell,
              )}
            >
              <span className={styles.expandSpacer} aria-hidden />
              Total
            </td>
            <td className={mergeClasses(styles.td, styles.totalCell)}>
              {total.toLocaleString()}
            </td>
          </tr>
        </tbody>
      </table>
    </PivotCard>
  );
};

// ---------------------------------------------------------------------------
// Triggers and topics pivot — 4-level expand/collapse:
// Trigger → Topic → Conversation ID → KPI URL. Columns are outcome buckets
// {Abandoned, Escalated, None, Resolved} plus Total.
// ---------------------------------------------------------------------------

interface TriggersAndTopicsPivotProps {
  rows: TraversedComponentRow[];
  isLoading: boolean;
}

const TriggersAndTopicsPivot: React.FC<TriggersAndTopicsPivotProps> = ({
  rows,
  isLoading,
}) => {
  const styles = useStyles();
  const { triggers, columnTotals, grandTotal } = useMemo(
    () => aggregateTriggersAndTopics(rows),
    [rows],
  );
  // Composite-key expansion map:
  //   L1 = `tr::${trigger}`
  //   L2 = `tp::${trigger}|${topic}`
  //   L3 = `cv::${trigger}|${topic}|${convId}`
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = useCallback((key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);
  const [shown, setShown] = useState<Record<string, number>>({});
  const loadMore = useCallback((key: string) => {
    setShown((prev) => ({
      ...prev,
      [key]: (prev[key] ?? CONVERSATION_BATCH_SIZE) + CONVERSATION_BATCH_SIZE,
    }));
  }, []);

  return (
    <PivotCard
      title="Triggers and topics"
      tooltip="Sessions split by what triggered the topic, the topic itself, the conversation and its KPI URL. Each row shows outcome counts (Abandoned / Escalated / None / Resolved). Expand any row to drill deeper."
      isLoading={isLoading}
      isEmpty={!isLoading && triggers.length === 0}
    >
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={mergeClasses(styles.th, styles.thFirst)} scope="col">
              Trigger &middot; Topic &middot; Conversation &middot; KPI URL
            </th>
            {OUTCOMES.map((o) => (
              <th key={o} className={styles.th} scope="col">
                {o}
              </th>
            ))}
            <th className={styles.th} scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {triggers.map((t) => {
            const trigKey = `tr::${t.trigger}`;
            const trigOpen = !!expanded[trigKey];
            return (
              <React.Fragment key={trigKey}>
                <tr className={styles.rowParent}>
                  <td className={mergeClasses(styles.td, styles.tdLabel)}>
                    <PivotExpandButton
                      expanded={trigOpen}
                      label={t.trigger}
                      onClick={() => toggle(trigKey)}
                    />
                    {t.trigger}
                  </td>
                  {OUTCOMES.map((o) => (
                    <td key={o} className={styles.td}>
                      {t.outcomes[o].toLocaleString()}
                    </td>
                  ))}
                  <td className={mergeClasses(styles.td, styles.totalCell)}>
                    {t.total.toLocaleString()}
                  </td>
                </tr>
                {trigOpen
                  ? t.topics.map((tp, tpi) => {
                      const topicKey = `tp::${t.trigger}|${tp.componentName}`;
                      const topicOpen = !!expanded[topicKey];
                      return (
                        <React.Fragment key={`${trigKey}-${tpi}`}>
                          <tr>
                            <td
                              className={mergeClasses(
                                styles.td,
                                styles.tdLabel,
                                styles.tdLabelL2,
                              )}
                            >
                              <PivotExpandButton
                                expanded={topicOpen}
                                label={tp.componentName}
                                onClick={() => toggle(topicKey)}
                              />
                              {tp.componentName}
                            </td>
                            {OUTCOMES.map((o) => (
                              <td key={o} className={styles.td}>
                                {tp.outcomes[o].toLocaleString()}
                              </td>
                            ))}
                            <td className={mergeClasses(styles.td, styles.totalCell)}>
                              {tp.total.toLocaleString()}
                            </td>
                          </tr>
                          {topicOpen
                            ? tp.conversations.slice(0, shown[topicKey] ?? CONVERSATION_BATCH_SIZE).map((c, ci) => {
                                const convKey = `cv::${t.trigger}|${tp.componentName}|${c.conversationId}`;
                                const convOpen = !!expanded[convKey];
                                return (
                                  <React.Fragment key={`${topicKey}-${ci}`}>
                                    <tr>
                                      <td
                                        className={mergeClasses(
                                          styles.td,
                                          styles.tdLabel,
                                          styles.tdLabelL3,
                                        )}
                                      >
                                        <PivotExpandButton
                                          expanded={convOpen}
                                          label={c.conversationId}
                                          onClick={() => toggle(convKey)}
                                        />
                                        <span className={styles.convIdMono} title={c.conversationId}>
                                          {c.conversationId}
                                        </span>
                                      </td>
                                      {OUTCOMES.map((o) => (
                                        <td key={o} className={styles.td}>
                                          {c.outcomes[o].toLocaleString()}
                                        </td>
                                      ))}
                                      <td
                                        className={mergeClasses(
                                          styles.td,
                                          styles.totalCell,
                                        )}
                                      >
                                        {c.total.toLocaleString()}
                                      </td>
                                    </tr>
                                    {convOpen
                                      ? c.kpiUrls.map((leaf, li) => (
                                          <tr key={`${convKey}-${li}`}>
                                            <td
                                              className={mergeClasses(
                                                styles.td,
                                                styles.tdLabel,
                                                styles.tdLabelL4,
                                              )}
                                            >
                                              <span
                                                className={styles.expandSpacer}
                                                aria-hidden
                                              />
                                              <KpiUrlLink
                                                href={leaf.kpiUrl && leaf.kpiUrl !== "—" ? leaf.kpiUrl : undefined}
                                                ariaLabel="Open KPI record"
                                              />
                                            </td>
                                            {OUTCOMES.map((o) => (
                                              <td key={o} className={styles.td}>
                                                {leaf.outcomes[o].toLocaleString()}
                                              </td>
                                            ))}
                                            <td
                                              className={mergeClasses(
                                                styles.td,
                                                styles.totalCell,
                                              )}
                                            >
                                              {leaf.total.toLocaleString()}
                                            </td>
                                          </tr>
                                        ))
                                      : null}
                                  </React.Fragment>
                                );
                              })
                            : null}
                          {topicOpen ? (
                            <LoadMoreRow
                              colSpan={OUTCOMES.length + 2}
                              shown={shown[topicKey] ?? CONVERSATION_BATCH_SIZE}
                              total={tp.conversations.length}
                              onLoadMore={() => loadMore(topicKey)}
                            />
                          ) : null}
                        </React.Fragment>
                      );
                    })
                  : null}
              </React.Fragment>
            );
          })}
          <tr className={styles.totalRow}>
            <td
              className={mergeClasses(
                styles.td,
                styles.tdLabel,
                styles.totalCell,
              )}
            >
              <span className={styles.expandSpacer} aria-hidden />
              Total
            </td>
            {OUTCOMES.map((o) => (
              <td
                key={o}
                className={mergeClasses(styles.td, styles.totalCell)}
              >
                {columnTotals[o].toLocaleString()}
              </td>
            ))}
            <td className={mergeClasses(styles.td, styles.totalCell)}>
              {grandTotal.toLocaleString()}
            </td>
          </tr>
        </tbody>
      </table>
    </PivotCard>
  );
};

// ---------------------------------------------------------------------------
// Tab
// ---------------------------------------------------------------------------

const TopicsTab: React.FC = () => {
  const styles = useStyles();
  const intentsQuery = usePluginRows<IntentCandidateRow>("listIntentCandidates");
  const componentsQuery = usePluginRows<TraversedComponentRow>("listTraversedComponents");

  const isMock =
    (intentsQuery.data?.isMock ?? false) || (componentsQuery.data?.isMock ?? false);
  const truncated =
    (intentsQuery.data?.truncated ?? false) || (componentsQuery.data?.truncated ?? false);
  const intentsLoading = intentsQuery.isLoading || intentsQuery.isPending;
  const componentsLoading = componentsQuery.isLoading || componentsQuery.isPending;

  return (
    <div className={styles.stack}>
      <PluginPendingBanner isMock={isMock} truncated={truncated} />
      <div className={styles.row}>
        <TopicDisambiguationPivot
          rows={rowsOf(intentsQuery.data)}
          isLoading={intentsLoading}
        />
        <TriggersAndTopicsPivot
          rows={rowsOf(componentsQuery.data)}
          isLoading={componentsLoading}
        />
      </div>
    </div>
  );
};

export default TopicsTab;
