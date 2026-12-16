import { useQuery } from '@tanstack/react-query';
import type { GroundedSkillFinding } from '../art/contracts';
import { runAiSkillReview } from '../services/aiSkillReviewService';
import type { Skill } from '../types';

/** Small stable hash so a changed skill gets a new review, and an unchanged one reuses the cached result. */
function contentKey(skill: Skill): string {
  const text = skill.content + (skill.package ?? []).map((f) => `${f.name}:${f.content ?? ''}`).join('|');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0;
  return `${text.length}:${hash}`;
}

/**
 * AI review of one skill, run only when the admin clicks "Run AI review" (refetch).
 * The result is kept for the session, so collapsing the skill or switching tabs does not call the AI again.
 */
export function useAiSkillReview(agentId: string, skill: Skill, scannerFindings: GroundedSkillFinding[]) {
  return useQuery({
    queryKey: ['agent-inventory', 'skill-ai-review', agentId, skill.Name, contentKey(skill)],
    queryFn: () => runAiSkillReview(skill, scannerFindings),
    enabled: false,
    staleTime: Infinity,
    gcTime: 60 * 60 * 1000,
    retry: false,
  });
}
