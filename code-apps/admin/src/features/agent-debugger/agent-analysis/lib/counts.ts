import type { ConversationDigest } from "../models/AgentAnalysis";
import { MIN_TURNS, toolStats, turnsOf } from "./analysis";
import { buildReview } from "./review";

/** What the agents grid shows for an analysis: conversations with a failure, and problems to fix. */
export interface GridCounts {
  /** Conversations where a tool, step or the agent failed. */
  failed: number;
  /** Problems the Issues tab lists (every lens, ratings people liked left out); null when no conversation was long enough to count. */
  issues: number | null;
}

/**
 * The grid's counts for an analysis, worked out the same way whoever opens it and whatever they have switched on:
 * production conversations of MIN_TURNS turns or more, with greeting-only ones left out of the problems. With no
 * such conversation there's nothing to count: failed is 0 and issues null, and the grid says "Analyzed".
 */
export function gridCounts(conversations: ConversationDigest[]): GridCounts {
  const counted = conversations.filter((c) => turnsOf(c) >= MIN_TURNS && !c.design);
  if (!counted.length) return { failed: 0, issues: null };
  const withMessage = counted.filter((c) => c.userMsgs > 0);
  const review = buildReview(counted, withMessage, toolStats(withMessage));
  const issues = (["errors", "latency", "knowledge", "feedback"] as const)
    .reduce((n, lens) => n + review.lenses[lens].filter((x) => x.tone !== "success").length, 0);
  return { failed: counted.filter((c) => c.toolFailure).length, issues };
}
