/**
 * Turns Copilot Studio Kit test cases (cat_copilottest) into prompts. The Kit test run itself is never
 * started; only the test utterances are reused.
 *  - A single-message test (no parent, not multi-turn) is a prompt.
 *  - Multi-turn tests (cat_testtypecode 5) and their child tests (cat_parent) are skipped: Response Analyzer times
 *    single messages only.
 */
import type { CandidatePrompt } from "../models/types";
import { normalizePrompt } from "./promptList";

export interface KitTestRow {
  cat_copilottestid: string;
  cat_name?: string;
  cat_testutterance?: string | null;
  cat_order?: number | null;
  /** KIT_MULTI_TURN = multi-turn. */
  cat_testtypecode?: number | null;
  _cat_parent_value?: string | null;
}

/** cat_testtypecode of a multi-turn test. */
export const KIT_MULTI_TURN = 5;

const byOrder = (a: KitTestRow, b: KitTestRow) =>
  (a.cat_order ?? Number.MAX_SAFE_INTEGER) - (b.cat_order ?? Number.MAX_SAFE_INTEGER) || (a.cat_name ?? "").localeCompare(b.cat_name ?? "");

/** Unique prompts of a Kit test set (same text counted once), in test order; multi-turn tests are skipped. */
export function uniqueKitTestPrompts(rows: KitTestRow[]): CandidatePrompt[] {
  const seen = new Set<string>();
  const prompts: CandidatePrompt[] = [];
  for (const row of [...rows].sort(byOrder)) {
    if (row._cat_parent_value || row.cat_testtypecode === KIT_MULTI_TURN) continue;
    const text = (row.cat_testutterance ?? "").trim();
    const key = normalizePrompt(text);
    if (!text || seen.has(key)) continue;
    seen.add(key);
    prompts.push({ id: `kit-${prompts.length}`, text, source: "kitTestSet" });
  }
  return prompts;
}
