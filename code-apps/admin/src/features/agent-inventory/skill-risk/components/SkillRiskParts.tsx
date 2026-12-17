import {
  Badge,
  Body1,
  Body1Strong,
  Caption1,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import type { GroundedSkillFinding } from '../art/contracts';
import { SEVERITY_LABEL } from '../skillRiskLogic';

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
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM}`,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderLeftWidth: '4px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  critical: { borderLeftColor: tokens.colorPaletteRedBorderActive },
  high: { borderLeftColor: tokens.colorPaletteDarkOrangeBorderActive },
  medium: { borderLeftColor: tokens.colorPaletteMarigoldBorderActive },
  low: { borderLeftColor: tokens.colorPaletteYellowBorderActive },
  head: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  title: { flexGrow: 1, minWidth: '160px' },
  muted: { color: tokens.colorNeutralForeground3 },
  rule: { fontFamily: tokens.fontFamilyMonospace, color: tokens.colorNeutralForeground3, whiteSpace: 'nowrap' },
  metadata: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spacingHorizontalM },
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
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusSmall,
  },
  steps: { margin: 0, paddingInlineStart: tokens.spacingHorizontalXL },
  refs: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalXS, marginTop: tokens.spacingVerticalXS },
});

/** One finding with what was found, why it matters and how to fix it. */
export function SkillFindingDetail({ finding }: { finding: GroundedSkillFinding }) {
  const styles = useStyles();
  const severityClass = (styles as Record<string, string>)[finding.severity];
  const steps = [...(finding.fixSteps ?? [])].sort((a, b) => a.order - b.order);
  return (
    <article className={mergeClasses(styles.card, severityClass)} aria-label={`${finding.title}, ${finding.severity}`}>
      <div className={styles.head}>
        <Body1Strong className={styles.title}>{finding.title}</Body1Strong>
        <SeverityBadge severity={finding.severity} size="small" />
      </div>
      <div className={styles.metadata}>
        {finding.resourcePath && <Caption1 className={styles.muted}>File: {finding.resourcePath}</Caption1>}
        <Caption1 className={styles.rule}>{finding.ruleId}</Caption1>
      </div>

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
      {finding.referenceIds.length > 0 && (
        <div className={styles.refs}>
          {finding.referenceIds.map((ref) => (
            <Badge key={ref} appearance="tint" color="brand" size="small">{ref}</Badge>
          ))}
        </div>
      )}
    </article>
  );
}
