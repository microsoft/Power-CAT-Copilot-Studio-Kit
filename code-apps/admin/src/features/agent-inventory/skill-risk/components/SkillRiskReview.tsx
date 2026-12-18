import { useId, useMemo, useState } from 'react';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Card,
  CounterBadge,
  Dropdown,
  Option,
  Subtitle2,
  Tab,
  TabList,
  ToggleButton,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { CheckmarkCircleRegular, ChevronRightRegular, DocumentRegular, ShieldTaskRegular } from '@fluentui/react-icons';
import { SeverityBadge, SkillFindingDetail } from './SkillRiskParts';
import { SkillFilesView } from './SkillFilesView';
import { SEVERITY_LABEL, findingLocations, groupFindings, skillFiles } from '../skillRiskLogic';
import type { FindingGroupBy, SkillFindingLocation, SkillRiskEntry, SkillSecuritySummary } from '../skillRiskLogic';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, width: '100%' },
  card: {
    width: '100%',
    boxSizing: 'border-box',
    padding: tokens.spacingHorizontalL,
    gap: tokens.spacingVerticalL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow2,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  summaryText: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0 },
  summaryTitle: { margin: 0 },
  metrics: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, max-content) minmax(240px, 1fr)',
    alignItems: 'center',
    margin: 0,
    padding: `${tokens.spacingVerticalM} 0 0`,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    '@media (max-width: 760px)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', rowGap: tokens.spacingVerticalM },
  },
  metric: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    minWidth: 0,
    padding: `0 ${tokens.spacingHorizontalXXL}`,
    borderLeft: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    ':first-child': { paddingLeft: 0, borderLeft: 'none' },
  },
  metricValue: { fontSize: tokens.fontSizeHero700, fontWeight: tokens.fontWeightSemibold, lineHeight: tokens.lineHeightHero700 },
  danger: { color: tokens.colorPaletteRedForeground1 },
  severity: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    minWidth: 0,
    '@media (max-width: 760px)': { gridColumn: '1 / -1', paddingLeft: 0, borderLeft: 'none' },
  },
  bar: { display: 'flex', gap: '3px', height: '10px' },
  segment: { flexBasis: 0, minWidth: '16px', borderRadius: tokens.borderRadiusCircular },
  legend: { display: 'flex', flexWrap: 'wrap', columnGap: tokens.spacingHorizontalL, rowGap: tokens.spacingVerticalXXS, margin: 0, padding: 0, listStyle: 'none' },
  legendItem: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, color: tokens.colorNeutralForeground3 },
  legendCount: { color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  dot: { width: '8px', height: '8px', borderRadius: tokens.borderRadiusCircular, flexShrink: 0 },
  critical: { backgroundColor: tokens.colorPaletteCranberryBorderActive },
  high: { backgroundColor: tokens.colorPalettePumpkinBorderActive },
  medium: { backgroundColor: tokens.colorPaletteMarigoldBorderActive },
  low: { backgroundColor: tokens.colorPaletteYellowBorderActive },
  sectionHead: { display: 'flex', alignItems: 'baseline', gap: tokens.spacingHorizontalS, '& h3': { margin: 0 } },
  skillCard: {
    width: '100%',
    boxSizing: 'border-box',
    padding: 0,
    gap: 0,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow2,
    backgroundColor: tokens.colorNeutralBackground1,
    overflow: 'hidden',
  },
  skillHeaderButton: {
    height: 'auto',
    minHeight: '72px',
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    textAlign: 'left',
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
  },
  skillHead: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    width: '100%',
    '@media (max-width: 600px)': { gridTemplateColumns: 'minmax(0, 1fr)', rowGap: tokens.spacingVerticalXS },
  },
  skillText: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0 },
  description: {
    color: tokens.colorNeutralForeground3,
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  skillMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  muted: { color: tokens.colorNeutralForeground3 },
  skillPanel: {
    margin: 0,
    padding: `0 ${tokens.spacingHorizontalL} ${tokens.spacingVerticalL}`,
  },
  details: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  detailTabs: { flexWrap: 'wrap', marginLeft: `calc(${tokens.spacingHorizontalMNudge} * -1)` },
  tabCount: { marginLeft: tokens.spacingHorizontalXS },
  detailPanel: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  toolbar: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spacingHorizontalXS },
  toolbarEnd: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, marginLeft: 'auto' },
  groupBy: { minWidth: '140px' },
  findingList: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  group: {
    margin: 0,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground1,
  },
  groupHeading: { margin: 0 },
  groupHead: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    minWidth: 0,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalM}`,
    border: 'none',
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.colorNeutralBackground2Hover },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: `-${tokens.strokeWidthThick}` },
  },
  groupOpen: { borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
  chevron: { flexShrink: 0, color: tokens.colorNeutralForeground3, transitionProperty: 'transform', transitionDuration: tokens.durationFaster },
  chevronOpen: { transform: 'rotate(90deg)' },
  groupLabel: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  groupRule: { fontFamily: tokens.fontFamilyMonospace, fontWeight: tokens.fontWeightRegular, color: tokens.colorNeutralForeground3, flexShrink: 0 },
  groupCount: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    marginLeft: 'auto',
    flexShrink: 0,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground3,
  },
  groupSev: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  groupSevCount: { color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  groupIcon: { flexShrink: 0, fontSize: '16px', color: tokens.colorNeutralForeground3 },
  groupDot: { width: '10px', height: '10px', borderRadius: tokens.borderRadiusCircular, flexShrink: 0 },
  clean: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, color: tokens.colorPaletteGreenForeground1 },
});

type SkillView = 'findings' | 'content';

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'info'];

const GROUP_BY_LABEL: Record<FindingGroupBy, string> = { severity: 'Severity', rule: 'Check type', file: 'File' };

/** Findings and Skill content (files) for one skill. */
function SkillDetails({ entry }: { entry: SkillRiskEntry }) {
  const styles = useStyles();
  const id = useId();
  const [view, setView] = useState<SkillView>(entry.findings.length > 0 ? 'findings' : 'content');
  const [target, setTarget] = useState<SkillFindingLocation>();
  const findings = entry.findings;
  const files = useMemo(() => skillFiles(entry), [entry]);
  const locations = useMemo(() => findingLocations(files), [files]);
  const sorted = useMemo(
    () => [...findings].sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity)),
    [findings],
  );
  const severities = SEVERITY_ORDER.filter((severity) => findings.some((f) => f.severity === severity));
  const [severityFilter, setSeverityFilter] = useState<string>();
  const shown = useMemo(
    () => (severityFilter ? sorted.filter((f) => f.severity === severityFilter) : sorted),
    [sorted, severityFilter],
  );
  const [openItems, setOpenItems] = useState<string[]>(sorted.length > 0 ? [sorted[0].id] : []);
  const allOpen = shown.length > 0 && shown.every((f) => openItems.includes(f.id));
  const [groupBy, setGroupBy] = useState<FindingGroupBy>('severity');
  const groups = useMemo(() => groupFindings(shown, groupBy, locations), [shown, groupBy, locations]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggleGroup = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const changeGroupBy = (next: FindingGroupBy) => {
    setGroupBy(next);
    setCollapsed(new Set());
  };

  const selectView = (next: SkillView) => {
    setTarget(undefined);
    setView(next);
  };
  const viewInFile = (location: SkillFindingLocation) => {
    setTarget(location);
    setView('content');
    // The clicked button unmounts with the findings list, so keep keyboard focus on the tab that now shows the file.
    requestAnimationFrame(() => document.getElementById(`${id}-content`)?.focus());
  };

  return (
    <div className={styles.details}>
      <TabList
        className={styles.detailTabs}
        size="medium"
        aria-label={`Review ${entry.skill.Name}`}
        selectedValue={view}
        onTabSelect={(_, data) => selectView(data.value as SkillView)}
      >
        <Tab id={`${id}-findings`} aria-controls={`${id}-panel`} value="findings">
          Findings
          <CounterBadge
            className={styles.tabCount}
            count={findings.length}
            showZero
            size="small"
            appearance="ghost"
            color={findings.length > 0 ? 'danger' : 'informative'}
          />
        </Tab>
        <Tab id={`${id}-content`} aria-controls={`${id}-panel`} value="content">
          Skill content
          <CounterBadge className={styles.tabCount} count={files.length} showZero size="small" appearance="ghost" color="informative" />
        </Tab>
      </TabList>
      <div className={styles.detailPanel} id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`}>
        {view === 'content' && <SkillFilesView entry={entry} initialPath={target?.path} initialLine={target?.line} />}
        {view === 'findings' && (findings.length > 0
          ? (
            <>
              <div className={styles.toolbar} role="group" aria-label="Filter findings by severity">
                <ToggleButton
                  size="small"
                  shape="circular"
                  appearance={severityFilter ? 'subtle' : undefined}
                  checked={!severityFilter}
                  onClick={() => setSeverityFilter(undefined)}
                >
                  All ({findings.length})
                </ToggleButton>
                {severities.map((severity) => (
                  <ToggleButton
                    key={severity}
                    size="small"
                    shape="circular"
                    appearance={severityFilter === severity ? undefined : 'subtle'}
                    checked={severityFilter === severity}
                    onClick={() => setSeverityFilter(severityFilter === severity ? undefined : severity)}
                  >
                    {SEVERITY_LABEL[severity] ?? severity} ({findings.filter((f) => f.severity === severity).length})
                  </ToggleButton>
                ))}
                <span className={styles.toolbarEnd}>
                  <Caption1 id={`${id}-group-by`} className={styles.muted}>Group by</Caption1>
                  <Dropdown
                    className={styles.groupBy}
                    size="small"
                    aria-labelledby={`${id}-group-by`}
                    value={GROUP_BY_LABEL[groupBy]}
                    selectedOptions={[groupBy]}
                    onOptionSelect={(_, data) => data.optionValue && changeGroupBy(data.optionValue as FindingGroupBy)}
                  >
                    {(Object.keys(GROUP_BY_LABEL) as FindingGroupBy[]).map((key) => (
                      <Option key={key} value={key}>{GROUP_BY_LABEL[key]}</Option>
                    ))}
                  </Dropdown>
                  <Button size="small" appearance="transparent" onClick={() => {
                    setOpenItems(allOpen ? [] : shown.map((f) => f.id));
                    if (!allOpen) setCollapsed(new Set());
                  }}>
                    {allOpen ? 'Collapse all' : 'Expand all'}
                  </Button>
                </span>
              </div>
              <Accordion
                className={styles.findingList}
                multiple
                collapsible
                openItems={openItems}
                onToggle={(_, data) => setOpenItems(data.openItems.map(String))}
              >
                {groups.map((group) => {
                  const open = !collapsed.has(group.key);
                  const bodyId = `${id}-group-${group.key}`;
                  return (
                    <section key={group.key} className={styles.group} aria-label={`${group.label}, ${group.findings.length} findings`}>
                      <h4 className={styles.groupHeading}>
                        <button
                          type="button"
                          className={mergeClasses(styles.groupHead, open && styles.groupOpen)}
                          aria-expanded={open}
                          aria-controls={bodyId}
                          onClick={() => toggleGroup(group.key)}
                        >
                          <ChevronRightRegular className={mergeClasses(styles.chevron, open && styles.chevronOpen)} aria-hidden="true" />
                          {groupBy === 'severity' && (
                            <span className={mergeClasses(styles.groupDot, (styles as Record<string, string>)[group.key])} aria-hidden="true" />
                          )}
                          {groupBy === 'file' && <DocumentRegular className={styles.groupIcon} aria-hidden="true" />}
                          {groupBy === 'rule' && <ShieldTaskRegular className={styles.groupIcon} aria-hidden="true" />}
                          <span className={styles.groupLabel} title={group.label}>{group.label}</span>
                          {group.ruleId && <Caption1 className={styles.groupRule}>{group.ruleId}</Caption1>}
                          <span className={styles.groupCount}>
                            {groupBy === 'severity'
                              ? <Caption1>{group.findings.length} {group.findings.length === 1 ? 'finding' : 'findings'}</Caption1>
                              : SEVERITY_ORDER.map((severity) => {
                                const count = group.findings.filter((f) => f.severity === severity).length;
                                return count > 0 && (
                                  <Caption1 key={severity} className={styles.groupSev} title={`${count} ${SEVERITY_LABEL[severity] ?? severity}`}>
                                    <span className={mergeClasses(styles.dot, (styles as Record<string, string>)[severity])} aria-hidden="true" />
                                    <span className={styles.groupSevCount}>{count}</span>
                                    {SEVERITY_LABEL[severity] ?? severity}
                                  </Caption1>
                                );
                              })}
                          </span>
                        </button>
                      </h4>
                      <div id={bodyId} hidden={!open}>
                        {open && group.findings.map((finding) => {
                          const location = locations.get(finding.id);
                          return (
                            <SkillFindingDetail
                              key={finding.id}
                              finding={finding}
                              location={location}
                              flush
                              showSeverity={groupBy !== 'severity'}
                              showFile={groupBy !== 'file'}
                              showRule={groupBy !== 'rule'}
                              onViewInFile={location ? () => viewInFile(location) : undefined}
                            />
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </Accordion>
            </>
          )
          : (
            <span className={styles.clean}>
              <CheckmarkCircleRegular />
              <Body1>No security risks found in this skill or its files.</Body1>
            </span>
          ))}
      </div>
    </div>
  );
}

const SEVERITIES = [
  ['critical', 'Critical'],
  ['high', 'High'],
  ['medium', 'Medium'],
  ['low', 'Low'],
] as const;

function Metric({ value, label, danger = false }: { value: number; label: string; danger?: boolean }) {
  const styles = useStyles();
  return (
    <div className={styles.metric}>
      <span className={mergeClasses(styles.metricValue, danger && value > 0 && styles.danger)}>{value.toLocaleString()}</span>
      <Caption1 className={styles.muted}>{label}</Caption1>
    </div>
  );
}

/** Findings per severity as one segmented bar with a legend. */
function SeverityBreakdown({ counts, total }: { counts: Record<string, number>; total: number }) {
  const styles = useStyles();
  const tone = styles as Record<string, string>;
  const breakdown = SEVERITIES.map(([key, label]) => `${label} ${counts[key]}`).join(', ');
  return (
    <div className={mergeClasses(styles.metric, styles.severity)}>
      <Caption1 className={styles.muted}>Findings by severity</Caption1>
      {total > 0 ? (
        <>
          <div className={styles.bar} role="img" aria-label={`${total} findings: ${breakdown}`}>
            {SEVERITIES.filter(([key]) => counts[key] > 0).map(([key]) => (
              <span key={key} className={mergeClasses(styles.segment, tone[key])} style={{ flexGrow: counts[key] }} />
            ))}
          </div>
          <ul className={styles.legend} aria-hidden="true">
            {SEVERITIES.map(([key, label]) => (
              <li key={key} className={styles.legendItem}>
                <span className={mergeClasses(styles.dot, tone[key])} />
                <Caption1>{label} <span className={styles.legendCount}>{counts[key]}</span></Caption1>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Body1>No findings</Body1>
      )}
    </div>
  );
}

export interface SkillRiskReviewProps {
  summary: SkillSecuritySummary;
}

/**
 * Full skill risk review for one agent: summary, then each skill with its findings and highlighted files.
 * Takes the result of `assessAgentSkillRisk(agent)`, so it can sit in the detail page tab, a drawer or a dialog.
 */
export function SkillRiskReview({ summary }: SkillRiskReviewProps) {
  const styles = useStyles();
  const { skills, riskySkills, skillsChecked } = summary;
  const all = riskySkills.flatMap((entry) => entry.findings);
  const counts: Record<string, number> = Object.fromEntries(
    SEVERITIES.map(([key]) => [key, all.filter((f) => f.severity === key).length]),
  );

  return (
    <div className={styles.root}>
      <Card className={styles.card} appearance="filled">
        <div className={styles.summaryText}>
          <Subtitle2 as="h2" className={styles.summaryTitle}>Skill risk review</Subtitle2>
          <Caption1 className={styles.muted}>
            Each skill's instructions (SKILL.md) and files are checked for patterns that can expose data, leak
            credentials, override the agent's instructions, or take destructive actions without oversight.
          </Caption1>
        </div>
        <div className={styles.metrics} aria-label="Scan summary" role="group">
          <Metric value={skillsChecked} label="Skills scanned" />
          <Metric value={riskySkills.length} label="Skills flagged" danger />
          <Metric value={all.length} label="Findings" />
          <SeverityBreakdown counts={counts} total={all.length} />
        </div>
      </Card>

      <div className={styles.sectionHead}>
        <Body1Strong as="h3">Skills</Body1Strong>
        <Caption1 className={styles.muted}>{skills.length.toLocaleString()} scanned · flagged skills first</Caption1>
      </div>

      {skills.map((entry) => {
        const risky = entry.findings.length > 0;
        const fileCount = skillFiles(entry).length;
        return (
          <Card key={entry.skill.Name} className={styles.skillCard} appearance="filled" aria-label={entry.skill.Name}>
            <Accordion collapsible defaultOpenItems={risky ? ['review'] : []}>
              <AccordionItem value="review">
                <AccordionHeader expandIconPosition="end" size="large" button={{ className: styles.skillHeaderButton }}>
                  <span className={styles.skillHead}>
                    <span className={styles.skillText}>
                      <Body1Strong>{entry.skill.Name}</Body1Strong>
                      {entry.skill.Description && (
                        <Caption1 className={styles.description} title={entry.skill.Description}>{entry.skill.Description}</Caption1>
                      )}
                    </span>
                    <span className={styles.skillMeta}>
                      <Caption1 className={styles.muted}>
                        {risky ? `${entry.findings.length} ${entry.findings.length === 1 ? 'finding' : 'findings'} · ` : ''}
                        {fileCount} {fileCount === 1 ? 'file' : 'files'}
                      </Caption1>
                      {risky && entry.highest ? (
                        <SeverityBadge severity={entry.highest} risk />
                      ) : (
                        <Badge appearance="outline" color="success" shape="rounded">No risks found</Badge>
                      )}
                    </span>
                  </span>
                </AccordionHeader>
                <AccordionPanel className={styles.skillPanel}>
                  <SkillDetails entry={entry} />
                </AccordionPanel>
              </AccordionItem>
            </Accordion>
          </Card>
        );
      })}
    </div>
  );
}
