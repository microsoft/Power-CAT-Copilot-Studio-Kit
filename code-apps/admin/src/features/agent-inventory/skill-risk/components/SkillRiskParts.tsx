import {
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Link,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { DocumentRegular, DocumentSearchRegular, OpenRegular } from '@fluentui/react-icons';
import type { GroundedSkillFinding } from '../scanner/contracts/Findings';
import { REFERENCES, type ReferenceEntry } from '../scanner/contracts/references';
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
  flush: {
    borderRadius: 0,
    boxShadow: 'none',
    ':not(:last-child)': { borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}` },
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
  refs: {
    margin: 0,
    padding: 0,
    listStyle: 'none',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    overflow: 'hidden',
  },
  ref: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    ':not(:last-child)': { borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}` },
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
  },
  refIcon: { color: tokens.colorNeutralForeground3, fontSize: '16px' },
  refText: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  refUrl: { color: tokens.colorNeutralForeground3, whiteSpace: 'nowrap' },
  footer: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spacingHorizontalXS, marginTop: tokens.spacingVerticalXS },
  viewInFile: { marginLeft: 'auto' },
});

/** The finding's references resolved against the curated catalogue; unknown ids are dropped. */
function officialReferences(ids: readonly string[]): (ReferenceEntry & { id: string })[] {
  const catalogue = REFERENCES as Record<string, ReferenceEntry>;
  return [...new Set(ids)].filter((id) => id in catalogue).map((id) => ({ id, ...catalogue[id] }));
}

/** Where a finding is, in words: "run.py · Line 12", "Missing a.json · referenced in SKILL.md", or "SKILL.md · Whole file". */
function locationLabel(location?: SkillFindingLocation, withFile = true): string | undefined {
  if (!location) return undefined;
  const line = location.line !== undefined ? `line ${location.line}` : undefined;
  if (location.missingPath) {
    const where = [withFile ? `referenced in ${location.path}` : 'referenced', line].filter(Boolean).join(', ');
    return `Missing ${location.missingPath} · ${where}`;
  }
  const at = line ? `Line ${location.line}` : 'Whole file';
  return withFile ? `${location.path} · ${at}` : at;
}

interface SkillFindingDetailProps {
  finding: GroundedSkillFinding;
  location?: SkillFindingLocation;
  /** Opens the file in the skill content viewer at this finding. */
  onViewInFile?: () => void;
  /** Row sits in a group: no box of its own, divider between rows. */
  flush?: boolean;
  /** Hide what the enclosing group already says. */
  showSeverity?: boolean;
  showFile?: boolean;
  showRule?: boolean;
}

/**
 * One finding as a row that expands. The header has what an admin scans for (title, location, severity);
 * the panel has the evidence, why it matters and how to fix it. Place it inside an Accordion.
 */
export function SkillFindingDetail({ finding, location, onViewInFile, flush = false, showSeverity = true, showFile = true, showRule = true }: SkillFindingDetailProps) {
  const styles = useStyles();
  const severityClass = (styles as Record<string, string>)[finding.severity];
  const steps = [...(finding.fixSteps ?? [])].sort((a, b) => a.order - b.order);
  const where = locationLabel(location, showFile);
  const references = officialReferences(finding.referenceIds);
  return (
    <article className={mergeClasses(styles.row, flush && styles.flush, severityClass)} aria-label={`${finding.title}, ${finding.severity}`}>
      <AccordionItem value={finding.id}>
        <AccordionHeader expandIconPosition="end" button={{ className: styles.headerButton }}>
          <span className={styles.head}>
            <span className={styles.headText}>
              <Body1Strong>{finding.title}</Body1Strong>
              <span className={styles.meta}>
                {where && <Caption1>{where}</Caption1>}
                {showRule && <Caption1 className={styles.rule}>{finding.ruleId}</Caption1>}
              </span>
            </span>
            {showSeverity && <SeverityBadge severity={finding.severity} size="small" />}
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
          {references.length > 0 && (
            <>
              <Caption1 className={styles.label}>{references.length === 1 ? 'Official reference' : 'Official references'}</Caption1>
              <ul className={styles.refs}>
                {references.map((ref) => (
                  <li key={ref.id} className={styles.ref}>
                    <DocumentRegular className={styles.refIcon} aria-hidden="true" />
                    <span className={styles.refText}>
                      <Link href={ref.url} target="_blank" rel="noopener noreferrer" title={ref.url}>
                        {ref.title}
                        <OpenRegular aria-label=" (opens in a new tab)" style={{ marginLeft: tokens.spacingHorizontalXXS, verticalAlign: 'middle' }} />
                      </Link>
                    </span>
                    <Caption1 className={styles.refUrl}>{ref.source} · {new URL(ref.url).hostname.replace(/^www\./, '')}</Caption1>
                  </li>
                ))}
              </ul>
            </>
          )}
          {onViewInFile && location && (
            <div className={styles.footer}>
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
            </div>
          )}
        </AccordionPanel>
      </AccordionItem>
    </article>
  );
}
