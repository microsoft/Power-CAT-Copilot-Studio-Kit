import { Caption1, Tooltip, makeStyles, tokens } from '@fluentui/react-components';
import { CheckmarkCircleRegular } from '@fluentui/react-icons';
import type { AgentInventoryRecord } from '../../contracts/types';
import { assessAgentSkillRisk } from '../agentSkillRisk';
import { skillSecurityGovernanceItem } from '../skillRiskLogic';
import type { SkillSecuritySummary } from '../skillRiskLogic';
import { SeverityBadge } from './SkillRiskParts';

const useStyles = makeStyles({
  cell: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, minWidth: 0, whiteSpace: 'nowrap' },
  muted: { color: tokens.colorNeutralForeground3 },
  clean: { color: tokens.colorPaletteGreenForeground1 },
});

/** Pass the inventory row, or a summary that was already computed. */
export type SkillRiskCellProps = { agent: AgentInventoryRecord; summary?: never } | { summary: SkillSecuritySummary; agent?: never };

/**
 * Compact skill risk value for a grid cell: "High · 3", "No risks", "No skills" or "—".
 * The tooltip says how many skills are flagged.
 */
export function SkillRiskCell(props: SkillRiskCellProps) {
  const styles = useStyles();
  const summary = props.summary ?? assessAgentSkillRisk(props.agent);
  const { description } = skillSecurityGovernanceItem(summary);

  let content;
  switch (summary.status) {
    case 'risk':
      content = (
        <>
          <SeverityBadge severity={summary.highest ?? 'low'} size="small" />
          <Caption1 className={styles.muted}>{summary.findingCount}</Caption1>
        </>
      );
      break;
    case 'clean':
      content = (
        <>
          <CheckmarkCircleRegular className={styles.clean} aria-hidden />
          <Caption1>No risks</Caption1>
        </>
      );
      break;
    case 'no-skills':
      content = <Caption1 className={styles.muted}>No skills</Caption1>;
      break;
    case 'unreadable':
      content = <Caption1 className={styles.muted}>Unknown</Caption1>;
      break;
    default:
      content = <Caption1 className={styles.muted} aria-label="Not applicable">—</Caption1>;
  }

  return (
    <Tooltip content={description} relationship="description">
      <span className={styles.cell} tabIndex={0}>{content}</span>
    </Tooltip>
  );
}
