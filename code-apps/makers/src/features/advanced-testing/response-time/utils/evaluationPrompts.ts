/**
 * Parses Copilot Studio evaluation test cases (botcomponent componenttype 19, YAML `data`)
 * into prompts. The evaluation itself is never run; only its user questions are reused.
 *  - EvaluationData: each row's `input` is a single-message prompt.
 *  - MultiTurnEvaluationCase: skipped. Response Analyzer times single messages only.
 */
import { load as yamlLoad } from "js-yaml";
import type { CandidatePrompt } from "../models/types";
import { normalizePrompt } from "./promptList";

export interface EvaluationPrompt {
  text: string;
}

interface CaseDocument {
  kind?: string;
  rows?: { input?: unknown }[];
}

/** Multi-turn evaluation cases aren't used: Response Analyzer times single messages only. */
export const isMultiTurnCase = (yaml: string | null | undefined) => /^\s*kind:\s*MultiTurnEvaluationCase\b/m.test(yaml ?? "");

function firstText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map((v) => (typeof v === "string" ? v : "")).join(" ").trim();
  return "";
}

/** Prompts from one test case's YAML; unknown kinds or invalid YAML yield none. */
export function parseEvaluationCase(yaml: string | null | undefined): EvaluationPrompt[] {
  if (!yaml) return [];
  let doc: CaseDocument;
  try {
    doc = (yamlLoad(yaml) ?? {}) as CaseDocument;
  } catch {
    return [];
  }
  if (doc.kind === "MultiTurnEvaluationCase") return [];
  return (doc.rows ?? []).map((r) => firstText(r.input)).filter(Boolean).map((text) => ({ text }));
}

/** Unique prompts across a test set's cases (same text counted once), in case order. */
export function uniqueEvaluationPrompts(caseYamls: (string | null | undefined)[]): CandidatePrompt[] {
  const seen = new Set<string>();
  const prompts: CandidatePrompt[] = [];
  for (const yaml of caseYamls) {
    for (const p of parseEvaluationCase(yaml)) {
      const key = normalizePrompt(p.text);
      if (seen.has(key)) continue;
      seen.add(key);
      prompts.push({ id: `eval-${prompts.length}`, text: p.text, source: "evaluation" });
    }
  }
  return prompts;
}
