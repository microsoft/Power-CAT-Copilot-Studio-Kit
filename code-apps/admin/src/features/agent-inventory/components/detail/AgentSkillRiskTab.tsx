import { useState } from 'react';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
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
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalL}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  summaryHead: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: tokens.spacingHorizontalM },
  stats: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    marginTop: tokens.spacingVerticalM,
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
  skillItem: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
    marginBottom: tokens.spacingVerticalM,
    overflow: 'hidden',
  },
  skillHead: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    width: '100%',
    paddingBlock: tokens.spacingVerticalXS,
    textAlign: 'left',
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
  skillText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  skillBadges: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, paddingRight: tokens.spacingHorizontalS },
  muted: { color: tokens.colorNeutralForeground3 },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: `0 ${tokens.spacingHorizontalL} ${tokens.spacingVerticalL}`,
  },
  clean: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, color: tokens.colorPaletteGreenForeground1 },
  footnote: { color: tokens.colorNeutralForeground3 },
});

type SkillView = 'findings' | 'content';

/** Findings and Skill content (files) for one skill. */
function SkillDetails({ entry }: { entry: SkillRiskEntry }) {
  const styles = useStyles();
  const [view, setView] = useState<SkillView>(entry.findings.length > 0 ? 'findings' : 'content');
  const findings = entry.findings;
  const fileCount = skillFiles(entry).length;

  return (
    <>
      <TabList size="small" selectedValue={view} onTabSelect={(_, data) => setView(data.value as SkillView)}>
        <Tab value="findings">Findings ({findings.length})</Tab>
        <Tab value="content">Skill content ({fileCount} {fileCount === 1 ? 'file' : 'files'})</Tab>
      </TabList>
      {view === 'content' && <SkillFilesView entry={entry} />}
      {view === 'findings' && (findings.length > 0
        ? findings.map((finding) => <SkillFindingDetail key={finding.id} finding={finding} />)
        : (
          <span className={styles.clean}>
            <CheckmarkCircleRegular />
            <Body1>No security risks found in this skill or its files.</Body1>
          </span>
        ))}
    </>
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
 * A summary card, then one card per skill (risky skills first). Expanding a skill shows its findings
 * (what was found, why it matters, how to fix it) and its content, with flagged lines highlighted.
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
          <Subtitle2 as="h2">Skill risk review</Subtitle2>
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

      <Accordion multiple collapsible defaultOpenItems={riskySkills.length === 1 ? [riskySkills[0].skill.Name] : []}>
        {skills.map((entry) => {
          const risky = entry.findings.length > 0;
          return (
            <AccordionItem key={entry.skill.Name} value={entry.skill.Name} className={styles.skillItem}>
              <AccordionHeader expandIconPosition="end" size="large">
                <span className={styles.skillHead}>
                  <span className={mergeClasses(styles.skillIcon, risky ? styles.iconRisk : styles.iconClean)}>
                    {risky ? <ShieldErrorRegular /> : <ShieldCheckmarkRegular />}
                  </span>
                  <span className={styles.skillText}>
                    <Body1Strong>{entry.skill.Name}</Body1Strong>
                    {entry.skill.Description && <Caption1 className={styles.muted}>{entry.skill.Description}</Caption1>}
                  </span>
                  <span className={styles.skillBadges}>
                    {risky && entry.highest ? (
                      <>
                        <SeverityBadge severity={entry.highest} size="small" />
                        <Badge appearance="tint" color="danger">
                          {entry.findings.length} {entry.findings.length === 1 ? 'finding' : 'findings'}
                        </Badge>
                      </>
                    ) : (
                      <Badge appearance="tint" color="success">No risks found</Badge>
                    )}
                  </span>
                </span>
              </AccordionHeader>
              <AccordionPanel className={styles.panel}>
                <SkillDetails entry={entry} />
              </AccordionPanel>
            </AccordionItem>
          );
        })}
      </Accordion>

      <Caption1 className={styles.footnote}>
        Findings come from the Agent Review Tool's pattern scanner and should be confirmed by a reviewer.
      </Caption1>
    </div>
  );
}
