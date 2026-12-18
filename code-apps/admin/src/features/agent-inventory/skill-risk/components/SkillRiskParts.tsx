import {
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { DocumentSearchRegular } from '@fluentui/react-icons';
import type { GroundedSkillFinding } from '../scanner/contracts/Findings';
import { SEVERITY_LABEL } from '../skillRiskLogic';
import type { SkillFindingLocation } from '../skillRiskLogic';

type BadgeColor = 'danger' | 'severe' | 'warning' | 'important' | 'informative' | 'subtle';

const SEVERITY_COLOR: Record<string, BadgeColor> = {
  critical: 'danger',
  high: 'danger',
  medium: 'warning',
  low: 'important',
  info: 'informative',
};

export function SeverityBadge({ severity, size = 'medium', risk = false }: { severity: string; size?: 'small' | 'medium' | 'large'; risk?: boolean }) {
  return (
    <Badge appearance="outline" color={SEVERITY_COLOR[severity] ?? 'subtle'} size={size} shape="rounded">
      {SEVERITY_LABEL[severity] ?? severity}{risk ? ' risk' : ''}
    </Badge>
  );
}

const useStyles = makeStyles({
  row: {
    minWidth: 0,
    borderLeft: `3px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: `inset 0 0 0 ${tokens.strokeWidthThin} ${tokens.colorNeutralStroke3}`,
    overflowWrap: 'anywhere',
  },
  critical: { borderLeftColor: tokens.colorPaletteRedBorderActive },
  high: { borderLeftColor: tokens.colorPaletteDarkOrangeBorderActive },
  medium: { borderLeftColor: tokens.colorPaletteMarigoldBorderActive },
  low: { borderLeftColor: tokens.colorPaletteYellowBorderActive },
  headerButton: {
    height: 'auto',
    minHeight: '52px',
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    textAlign: 'left',
  },
  head: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    width: '100%',
  },
  headText: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0 },
  meta: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: tokens.spacingHorizontalM, color: tokens.colorNeutralForeground3 },
  rule: { fontFamily: tokens.fontFamilyMonospace },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalM,
  },
  label: {
    color: tokens.colorNeutralForeground3,
    fontWeight: tokens.fontWeightSemibold,
    marginTop: tokens.spacingVerticalXS,
  },
  evidence: {
    margin: 0,
    padding: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    backgroundColor: tokens.colorNeutralBackground2,
    borderRadius: tokens.borderRadiusMedium,
  },
  steps: { margin: 0, paddingInlineStart: tokens.spacingHorizontalXL },
  footer: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spacingHorizontalXS, marginTop: tokens.spacingVerticalXS },
  viewInFile: { marginLeft: 'auto' },
});

/** Where a finding is, in words: "run.py · Line 12", "Missing a.json · referenced in SKILL.md", or "SKILL.md · Whole file". */
function locationLabel(location?: SkillFindingLocation): string | undefined {
  if (!location) return undefined;
  const line = location.line !== undefined ? `, line ${location.line}` : '';
  if (location.missingPath) return `Missing ${location.missingPath} · referenced in ${location.path}${line}`;
  return `${location.path} · ${location.line !== undefined ? `Line ${location.line}` : 'Whole file'}`;
}

interface SkillFindingDetailProps {
  finding: GroundedSkillFinding;
  location?: SkillFindingLocation;
  /** Opens the file in the skill content viewer at this finding. */
  onViewInFile?: () => void;
}

/**
 * One finding as a row that expands. The header has what an admin scans for (title, location, severity);
 * the panel has the evidence, why it matters and how to fix it. Place it inside an Accordion.
 */
export function SkillFindingDetail({ finding, location, onViewInFile }: SkillFindingDetailProps) {
  const styles = useStyles();
  const severityClass = (styles as Record<string, string>)[finding.severity];
  const steps = [...(finding.fixSteps ?? [])].sort((a, b) => a.order - b.order);
  const where = locationLabel(location);
  return (
    <article className={mergeClasses(styles.row, severityClass)} aria-label={`${finding.title}, ${finding.severity}`}>
      <AccordionItem value={finding.id}>
        <AccordionHeader expandIconPosition="end" button={{ className: styles.headerButton }}>
          <span className={styles.head}>
            <span className={styles.headText}>
              <Body1Strong>{finding.title}</Body1Strong>
              <span className={styles.meta}>
                {where && <Caption1>{where}</Caption1>}
                <Caption1 className={styles.rule}>{finding.ruleId}</Caption1>
              </span>
            </span>
            <SeverityBadge severity={finding.severity} size="small" />
          </span>
        </AccordionHeader>
        <AccordionPanel className={styles.panel}>
          {finding.evidence && (
            <>
              <Caption1 className={styles.label}>Matched evidence</Caption1>
              <pre className={styles.evidence}>{finding.evidence}</pre>
            </>
          )}
          {finding.why && (
            <>
              <Caption1 className={styles.label}>Why it matters</Caption1>
              <Body1>{finding.why}</Body1>
            </>
          )}
          {(steps.length > 0 || finding.fix) && (
            <>
              <Caption1 className={styles.label}>How to fix</Caption1>
              {steps.length > 0 ? (
                <ol className={styles.steps}>
                  {steps.map((step) => <li key={step.order}><Body1>{step.action}</Body1></li>)}
                </ol>
              ) : (
                <Body1>{finding.fix}</Body1>
              )}
            </>
          )}
          <div className={styles.footer}>
            {finding.referenceIds.map((ref) => (
              <Badge key={ref} appearance="tint" color="brand" size="small">{ref}</Badge>
            ))}
            {onViewInFile && location && (
              <Button
                className={styles.viewInFile}
                appearance="subtle"
                size="small"
                icon={<DocumentSearchRegular />}
                onClick={onViewInFile}
                aria-label={`View in file: ${location.path}${location.line !== undefined ? `, line ${location.line}` : ''}`}
              >
                View in file
              </Button>
            )}
          </div>
        </AccordionPanel>
      </AccordionItem>
    </article>
  );
}
