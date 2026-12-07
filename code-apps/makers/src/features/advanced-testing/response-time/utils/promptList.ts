import type { CandidatePrompt, PromptSource } from "../models/types";
import { DEFAULT_MAX_PROMPTS } from "../models/types";

/** Matches the prompt text column written by the Run Prompts flow (cat_prompttext, 4000). */
export const MAX_PROMPT_LENGTH = 4000;

/** Normalises a prompt for duplicate detection: trim, lowercase, collapse whitespace. */
export function normalizePrompt(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Splits pasted text into prompts: one per line (Excel copies rows as lines;
 * tab-separated cells use the first cell), trimmed, empty lines dropped.
 */
export function parsePastedPrompts(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split("\t")[0].trim())
    .filter((line) => line.length > 0);
}

let counter = 0;
function newId(): string {
  counter += 1;
  return `p-${Date.now().toString(36)}-${counter}`;
}

/**
 * Adds prompts to a list, skipping duplicates of existing prompts and of each other.
 * Returns the merged list and how many lines were skipped as duplicates.
 */
export function addPrompts(
  existing: CandidatePrompt[],
  texts: string[],
  source: PromptSource,
): { prompts: CandidatePrompt[]; duplicates: number } {
  const seen = new Set(existing.map((p) => normalizePrompt(p.text)));
  const added: CandidatePrompt[] = [];
  let duplicates = 0;
  for (const text of texts) {
    const key = normalizePrompt(text);
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    added.push({ id: newId(), text: text.trim(), source });
  }
  return { prompts: [...existing, ...added], duplicates };
}

/** Pre-selects the first `limit` prompts (the "Prompts per test" setting) of evaluation and recent-activity sources. */
export function preselect(prompts: CandidatePrompt[], limit = DEFAULT_MAX_PROMPTS): Set<string> {
  return new Set(prompts.slice(0, limit).map((p) => p.id));
}
