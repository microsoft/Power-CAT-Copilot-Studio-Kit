/**
 * Skill risk review for Agent Inventory.
 *
 * Inventory grid:
 *   column cell      <SkillRiskCell agent={row} />
 *   sort             (a, b) => compareSkillRisk(assessAgentSkillRisk(a), assessAgentSkillRisk(b))
 *   filter / export  skillRiskText(assessAgentSkillRisk(row)) or assessAgentSkillRisk(row).status
 *   full review      <SkillRiskReview summary={assessAgentSkillRisk(row)} /> (in a drawer or dialog)
 *
 * assessAgentSkillRisk caches per record, so calling it from each of these does not rescan.
 * Pure logic modules (utils, contracts) should import ./agentSkillRisk or ./skillRiskLogic directly
 * rather than this barrel, which also loads the React components.
 */
export { assessAgentSkillRisk, compareSkillRisk, skillRiskRank, skillRiskText } from './agentSkillRisk';
export {
  SEVERITY_LABEL,
  analyzeSkillSecurity,
  findingLocations,
  hasCheckedSkills,
  isSkillCheckedAgent,
  skillFiles,
  skillSecurityGovernanceItem,
} from './skillRiskLogic';
export type {
  SkillFileView,
  SkillFindingLocation,
  SkillRiskEntry,
  SkillSecurityInput,
  SkillSecurityStatus,
  SkillSecuritySummary,
  SkillSeverity,
} from './skillRiskLogic';
export type { GroundedSkillFinding as SkillFinding } from './scanner/contracts/Findings';
export type { Skill } from './types';
export { scanSkill } from './scanner/scanSkill';
export { SkillRiskCell } from './components/SkillRiskCell';
export type { SkillRiskCellProps } from './components/SkillRiskCell';
export { SkillRiskReview } from './components/SkillRiskReview';
export type { SkillRiskReviewProps } from './components/SkillRiskReview';
export { SeverityBadge, SkillFindingDetail } from './components/SkillRiskParts';
export { SkillFilesView } from './components/SkillFilesView';
