/**
 * mockTranscriptMetrics - Local-only fallback used when Dataverse is not
 * reachable (e.g. running `npm run dev:vite` outside the Power Apps host).
 *
 * Generates a date range of plausible cat_transcriptmetrics rows so the
 * Conversation KPIs page is visually populated for design review.
 *
 * In production (auth + Dataverse available), the real query result wins
 * and this fallback is never used.
 */

import type { TranscriptMetrics } from "../contracts/types";

const SAMPLE_AGENTS = [
  { id: "00000000-0000-0000-0000-000000000001", name: "Contoso HR Bot" },
  { id: "00000000-0000-0000-0000-000000000002", name: "Field Service Agent" },
  { id: "00000000-0000-0000-0000-000000000003", name: "IT Help Desk" },
];

/** Deterministic pseudo-random so each render produces the same numbers. */
function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/** Build a list of plausible daily rows for the given range and config. */
export function buildMockTranscriptMetrics(
  startDate: Date,
  endDate: Date,
  selectedConfigId: string
): TranscriptMetrics[] {
  const rows: TranscriptMetrics[] = [];
  const day = 24 * 60 * 60 * 1000;
  const totalDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / day));
  const rand = rng(totalDays * 1000 + (selectedConfigId === "all" ? 7 : 11));

  const targetAgents =
    selectedConfigId === "all"
      ? SAMPLE_AGENTS
      : SAMPLE_AGENTS.filter((a) => a.id === selectedConfigId).length > 0
        ? SAMPLE_AGENTS.filter((a) => a.id === selectedConfigId)
        : [SAMPLE_AGENTS[0]];

  for (let i = 0; i < totalDays; i++) {
    const date = new Date(startDate.getTime() + i * day);
    const iso = date.toISOString().slice(0, 10);

    for (const agent of targetAgents) {
      // Plausible base + small daily variance
      const conversations = Math.round(280 + rand() * 220);
      const sessions = Math.round(conversations * (2.0 + rand() * 0.6));
      const turns = Math.round(sessions * (2.8 + rand() * 0.8));
      const engaged = Math.round(sessions * (0.55 + rand() * 0.15));
      const unengaged = sessions - engaged;
      const resolved = Math.round(engaged * (0.65 + rand() * 0.15));
      const escalated = Math.round(engaged * (0.12 + rand() * 0.08));
      const abandoned = Math.max(0, engaged - resolved - escalated);
      const csatCount = Math.round(conversations * (0.20 + rand() * 0.10));
      const csatScore = csatCount * (3.9 + rand() * 0.8);
      const likes = Math.round(csatCount * (0.55 + rand() * 0.15));
      const dislikes = Math.round(csatCount * (0.12 + rand() * 0.10));

      rows.push({
        cat_transcriptmetricsid: `mock-${iso}-${agent.id}`,
        cat_agentid: agent.id,
        cat_agentname: agent.name,
        cat_conversationdate: iso,
        cat_datasourcecode: 1,
        cat_totalconversations: conversations,
        cat_sessioncount: sessions,
        cat_engagedcount: engaged,
        cat_unengagedcount: unengaged,
        cat_resolvedcount: resolved,
        cat_escalatedcount: escalated,
        cat_abandonedcount: abandoned,
        cat_totalturns: turns,
        cat_csatcount: csatCount,
        cat_csatscore: csatScore,
        cat_feedbacklikecount: likes,
        cat_feedbackdislikecount: dislikes,
        _cat_agentconfiguration_value: agent.id,
      });
    }
  }

  return rows;
}

/** Sample AgentConfiguration list for the slicer when Dataverse is unreachable. */
export const MOCK_AGENT_CONFIGURATIONS = SAMPLE_AGENTS.map((a) => ({
  cat_copilotconfigurationid: a.id,
  cat_name: a.name,
  cat_agentname: a.name,
  cat_copilotid: a.id,
  cat_configurationtypescodes: "2",
  statecode: 0,
}));
