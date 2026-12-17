import { useId, useState } from 'react';
import {
  Badge,
  Body1,
  Body1Strong,
  Caption1,
  Card,
  Subtitle2,
  Tab,
  TabList,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { CheckmarkCircleRegular, ShieldCheckmarkRegular, ShieldErrorRegular } from '@fluentui/react-icons';
import { SeverityBadge, SkillFindingDetail } from '../../skill-risk/components/SkillRiskParts';
import { SkillFilesView } from '../../skill-risk/components/SkillFilesView';
import { skillFiles } from '../../skill-risk/skillRiskLogic';
import type { SkillRiskEntry, SkillSecuritySummary } from '../../skill-risk/skillRiskLogic';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, width: '100%' },
  card: {
    width: '100%',
    boxSizing: 'border-box',
    padding: tokens.spacingHorizontalL,
    gap: tokens.spacingVerticalM,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow2,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  summaryHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: tokens.spacingHorizontalM },
  summaryTitle: { margin: 0 },
  stats: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    paddingTop: tokens.spacingVerticalM,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    '@media (max-width: 720px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', rowGap: tokens.spacingVerticalM },
  },
  stat: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    paddingRight: tokens.spacingHorizontalM,
    ':not(:first-child)': {
      paddingLeft: tokens.spacingHorizontalL,
      borderLeft: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    },
  },
  statValue: { fontSize: tokens.fontSizeBase500, fontWeight: tokens.fontWeightSemibold, lineHeight: tokens.lineHeightBase500 },
  brand: { color: tokens.colorBrandForeground1 },
  danger: { color: tokens.colorPaletteRedForeground1 },
  warning: { color: tokens.colorPaletteMarigoldForeground1 },
  skillHead: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    width: '100%',
    textAlign: 'left',
    '@media (max-width: 600px)': {
      gridTemplateColumns: 'auto minmax(0, 1fr)',
    },
  },
  skillIcon: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '36px',
    height: '36px',
    borderRadius: tokens.borderRadiusCircular,
    fontSize: '20px',
  },
  iconClean: { backgroundColor: tokens.colorPaletteGreenBackground1, color: tokens.colorPaletteGreenForeground1 },
  iconRisk: { backgroundColor: tokens.colorPaletteRedBackground1, color: tokens.colorPaletteRedForeground1 },
  skillText: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0, overflowWrap: 'anywhere' },
  skillBadges: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    '@media (max-width: 600px)': { gridColumn: '2' },
  },
  muted: { color: tokens.colorNeutralForeground3 },
  details: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    paddingTop: tokens.spacingVerticalM,
  },
  detailTabs: {
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalXS,
    padding: tokens.spacingHorizontalXS,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  detailPanel: {
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  disclosure: {
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    '& > summary': {
      cursor: 'pointer',
      paddingBlock: tokens.spacingVerticalS,
      color: tokens.colorBrandForeground1,
      fontWeight: tokens.fontWeightSemibold,
    },
  },
  clean: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, color: tokens.colorPaletteGreenForeground1 },
  footnote: { color: tokens.colorNeutralForeground3 },
});

type SkillView = 'findings' | 'content';

/** Findings and Skill content (files) for one skill. */
function SkillDetails({ entry }: { entry: SkillRiskEntry }) {
  const styles = useStyles();
  const id = useId();
  const [view, setView] = useState<SkillView>(entry.findings.length > 0 ? 'findings' : 'content');
  const findings = entry.findings;
  const fileCount = skillFiles(entry).length;

  return (
    <div className={styles.details}>
      <TabList
        className={styles.detailTabs}
        size="medium"
        appearance="subtle-circular"
        aria-label={`Review ${entry.skill.Name}`}
        selectedValue={view}
        onTabSelect={(_, data) => setView(data.value as SkillView)}
      >
        <Tab id={`${id}-findings`} aria-controls={`${id}-panel`} value="findings">Findings ({findings.length})</Tab>
        <Tab id={`${id}-content`} aria-controls={`${id}-panel`} value="content">Skill content ({fileCount} {fileCount === 1 ? 'file' : 'files'})</Tab>
      </TabList>
      <div className={styles.detailPanel} id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`}>
        {view === 'content' && <SkillFilesView entry={entry} />}
        {view === 'findings' && (findings.length > 0
          ? findings.map((finding) => <SkillFindingDetail key={finding.id} finding={finding} />)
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

function StatusBadge({ flagged }: { flagged: number }) {
  return flagged > 0
    ? <Badge appearance="tint" color="danger">{flagged} {flagged === 1 ? 'skill' : 'skills'} flagged</Badge>
    : <Badge appearance="tint" color="success">No risks found</Badge>;
}

interface AgentSkillRiskTabProps {
  summary: SkillSecuritySummary;
}

/**
 * Skill risk review tab. Shown whenever the agent has skills.
 * The full findings and highlighted skill files are available from each skill's review.
 */
export function AgentSkillRiskTab({ summary }: AgentSkillRiskTabProps) {
  const styles = useStyles();
  const { skills, riskySkills, skillsChecked } = summary;
  const all = riskySkills.flatMap((entry) => entry.findings);
  const highCount = all.filter((f) => f.severity === 'critical' || f.severity === 'high').length;
  const mediumCount = all.filter((f) => f.severity === 'medium').length;

  return (
    <div className={styles.root}>
      <Card className={styles.card} appearance="filled">
        <div className={styles.summaryHead}>
          <Subtitle2 as="h2" className={styles.summaryTitle}>Skill risk review</Subtitle2>
          <StatusBadge flagged={riskySkills.length} />
        </div>
        <Caption1>
          Each skill's instructions (SKILL.md) and its files are scanned for patterns that can expose data, leak
          credentials, override the agent's instructions, or take destructive actions without oversight.
        </Caption1>
        <div className={styles.stats}>
          <div className={styles.stat}>
            <span className={mergeClasses(styles.statValue, styles.brand)}>{skillsChecked}</span>
            <Caption1>Skills scanned</Caption1>
          </div>
          <div className={styles.stat}>
            <span className={mergeClasses(styles.statValue, styles.danger)}>{riskySkills.length}</span>
            <Caption1>Skills flagged</Caption1>
          </div>
          <div className={styles.stat}>
            <span className={mergeClasses(styles.statValue, styles.danger)}>{highCount}</span>
            <Caption1>High-risk findings</Caption1>
          </div>
          <div className={styles.stat}>
            <span className={mergeClasses(styles.statValue, styles.warning)}>{mediumCount}</span>
            <Caption1>Medium-risk findings</Caption1>
          </div>
        </div>
      </Card>

      {skills.map((entry) => {
        const risky = entry.findings.length > 0;
        return (
          <Card key={entry.skill.Name} className={styles.card} appearance="filled" aria-label={entry.skill.Name}>
            <div className={styles.skillHead}>
              <span className={mergeClasses(styles.skillIcon, risky ? styles.iconRisk : styles.iconClean)}>
                {risky ? <ShieldErrorRegular /> : <ShieldCheckmarkRegular />}
              </span>
              <span className={styles.skillText}>
                <Body1Strong>{entry.skill.Name}</Body1Strong>
                {entry.skill.Description && <Caption1 className={styles.muted}>{entry.skill.Description}</Caption1>}
              </span>
              <span className={styles.skillBadges}>
                {risky && entry.highest ? (
                  <SeverityBadge severity={entry.highest} risk />
                ) : (
                  <Badge appearance="outline" color="success" shape="rounded">No risks found</Badge>
                )}
              </span>
            </div>
            <details className={styles.disclosure}>
              <summary>Review findings and skill content</summary>
              <SkillDetails entry={entry} />
            </details>
          </Card>
        );
      })}

      <Caption1 className={styles.footnote}>
        Findings come from the Agent Review Tool's pattern scanner and should be confirmed by a reviewer.
      </Caption1>
    </div>
  );
}
