/**
 * Skill risk for one Agent Inventory record, for anywhere a row is at hand: the inventory grid,
 * the detail page or an export. Pure functions: no React and no Dataverse.
 */
import type { AgentInventoryRecord } from '../contracts/types';
import { agentCapabilityNames } from '../utils/agentComponents';
import { SEVERITY_LABEL, SEVERITY_ORDER, analyzeSkillSecurity, isSkillCheckedAgent } from './skillRiskLogic';
import type { SkillSecuritySummary } from './skillRiskLogic';

const cache = new WeakMap<AgentInventoryRecord, SkillSecuritySummary>();

/**
 * Runs the skill checks for an agent. The result is cached per record object, so a grid can call this
 * from a cell renderer, a sort comparer and a filter without scanning the skills more than once.
 */
export function assessAgentSkillRisk(agent: AgentInventoryRecord): SkillSecuritySummary {
  const cached = cache.get(agent);
  if (cached) return cached;
  const hasSkills = isSkillCheckedAgent(agent.poweredBy) && Boolean(agent.components.skills?.trim());
  const summary = analyzeSkillSecurity({
    poweredBy: agent.poweredBy,
    skillsPayload: agent.components.skills,
    // Only parse the other component columns when there are skills to check them against.
    capabilityNames: hasSkills ? agentCapabilityNames(agent) : undefined,
  });
  cache.set(agent, summary);
  return summary;
}

const STATUS_RANK: Record<SkillSecuritySummary['status'], number> = {
  'not-applicable': 0,
  'no-skills': 1,
  clean: 2,
  unreadable: 3,
  risk: 10,
};

/** Higher means riskier: critical > high > medium > low > unreadable > clean > no skills > not applicable. */
export function skillRiskRank(summary: SkillSecuritySummary): number {
  if (summary.status !== 'risk') return STATUS_RANK[summary.status];
  return STATUS_RANK.risk + (SEVERITY_ORDER.info - (SEVERITY_ORDER[summary.highest ?? ''] ?? SEVERITY_ORDER.info));
}

/** Sort comparer, riskiest first; more findings first within the same severity. */
export function compareSkillRisk(a: SkillSecuritySummary, b: SkillSecuritySummary): number {
  return skillRiskRank(b) - skillRiskRank(a) || b.findingCount - a.findingCount;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Short plain-text value for a grid cell, a filter or an export, such as "High · 3 findings". */
export function skillRiskText(summary: SkillSecuritySummary): string {
  switch (summary.status) {
    case 'risk':
      return `${SEVERITY_LABEL[summary.highest ?? ''] ?? summary.highest} · ${plural(summary.findingCount, 'finding')}`;
    case 'clean':
      return 'No risks';
    case 'no-skills':
      return 'No skills';
    case 'unreadable':
      return 'Unknown';
    default:
      return 'Not applicable';
  }
}
