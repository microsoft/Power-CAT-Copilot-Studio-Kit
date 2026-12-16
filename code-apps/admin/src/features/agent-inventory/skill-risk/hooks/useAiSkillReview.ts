import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import type { GroundedSkillFinding } from '../art/contracts';
import type { AiReviewResult } from '../aiReview';
import { runAiSkillReview } from '../services/aiSkillReviewService';
import type { SkillRiskEntry } from '../skillRiskLogic';
import type { Skill } from '../types';

/**
 * Small stable hash of everything the prompt receives (name, description, content and every package
 * file's name, encoding, content and omitted flag), so any change gets a new review and an unchanged
 * skill reuses the cached one.
 */
function contentKey(skill: Skill): string {
  const text = JSON.stringify(skill);
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0;
  return `${text.length}:${hash}`;
}

/** Query key of one skill's AI review; shared by the button and by the page-level summary. */
export function aiReviewQueryKey(agentId: string, skill: Skill) {
  return ['agent-inventory', 'skill-ai-review', agentId, skill.Name, contentKey(skill)] as const;
}

const reviewOptions = {
  enabled: false,
  staleTime: Infinity,
  gcTime: 60 * 60 * 1000,
  retry: false,
} as const;

/**
 * AI review of one skill, run only when the admin clicks "Run AI review" (refetch).
 * The result is kept for the session, so collapsing the skill or switching tabs does not call the AI again.
 */
export function useAiSkillReview(agentId: string, skill: Skill, scannerFindings: GroundedSkillFinding[]) {
  return useQuery({
    queryKey: aiReviewQueryKey(agentId, skill),
    queryFn: () => runAiSkillReview(skill, scannerFindings),
    ...reviewOptions,
  });
}

/**
 * The AI reviews already run this session for the agent's skills, by skill name. Never starts a review:
 * it only reads the shared cache, and updates when a review finishes.
 */
export function useAiReviewResults(agentId: string, entries: SkillRiskEntry[]): ReadonlyMap<string, AiReviewResult | undefined> {
  const results = useQueries({
    queries: entries.map((entry) => ({
      queryKey: aiReviewQueryKey(agentId, entry.skill),
      queryFn: () => runAiSkillReview(entry.skill, entry.findings.filter((f) => !f.ai)),
      ...reviewOptions,
    })),
  });
  const stamp = results.map((result) => result.dataUpdatedAt).join('|');
  return useMemo(
    () => new Map(entries.map((entry, i) => [entry.skill.Name, results[i]?.data])),
    // results is a new array every render; `stamp` changes only when a review result changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, stamp],
  );
}
