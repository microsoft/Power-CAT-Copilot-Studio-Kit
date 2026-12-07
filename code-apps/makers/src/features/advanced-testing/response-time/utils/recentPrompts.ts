/**
 * Extracts user questions from conversation sources and ranks them for the "Conversation transcripts" prompt input.
 * Response Analyzer times single messages only, so a conversation contributes its first user message: the only one
 * that doesn't depend on earlier messages (a follow-up sent on its own would get a different answer).
 */
import type { CandidatePrompt } from "../models/types";
import { DEFAULT_MAX_PROMPTS } from "../models/types";
import { normalizePrompt } from "./promptList";

interface TranscriptActivity {
  type?: string;
  text?: string;
  from?: { role?: number | string };
}

/** User message texts, in order, from a conversationtranscript `content` JSON (Bot Framework activities). */
export function extractUserTurns(content: string | null | undefined): string[] {
  if (!content) return [];
  let activities: TranscriptActivity[];
  try {
    activities = (JSON.parse(content) as { activities?: TranscriptActivity[] }).activities ?? [];
  } catch {
    return [];
  }
  return activities
    .filter((a) => a.type === "message" && (a.from?.role === 1 || a.from?.role === "user"))
    .map((a) => (a.text ?? "").trim())
    .filter((t) => t.length > 0);
}

/**
 * Ranks the conversations' first user messages by how many conversations started with them.
 * @param conversations user turns per conversation, in order
 * @param limit maximum candidates returned (the "Prompts per test" setting; default 15)
 */
export function rankRecentPrompts(conversations: string[][], limit = DEFAULT_MAX_PROMPTS): CandidatePrompt[] {
  const stats = new Map<string, { text: string; conversations: number; firstSeen: number }>();
  conversations.forEach((turns, conversationIndex) => {
    const text = turns.find((t) => normalizePrompt(t));
    if (!text) return;
    const key = normalizePrompt(text);
    const entry = stats.get(key);
    if (entry) entry.conversations += 1;
    else stats.set(key, { text: text.trim(), conversations: 1, firstSeen: conversationIndex });
  });
  return [...stats.values()]
    .sort((a, b) => b.conversations - a.conversations || a.firstSeen - b.firstSeen)
    .slice(0, limit)
    .map((s, i) => ({ id: `recent-${i}`, text: s.text, source: "recent", seenCount: s.conversations }));
}
