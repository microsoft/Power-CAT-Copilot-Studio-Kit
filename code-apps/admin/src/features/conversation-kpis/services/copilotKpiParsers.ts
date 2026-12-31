/**
 * copilotKpiParsers - Lenient JSON parsers for the ntext columns on
 * `cat_copilotkpi`. The exact JSON shape produced by the ConversationKpi
 * plugin can vary slightly between solution versions, so each parser:
 *
 *   1. Accepts `null` / `undefined` / empty string → returns `[]`.
 *   2. Tries `JSON.parse`. If the value is already an object/array it is
 *      passed through.
 *   3. Normalizes top-level shapes: single object → `[object]`,
 *      `{ items: [...] }` / `{ value: [...] }` → the inner array.
 *   4. Maps each item through a tolerant mapper that checks several common
 *      casings / field names (PascalCase, camelCase, all-lower) before
 *      defaulting to a safe value.
 *
 * Each parser returns a typed row array suitable for the Conversation KPIs
 * detail tabs.
 */

import { IS_DEV_BUILD, devWarn } from "../utils/devLog";
import type {
  ConversationRow,
  IntentCandidateRow,
  TraversedComponentRow,
  UnrecognizedUtteranceRow,
  GenerativeAnswerRow,
  FeedbackRow,
  UserPromptRow,
  KnowledgeSourceRow,
  TrackedVariableRow,
  ToolExecutionRow,
  GlobalOutcome,
  FeedbackReaction,
} from "../contracts/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type AnyRecord = Record<string, unknown>;

function safeJsonParse(raw: unknown): unknown {
  if (raw == null) return null;
  if (typeof raw !== "string") return raw;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function toArray(parsed: unknown): AnyRecord[] {
  if (parsed == null) return [];
  if (Array.isArray(parsed)) return parsed.filter(isObject) as AnyRecord[];
  if (isObject(parsed)) {
    // Common envelope shapes: { items: [...] } / { value: [...] } / { rows: [...] }
    for (const key of ["items", "value", "rows", "data", "results"]) {
      const inner = (parsed as AnyRecord)[key];
      if (Array.isArray(inner)) return inner.filter(isObject) as AnyRecord[];
    }
    // Otherwise treat the object itself as a single row.
    return [parsed as AnyRecord];
  }
  return [];
}

function isObject(v: unknown): v is AnyRecord {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/**
 * Returns the first defined value among the given keys.
 *
 * Matching is intentionally lenient: both the row's keys and the candidate
 * keys are normalized to lowercase ASCII alphanumerics before comparison.
 * This lets a single candidate `"knowledgeSourceName"` match any of these
 * real-world JSON shapes emitted by the Conversation KPI plugin / PBI model:
 *
 *   - `"knowledgeSourceName"` (camelCase)
 *   - `"KnowledgeSourceName"` (PascalCase)
 *   - `"knowledge_source_name"` (snake_case)
 *   - `"Knowledge Source Name"` (PBI display name with spaces)
 *   - `"Knowledge-Source-Name"` (kebab-case)
 *
 * Hot path: this is called several times per item × thousands of items per
 * row × up to 1000 rows. We aggressively memoize:
 *   - `normalizeKey()` caches each distinct input string → its normalized form
 *     (~20 distinct field names ever appear, so 99.99% cache hits).
 *   - `getNormalizedRow()` caches the per-row normalized lookup map via a
 *     `WeakMap` keyed by row identity, so repeated field checks against the
 *     same JSON item reuse one map build.
 */
const _normalizeKeyCache = new Map<string, string>();
function normalizeKey(s: string): string {
  let v = _normalizeKeyCache.get(s);
  if (v === undefined) {
    v = s.toLowerCase().replace(/[^a-z0-9]+/g, "");
    _normalizeKeyCache.set(s, v);
  }
  return v;
}

const _rowNormalizedCache = new WeakMap<AnyRecord, Record<string, unknown>>();
function getNormalizedRow(row: AnyRecord): Record<string, unknown> {
  let norm = _rowNormalizedCache.get(row);
  if (norm === undefined) {
    norm = {};
    for (const k of Object.keys(row)) norm[normalizeKey(k)] = row[k];
    _rowNormalizedCache.set(row, norm);
  }
  return norm;
}

function pickField(row: AnyRecord, ...keys: string[]): unknown {
  const norm = getNormalizedRow(row);
  for (const k of keys) {
    const v = norm[normalizeKey(k)];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

function asString(v: unknown, fallback = ""): string {
  if (v == null) return fallback;
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return fallback;
}

/**
 * Matches a canonical UUID — `8-4-4-4-12` hex with hyphens, anywhere
 * inside the candidate string. Used by `parseTraversedComponents` to
 * discard explicit-name fields that are actually componentIds in
 * disguise (a runtime bug we have observed) so we fall through to the
 * component-name lookup instead of rendering a GUID in the UI.
 */
const UUID_LIKE_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Bot Framework / Adaptive-card message extractor.
 *
 * The Conversation KPI plugin emits `userMessage` / `agentMessage` /
 * `agentResponse` as either:
 *   - a plain string (already rendered text), or
 *   - a JSON-serialized Bot Framework attachments array, e.g.
 *     `[{"contentType":"application/vnd.microsoft.card.adaptive",
 *        "content":{"type":"AdaptiveCard","body":[{"type":"TextBlock","text":"..."}]}}]`
 *
 * PBI renders the human-readable text only; the code app was previously
 * showing the raw JSON because we never unwrapped the attachment.
 *
 * Strategy:
 *   1. If the value is a string that doesn't look like JSON, return it.
 *   2. Otherwise parse it and walk attachments → `content.body[]` → any
 *      string under common keys (`text`, `content`, `value`).
 *   3. Recurse into nested `body` / `items` / `columns` arrays (adaptive
 *      cards can nest TextBlocks inside Container / ColumnSet).
 *   4. Join collected lines with newlines. Fall back to the original
 *      string if nothing was extracted (so we never lose data).
 */
function extractMessageText(raw: unknown): string {
  if (raw == null) return "";
  if (typeof raw === "number" || typeof raw === "boolean") return String(raw);
  if (typeof raw !== "string") {
    // Object/array passed through directly (e.g. ntext already deserialized
    // by the data source layer). Run the same walker on it.
    const out: string[] = [];
    walkForText(raw, out);
    return out.join("\n").trim();
  }
  const trimmed = raw.trim();
  if (!trimmed) return "";
  // Cheap heuristic: only attempt JSON parse if it looks structured.
  if (trimmed[0] !== "[" && trimmed[0] !== "{") return raw;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const out: string[] = [];
    walkForText(parsed, out);
    const joined = out.join("\n").trim();
    return joined || raw;
  } catch {
    return raw;
  }
}

function walkForText(node: unknown, out: string[]): void {
  if (node == null) return;
  if (typeof node === "string") {
    const s = node.trim();
    if (s) out.push(s);
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) walkForText(child, out);
    return;
  }
  if (typeof node !== "object") return;
  const obj = node as AnyRecord;
  // Bot Framework attachment wrapper: { contentType, content }
  if (typeof obj.contentType === "string" && obj.content !== undefined) {
    walkForText(obj.content, out);
    return;
  }
  // Adaptive-card TextBlock / RichTextBlock / TextRun / FactSet etc.
  const type = typeof obj.type === "string" ? obj.type : "";
  if (type === "TextBlock" || type === "TextRun") {
    if (typeof obj.text === "string") out.push(obj.text);
    return;
  }
  if (type === "RichTextBlock" && Array.isArray(obj.inlines)) {
    for (const inline of obj.inlines) {
      if (typeof inline === "string") out.push(inline);
      else walkForText(inline, out);
    }
    return;
  }
  if (type === "FactSet" && Array.isArray(obj.facts)) {
    for (const fact of obj.facts) {
      if (isObject(fact)) {
        const t = asString(fact.title);
        const v = asString(fact.value);
        if (t || v) out.push(`${t}${t && v ? ": " : ""}${v}`);
      }
    }
    return;
  }
  // Hero/Receipt/etc. card content: title / subtitle / text / body
  for (const key of ["title", "subtitle", "text"]) {
    const v = obj[key];
    if (typeof v === "string" && v.trim()) out.push(v);
  }
  // Recurse into container-style children.
  for (const key of ["body", "items", "columns", "actions", "attachments"]) {
    const v = obj[key];
    if (Array.isArray(v)) walkForText(v, out);
  }
}

function asNumber(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asBoolean(v: unknown, fallback = false): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const t = v.trim().toLowerCase();
    if (t === "true" || t === "1" || t === "yes") return true;
    if (t === "false" || t === "0" || t === "no") return false;
  }
  if (typeof v === "number") return v !== 0;
  return fallback;
}

function asIsoDate(v: unknown): string {
  const s = asString(v);
  if (!s) return "";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toISOString();
}

/**
 * Normalize outcome strings to one of the canonical values. Returns ""
 * for unknown / empty input so callers can substitute a context-specific
 * fallback (parent conversation outcome, session outcome, em-dash, etc.)
 * rather than silently bucketing every blank row as "Unengaged" - that
 * default was the bug behind the spurious "Unengaged" slice in the
 * Generative Answers tab and the matching bogus rows in the Feedback
 * detail table (PBI's Session Details.Outcome is left blank when the
 * conversation has no outcome recorded, NOT bucketed as "Unengaged").
 */
function asOutcome(v: unknown): GlobalOutcome {
  const s = asString(v).toLowerCase();
  if (!s) return "";
  if (s.includes("resolv")) return "Resolved";
  if (s.includes("escalat") || s.includes("handoff") || s.includes("hand off")) return "Escalated";
  if (s.includes("abandon")) return "Abandoned";
  if (s.includes("engag") && !s.includes("un")) return "Engaged";
  if (s.includes("unengag")) return "Unengaged";
  return asString(v) || "";
}

/**
 * Variant of `asOutcome` that returns `null` when the input is empty /
 * unrecognized, instead of defaulting to "Unengaged". Useful for callers
 * that want to fall back to a different source (e.g. join a traversed
 * component to its parent session's outcome) when the row's own JSON
 * doesn't carry an outcome field.
 */
function asOutcomeOrNull(v: unknown): GlobalOutcome | null {
  if (v == null) return null;
  // Integer-coded outcome (cat_globaloutcomecode lives elsewhere, but
  // some payloads include the numeric form alongside the JSON column).
  if (typeof v === "number" && Number.isFinite(v)) {
    return OUTCOME_FROM_CODE[v] ?? null;
  }
  const raw = asString(v);
  if (!raw) return null;
  const s = raw.toLowerCase();
  if (s.includes("resolv")) return "Resolved";
  // PBI's Session Details M query explicitly replaces "HandOff" with
  // "Escalated" (Conversation KPI plugin reports handoff events under
  // the "HandOff" outcome but the dashboard surfaces them as escalations).
  // Mirror that mapping here so session-level rate measures match the
  // published PBI dashboard exactly.
  if (s.includes("escalat") || s.includes("handoff") || s.includes("hand off")) return "Escalated";
  if (s.includes("abandon")) return "Abandoned";
  if (s.includes("engag") && !s.includes("un")) return "Engaged";
  if (s.includes("unengag")) return "Unengaged";
  return null;
}

const OUTCOME_FROM_CODE: Record<number, GlobalOutcome> = {
  1: "Engaged",
  2: "Resolved",
  3: "Escalated",
  4: "Abandoned",
  5: "Unengaged",
};
export function outcomeFromCode(code: unknown): GlobalOutcome {
  // Empty / null `cat_globaloutcomecode` means the analytics pipeline
  // never assigned a final outcome to this conversation -- PBI surfaces
  // that as a blank Session Details.Outcome cell, NOT a synthetic
  // "Unengaged" bucket. Return "" so per-row context inheritance can
  // distinguish "missing data" from "explicitly Unengaged" (code 5).
  if (code == null || code === "") return "";
  const n = asNumber(code, -1);
  return OUTCOME_FROM_CODE[n] ?? asOutcome(code);
}

function asReaction(v: unknown): FeedbackReaction {
  const s = asString(v).toLowerCase();
  if (!s) return "None";
  if (s.includes("like") && !s.includes("dis")) return "Like";
  if (s.includes("dislike") || s.includes("down") || s.includes("negative")) return "Dislike";
  if (s.includes("positive") || s.includes("up")) return "Like";
  if (s.includes("none")) return "None";
  return asString(v) || "None";
}

function reactionEmoji(reaction: FeedbackReaction): string {
  if (reaction === "Like") return "👍";
  if (reaction === "Dislike") return "👎";
  return "—";
}

// One-time diagnostic that logs the keys of the first non-empty row we ever
// parse for a given column. Useful when fields come back as their default
// values (e.g. "Unknown" file names, all-false flags) — the console line
// tells us exactly which JSON properties the Conversation KPI plugin emitted
// so we can add them to the candidate list in the matching parser. No-op in
// production builds. Each `label` fires at most once per app load.
const shapeLogged = new Set<string>();
function logShapeOnce(label: string, rows: AnyRecord[]): void {
  if (shapeLogged.has(label)) return;
  if (!rows.length) return;
  if (!IS_DEV_BUILD) return;
  shapeLogged.add(label);
  try {
    const sample = rows[0];
     
    console.info(
      `[ConversationKPIs] ${label} sample row keys:`,
      Object.keys(sample),
      "value:",
      JSON.stringify(sample).slice(0, 400),
    );
  } catch {
    /* ignore */
  }
}

// Back-compat alias retained for `parseKnowledgeSources` call site.
function logKnowledgeShapeOnce(rows: AnyRecord[]): void {
  logShapeOnce("parseKnowledgeSources", rows);
}

// One-time diagnostic for the *opposite* problem: the raw value is non-empty
// but `parsed` produced nothing structured we can iterate (null, primitive,
// or unrecognized envelope). Logging the raw payload lets us see exactly
// what the JSON looks like so we can teach the parser the new shape. Fires
// at most once per label per app load, dev-only.
const rawLogged = new Set<string>();
function logRawOnce(label: string, raw: unknown, parsed: unknown): void {
  if (rawLogged.has(label)) return;
  // Only interesting when raw has content but parsed is useless.
  if (raw == null || raw === "") return;
  const parsedUseful =
    Array.isArray(parsed) ||
    (parsed !== null && typeof parsed === "object");
  if (parsedUseful) return;
  rawLogged.add(label);
  try {
    const preview =
      typeof raw === "string" ? raw.slice(0, 600) : JSON.stringify(raw).slice(0, 600);
    devWarn(
      `[ConversationKPIs] ${label}: non-empty raw value parsed to nothing iterable.`,
      "type:",
      typeof raw,
      "preview:",
      preview,
    );
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Row context (per parent cat_copilotkpi row)
// ---------------------------------------------------------------------------

export interface RowContext {
  conversationId: string;
  agent: string;
  agentConfigurationId?: string;
  conversationDate: string;
  /** Optional URL the row's "KPI URL" link can target. */
  kpiUrl?: string;
  /**
   * The parent conversation's global outcome (decoded from
   * `cat_globaloutcomecode`). Used as a fallback when a per-row JSON
   * payload (e.g. a traversed-component event) doesn't carry its own
   * outcome and no matching session-details row exists either. Mirrors
   * the PBI report's behavior of inheriting the conversation outcome
   * onto rows without a finer-grained one.
   */
  globalOutcome?: GlobalOutcome;
}

// ---------------------------------------------------------------------------
// Per-column parsers
// ---------------------------------------------------------------------------

export function parseFeedback(
  raw: unknown,
  ctx: RowContext,
  sessionOutcomes?: Map<string, GlobalOutcome>,
): FeedbackRow[] {
  const rows = toArray(safeJsonParse(raw));
  // Dev-mode diagnostic: log the keys of the first parsed row once so we can
  // confirm the real JSON shape if the feedback table shows up empty even
  // though `cat_feedbackdetails` has data.
  logShapeOnce("parseFeedback", rows);
  return rows.map((r) => {
    const reaction = asReaction(
      pickField(r, "reaction", "feedbackType", "type", "vote", "feedbackReaction", "feedbackReactionCode", "reactionType"),
    );
    // PBI's Feedback table exposes "Reaction Emoji" as a stored column
    // (the literal emoji that was logged for the conversation). Prefer
    // the raw value when present; only fall back to the derived emoji
    // (thumbs up/down based on the reaction enum) when the source row
    // does not carry one. This keeps parity with the PBI report whose
    // "Reaction" column shows the exact emoji.
    const rawEmoji = asString(
      pickField(r, "reactionEmoji", "emoji", "reactionIcon"),
      "",
    );
    // PBI's Feedback table binds Outcome from `Session Details.Outcome`
    // joined by session ID -- NOT from the feedback row itself, and NOT
    // from the parent conversation's `cat_globaloutcomecode`. Mirror the
    // PBI left join exactly: prefer an explicit outcome on the feedback
    // payload (rarely present), then look up the row's session in the
    // parent row's `cat_sessionsdetails` map, otherwise leave blank.
    // Do NOT fall through to `ctx.globalOutcome` -- that code can be 5
    // ("Unengaged") which PBI's slicer never surfaces because PBI never
    // reads Conversation KPIs.Global Outcome for this column.
    const sessionId = asString(
      pickField(r, "sessionId", "sessionID", "session", "id"),
    );
    const rowOutcome = asOutcomeOrNull(
      pickField(r, "outcome", "globalOutcome", "sessionOutcome"),
    );
    const joinedOutcome =
      sessionId && sessionOutcomes
        ? sessionOutcomes.get(sessionId) ??
          sessionOutcomes.get(sessionId.toLowerCase()) ??
          null
        : null;
    const outcome: GlobalOutcome = rowOutcome ?? joinedOutcome ?? "";
    return {
      conversationId: ctx.conversationId,
      agent: ctx.agent,
      userMessage: extractMessageText(pickField(r, "userMessage", "userText", "user", "question", "prompt", "userQuery", "userMsg")),
      agentMessage: extractMessageText(pickField(r, "agentMessage", "botMessage", "answer", "response", "generatedAnswer", "agentMsg")),
      reaction,
      reactionEmoji: rawEmoji || reactionEmoji(reaction),
      feedbackText: asString(
        pickField(r, "feedbackText", "comment", "text", "feedbackComment", "freeFormText"),
        "",
      ) || undefined,
      startTimeUtc: asIsoDate(
        pickField(r, "startTimeUtc", "timestamp", "createdOn", "dateTime", "date", "feedbackDate"),
      ) || ctx.conversationDate,
      outcome,
      kpiUrl: ctx.kpiUrl,
    } satisfies FeedbackRow;
  });
}

export function parseGenerativeAnswers(
  raw: unknown,
  ctx: RowContext,
  sessionOutcomes?: Map<string, GlobalOutcome>,
): GenerativeAnswerRow[] {
  const rows = toArray(safeJsonParse(raw));
  // Dev-mode diagnostic: log the keys of the first parsed row once so we can
  // confirm the real JSON shape if `usedAiKnowledge` ever stays false for
  // every row. Add any new names that appear to the candidate list below.
  logShapeOnce("parseGenerativeAnswers", rows);
  return rows.map((r, i) => {
    const sessionId =
      asString(pickField(r, "sessionId", "sessionID", "id")) ||
      `${ctx.conversationId}-${i}`;
    // PBI's Generative Answers table binds Outcome from
    // `Session Details.Outcome` joined by session ID. Mirror that left
    // join exactly: prefer row-level outcome (rare), then sessionId join
    // into cat_sessionsdetails, otherwise blank. Do NOT fall through to
    // `ctx.globalOutcome` -- the conversation-level code is often 5
    // ("Unengaged") for sessions that PBI's slicer leaves blank, and
    // mirroring that propagates the synthetic bucket we just removed.
    const rowOutcome = asOutcomeOrNull(
      pickField(r, "outcome", "globalOutcome"),
    );
    const joinedOutcome =
      sessionId && sessionOutcomes
        ? sessionOutcomes.get(sessionId) ??
          sessionOutcomes.get(sessionId.toLowerCase()) ??
          null
        : null;
    const outcome: GlobalOutcome = rowOutcome ?? joinedOutcome ?? "";
    return {
      sessionId,
      userQuery: asString(pickField(r, "userQuery", "query", "question", "userMessage", "prompt")),
      generatedAnswer: asString(pickField(r, "generatedAnswer", "answer", "response", "botMessage", "text")),
      // The Conversation KPI plugin and the PBI model use a wide range of
      // names for the AI-knowledge flag. `pickField` normalizes keys (strips
      // spaces / dashes / underscores + lowercases) so "Used AI Knowledge",
      // "used_ai_knowledge" and "UsedAIKnowledge" all collapse onto the same
      // candidate.
      usedAiKnowledge: asBoolean(
        pickField(
          r,
          "usedAiKnowledge",
          "aiKnowledgeUsed",
          "knowledgeUsed",
          "usedAIKnowledge",
          "usedAi",
          "usesAiKnowledge",
          "aiKnowledge",
          "hasAiKnowledge",
          "usedKnowledge",
          "usedKnowledgeBase",
          "kbUsed",
          "knowledgeBaseUsed",
          "consultedKnowledge",
          "isAiKnowledge",
          "isAIKnowledge",
        ),
      ),
      startTimeUtc: asIsoDate(pickField(r, "startTimeUtc", "timestamp", "createdOn", "dateTime")) || ctx.conversationDate,
      outcome,
      kpiUrl: ctx.kpiUrl,
    } satisfies GenerativeAnswerRow;
  });
}

export function parseKnowledgeSources(raw: unknown): KnowledgeSourceRow[] {
  const rows = toArray(safeJsonParse(raw));
  // Dev-mode diagnostic: log the keys of the first parsed row once so we can
  // confirm the real JSON shape if we ever start seeing "Unknown" again.
  logKnowledgeShapeOnce(rows);
  // The Conversation KPI plugin's `cat_knowledgesources` column emits one
  // EVENT row per (session × knowledge-source × turn) tuple, with three
  // booleans describing the file's role in that turn:
  //
  //   {
  //     "Session ID": "<sessionId>",
  //     "Knowledge Source ID": "copilots_header_<hash>.file.<name>.<ext>_<rev>",
  //     "Knowledge Source Type": "File",
  //     "Available": true,   // file was in the agent's knowledge index
  //     "Used":      true,   // agent actually looked at the file
  //     "Cited":     true,   // file was explicitly cited in the response
  //     "User Query": "<question>"
  //   }
  //
  // PBI's four "Knowledge Files" measures are derived from these booleans:
  //
  //   • Available Knowledge Files  = DISTINCTCOUNT(file) WHERE Available = true
  //   • Active    Knowledge Files  = DISTINCTCOUNT(file) WHERE Used      = true
  //   • Cited     Knowledge Files  = DISTINCTCOUNT(file) WHERE Cited     = true
  //   • Top 5 Citations            = COUNT(events)        WHERE Cited     = true (per file, top 5)
  //   • Available Not-Cited Appear = COUNT(events)        WHERE Available = true AND Cited = false (per file)
  //
  // So we aggregate per-file event counts for ALL four buckets — the
  // service layer derives the per-agent distinct counts and the table-vs-pie
  // split downstream.
  const agg = new Map<
    string,
    {
      knowledgeSourceType: string;
      availableAppearances: number;
      usedAppearances: number;
      citations: number;
      notCitedAppearances: number;
    }
  >();
  for (const r of rows) {
    const name = pickKnowledgeFileName(r);
    // PBI's `Knowledge Source Type` column. Capture it so the
    // "Most cited files" pie can filter to Type = "File" the way the
    // PBI report does. Empty when the payload omits the field.
    const typeRaw = asString(
      pickField(
        r,
        "knowledgeSourceType",
        "sourceType",
        "knowledgeType",
        "type",
      ),
    );
    const available = asBoolean(pickField(r, "available", "isAvailable"), false);
    const used = asBoolean(pickField(r, "used", "wasUsed", "isUsed"), false);
    const cited = asBoolean(pickField(r, "cited", "isCited", "wasCited"), false);
    const cur = agg.get(name) ?? {
      knowledgeSourceType: "",
      availableAppearances: 0,
      usedAppearances: 0,
      citations: 0,
      notCitedAppearances: 0,
    };
    // First non-empty type wins; "File" wins over any other later value
    // so a single mis-tagged event can't demote a file-name to non-File.
    if (typeRaw && (!cur.knowledgeSourceType || /^file$/i.test(typeRaw))) {
      cur.knowledgeSourceType = typeRaw;
    }
    if (available) cur.availableAppearances += 1;
    if (used) cur.usedAppearances += 1;
    if (cited) cur.citations += 1;
    // "Available but not cited" — the file surfaced as a possible source
    // for this turn but did NOT make it into the agent's citations.
    // Mirrors PBI's `Top Available Not Cited File Appearances` measure.
    if (available && !cited) cur.notCitedAppearances += 1;
    agg.set(name, cur);
  }
  return Array.from(agg.entries())
    .map(([knowledgeSourceName, v]) => ({ knowledgeSourceName, ...v }))
    // Sort by citations desc, then alphabetically asc for a deterministic
    // top-N. PBI's "Top 5" pie collapses to the same order when many
    // files share a tied citation count.
    .sort((a, b) =>
      b.citations - a.citations || a.knowledgeSourceName.localeCompare(b.knowledgeSourceName),
    );
}

/**
 * Resolve a knowledge file's display name from one item of the
 * `cat_knowledgesources` JSON array. The Conversation KPI plugin's exact
 * field names have changed across solution versions, so this resolver is
 * deliberately lenient:
 *
 *   1. Direct match against a wide list of candidate field names
 *      (PascalCase, camelCase, snake_case, spaced PBI display names all
 *      collapse to the same normalized key via `pickField`).
 *   2. If the matched value is itself a nested object (e.g.
 *      `{"KnowledgeSource":{"DisplayName":"file.md","Id":"..."}}`), recurse
 *      one level into the object and try the same candidates again.
 *   3. Last-resort fallbacks: deep-walk the row for any plausible label
 *      string (preferring file-extension shapes). This handles schema
 *      variants we haven't catalogued yet without surfacing "Unknown"
 *      buckets in the UI.
 *
 * The matched raw value is passed through `cleanupKnowledgeSourceId` so
 * verbose plugin-generated IDs render as the human-readable file name on
 * the chart axes / table cells.
 */
function pickKnowledgeFileName(r: AnyRecord): string {
  const candidates = [
    // PBI display column → normalizes to "knowledgesourcename"
    "knowledgeSourceName",
    // Confirmed real-world key in the Conversation KPI plugin payload:
    // `"Knowledge Source ID"` → normalizes to "knowledgesourceid". The ID
    // itself encodes the file name (see cleanupKnowledgeSourceId).
    "knowledgeSourceId",
    // Common alternate display labels
    "knowledgeSourceDisplayName",
    "knowledgeSource",
    "knowledgeFileName",
    "knowledgeFile",
    "knowledgeName",
    // Generic display-name / file-name candidates
    "displayName",
    "fileName",
    "fileDisplayName",
    "documentName",
    "documentDisplayName",
    "sourceName",
    "sourceDisplayName",
    "pageTitle",
    "pageName",
    "title",
    "name",
    "label",
    "source",
    "file",
    "document",
    "path",
    "url",
    "uri",
  ];
  // (1) Direct lookup
  const direct = pickField(r, ...candidates);
  if (typeof direct === "string" && direct.trim()) return cleanupKnowledgeSourceId(direct.trim());
  // (2) Nested-object lookup. If pickField found a structured value (e.g.
  // a `{KnowledgeSource: {...}}` envelope), recurse into the inner object
  // and try the same candidates there.
  if (direct && typeof direct === "object" && !Array.isArray(direct)) {
    const nested = pickField(direct as AnyRecord, ...candidates);
    if (typeof nested === "string" && nested.trim()) return cleanupKnowledgeSourceId(nested.trim());
  }
  // (3) Deep-walk fallback — look for a file-name-shaped string anywhere
  // in the row's value tree.
  const sniff = sniffFileNameInRow(r);
  if (sniff) return cleanupKnowledgeSourceId(sniff);
  // (4) Permissive fallback: ANY plausible display string anywhere in the
  // value tree. We accept any string that is 3-200 chars and is NOT a
  // GUID, NOT a pure number, and NOT an ISO date.
  const sniffAny = sniffAnyDisplayStringInRow(r);
  if (sniffAny) return cleanupKnowledgeSourceId(sniffAny);
  // (5) Last-resort: ANY non-trivial string at all, INCLUDING GUIDs / IDs.
  const sniffAnyId = sniffAnyStringInRow(r);
  if (sniffAnyId) return cleanupKnowledgeSourceId(sniffAnyId);
  return "Unknown";
}

/**
 * Convert a verbose knowledge-source ID into a human-readable file name.
 *
 * Real example (verbatim from the plugin):
 *   "copilots_header_8ac77.file.Agent_App_Insight_test_Review_2026-02-191.pdf_Dvv"
 *                                ^─── extracted ───^
 *
 * The plugin packs three things into a single ID:
 *   <prefix>.(file|topic).<rest>[_<8-12 char revision suffix>]
 *
 * Strategy (matches PBI's "Knowledge Source Name" rendering):
 *   1. Prefer the recognised-extension form (`name.<ext>[_suffix]`) and
 *      stop at the extension so version suffixes don't leak in.
 *   2. Otherwise, strip the `<prefix>.file.` or `<prefix>.topic.`
 *      envelope unconditionally and trim a trailing `_<alnum>` revision
 *      tag PBI also hides from the report.
 *   3. If neither pattern matches, return the ID unchanged.
 */
function cleanupKnowledgeSourceId(raw: string): string {
  if (!raw) return raw;
  // (1) Prefer extension-anchored cleanup. Non-greedy `.+?` picks the
  // shortest path ending in a recognised extension, so multi-dot file
  // names (e.g. `Foo.v1.docx`) still pick the trailing extension.
  const extMatch = raw.match(
    /\.(?:file|topic)\.(.+?\.(?:pdf|docx?|md|markdown|txt|json|html?|csv|xlsx?|pptx?|xml|ya?ml|rtf|odt|ods|odp|epub|pages|numbers|key))(?:_[A-Za-z0-9_]+)?$/i,
  );
  if (extMatch) return extMatch[1];
  // (2) Envelope-only cleanup. Always strip the `<prefix>.(file|topic).`
  // segment when present so the chart axis never shows the plugin-side
  // envelope; greedy match because we want EVERYTHING after the marker.
  const envelopeMatch = raw.match(/\.(?:file|topic)\.(.+)$/i);
  if (envelopeMatch) {
    return envelopeMatch[1].replace(/_[A-Za-z0-9_]{2,16}$/, "");
  }
  // (3) No envelope but the plugin still appends a short revision tag
  // after a known extension (e.g. `04-code-of-conduct-policy.json_Y_s`).
  // Strip that suffix so the table merges duplicate rows for the same
  // file across revisions, mirroring PBI's "Knowledge Source Name"
  // column which collapses these into a single entry.
  const trailingSuffix = raw.match(
    /^(.+\.(?:pdf|docx?|md|markdown|txt|json|html?|csv|xlsx?|pptx?|xml|ya?ml|rtf|odt|ods|odp|epub|pages|numbers|key))_[A-Za-z0-9_]{1,16}$/i,
  );
  if (trailingSuffix) return trailingSuffix[1];
  return raw;
}

/**
 * Recursively walk `row` (depth-limited to avoid pathological payloads)
 * and return the first string value that looks like a file name — i.e.
 * ends in a recognizable document extension. Tied to a curated extension
 * list so we don't accidentally pick up MIME types, GUIDs with dots, or
 * dotted property paths.
 */
const FILE_EXTENSION_RE =
  /\.(md|markdown|pdf|docx?|txt|json|html?|csv|xlsx?|pptx?|xml|ya?ml|tsx?|jsx?|sql|ps1|rtf|odt|ods|odp|epub|pages|numbers|key)$/i;

function sniffFileNameInRow(row: AnyRecord): string | undefined {
  const found: string[] = [];
  walkForFileNames(row, found, 0, 4);
  if (found.length === 0) return undefined;
  // Prefer the shortest match (longer strings are usually paths or URLs that
  // happen to contain the file name); but never return a value longer than
  // ~256 chars which can't be a file name in practice.
  found.sort((a, b) => a.length - b.length);
  return found.find((s) => s.length <= 256);
}

function walkForFileNames(
  obj: unknown,
  out: string[],
  depth: number,
  maxDepth: number,
): void {
  if (depth > maxDepth) return;
  if (typeof obj === "string") {
    if (FILE_EXTENSION_RE.test(obj.trim())) out.push(obj.trim());
    return;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) walkForFileNames(item, out, depth + 1, maxDepth);
    return;
  }
  if (obj && typeof obj === "object") {
    for (const v of Object.values(obj as AnyRecord)) {
      walkForFileNames(v, out, depth + 1, maxDepth);
    }
  }
}

/**
 * Final fallback: deep-walk for any string that COULD be a display label.
 * Rejects GUIDs (e.g. `5f3b8a9a-1234-...`), pure numbers, ISO timestamps
 * and very short / very long values that won't render usefully in the
 * UI. Prefers shorter strings (file names are typically 5-80 chars; long
 * strings are usually summaries, conversation messages or URLs).
 *
 * IMPORTANT: this is intentionally a SOFT fallback — once we know the
 * real field name we should add it to `pickKnowledgeFileName.candidates`
 * so a deterministic lookup runs first. The richer dev console log
 * fires whenever this fallback was the only thing that produced a name.
 */
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const PURE_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

function sniffAnyDisplayStringInRow(row: AnyRecord): string | undefined {
  const found: string[] = [];
  walkForAnyDisplayString(row, found, 0, 4);
  if (found.length === 0) return undefined;
  // Prefer shorter strings (file names < paths < URLs < messages).
  found.sort((a, b) => a.length - b.length);
  return found[0];
}

function walkForAnyDisplayString(
  obj: unknown,
  out: string[],
  depth: number,
  maxDepth: number,
): void {
  if (depth > maxDepth) return;
  if (typeof obj === "string") {
    const s = obj.trim();
    if (s.length < 3 || s.length > 200) return;
    if (GUID_RE.test(s)) return;
    if (ISO_DATE_RE.test(s)) return;
    if (PURE_NUMBER_RE.test(s)) return;
    // Reject true / false / null literals that JSON.parse already turned
    // into booleans/null — this check is a belt-and-braces in case the
    // payload double-encoded them as strings.
    if (s === "true" || s === "false" || s === "null" || s === "undefined") return;
    out.push(s);
    return;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) walkForAnyDisplayString(item, out, depth + 1, maxDepth);
    return;
  }
  if (obj && typeof obj === "object") {
    for (const v of Object.values(obj as AnyRecord)) {
      walkForAnyDisplayString(v, out, depth + 1, maxDepth);
    }
  }
}

/**
 * Absolute-last-resort fallback: return ANY non-trivial string value
 * (including GUIDs and IDs) from the row's value tree. Used so the chart
 * shows distinct buckets keyed by GUID rather than collapsing every item
 * under "Unknown" when the JSON only carries identifier strings without
 * display names. Prefers shorter strings (IDs are typically 8-40 chars).
 */
function sniffAnyStringInRow(row: AnyRecord): string | undefined {
  const found: string[] = [];
  walkForAnyString(row, found, 0, 4);
  if (found.length === 0) return undefined;
  found.sort((a, b) => a.length - b.length);
  return found[0];
}

function walkForAnyString(
  obj: unknown,
  out: string[],
  depth: number,
  maxDepth: number,
): void {
  if (depth > maxDepth) return;
  if (typeof obj === "string") {
    const s = obj.trim();
    if (!s) return;
    if (s.length > 200) return;
    if (ISO_DATE_RE.test(s)) return;
    out.push(s);
    return;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) walkForAnyString(item, out, depth + 1, maxDepth);
    return;
  }
  if (obj && typeof obj === "object") {
    for (const v of Object.values(obj as AnyRecord)) {
      walkForAnyString(v, out, depth + 1, maxDepth);
    }
  }
}

/**
 * Options for `parseTraversedComponents`. `strictName` controls the
 * `componentName` fallback chain when the Components lookup misses.
 *
 * - `strictName: false` (default) — keep the friendly fallback chain so
 *   the "Triggers and topics" pivot and other diagnostic visuals always
 *   surface a non-blank topic name (event-level explicit name, trigger-
 *   derived label, raw componentId-if-not-a-GUID, trigger text, and
 *   finally the literal `"Unknown topic"`).
 * - `strictName: true` — match PBI's "Resolution Rate Drivers" visual
 *   exactly: emit `""` (blank) for every event whose lookup misses.
 *   PBI's visual binds Topic strictly to `Components.Name`, so lookup
 *   misses surface as a blank-topic row. Without this option, the
 *   `triggerFriendly` fallback over-attributed lookup-miss events to
 *   "Conversation Start" / "Unrecognized Intent", inflating those rows
 *   in the table and hiding the blank-topic row entirely.
 */
export interface ParseTraversedComponentsOptions {
  strictName?: boolean;
}

export function parseTraversedComponents(
  raw: unknown,
  ctx: RowContext,
  sessionOutcomes?: Map<string, GlobalOutcome>,
  /**
   * Optional `componentId → displayName` lookup. Used to resolve the
   * GUID-shaped `componentId` field on each traversed-component event
   * to the friendly topic / component name shown on the PBI dashboard.
   *
   * PBI's "Components" table is built from `cat_copilotconfigurations.
   * cat_copilotcomponents` — a JSON array of `{ botcomponentid, name, ... }`
   * records living on each Agent Configuration row. The dashboard joins
   * `Traversed Components.Component ID` to `Components.Component ID` and
   * surfaces the `Name` column. We mirror that join here by accepting a
   * pre-built lookup and preferring it over the literal componentId.
   *
   * When the lookup is absent (or returns an empty string) we fall back
   * to the field-search behavior the parser had before the lookup was
   * introduced.
   */
  componentLookup?: (componentId: string) => string,
  options?: ParseTraversedComponentsOptions,
): TraversedComponentRow[] {
  const rows = toArray(safeJsonParse(raw));
  // Dev-mode diagnostic: log the keys of the first parsed row once so we can
  // confirm the real JSON shape if the components / topics table is empty.
  logShapeOnce("parseTraversedComponents", rows);
  return rows.map((r, i) => {
    const sessionId =
      asString(pickField(r, "sessionId", "sessionID", "id")) ||
      `${ctx.conversationId}-${i}`;
    // PBI's Traversed Components table binds Outcome STRICTLY via a
    // join to `Session Details.Outcome` by Session ID — it never reads
    // an inline per-event outcome. Some plugin payload variants DO
    // include an inline `outcome` / `globalOutcome` field on the
    // component event, and trusting that field would over-bucket
    // sessions into Escalated/Abandoned/Resolved when the parent
    // session's actual outcome is blank ("None" in PBI). Observed
    // concretely on the live tenant: 5 ConvStart sessions had inline
    // outcome=Escalated but session-details outcome=BLANK, plus 1 more
    // similar mismatch — producing +5 Escalated / −6 None deviation
    // against the PBI matrix.
    //
    // Resolution order (matches PBI):
    //   1. Parent session's outcome from `sessionOutcomes` (built from
    //      `cat_sessionsdetails`).
    //   2. Conversation-level global outcome (`ctx.globalOutcome`) as a
    //      defensive fallback for sessions missing from Session Details.
    //   3. "Unengaged" sentinel → bucketed as "None" (PBI behavior for
    //      blank outcome).
    const sessionOutcome =
      sessionOutcomes?.get(sessionId) ??
      sessionOutcomes?.get(sessionId.toLowerCase()) ??
      null;
    // PBI's Triggers and Topics matrix bucket = JOIN to Session
    // Details.Outcome by Session ID and nothing else. If the session
    // isn't in Session Details (or its outcome is blank), PBI shows it
    // under "None". We deliberately do NOT fall back to the parent
    // conversation's `cat_globaloutcomecode` — using it as a fallback
    // re-introduces the deviation we just removed in
    // `parseSessionOutcomes` (a session with blank Outcome but a
    // non-blank parent conversation code would still get mis-bucketed
    // into Escalated/Abandoned/Resolved instead of None).
    const resolvedOutcome: GlobalOutcome = sessionOutcome ?? "Unengaged";
    // Resolve the component's display name via this fallback chain:
    //   1. An explicit name field on the event JSON (componentName /
    //      topicName / topic / name / title / displayName /
    //      componentDisplayName) — used when the plugin emits one.
    //   2. The Components-table lookup keyed by `componentId` — mirrors
    //      PBI's join from Traversed Components → Components.Name.
    //   3. The raw `componentId` GUID — last-resort UI fallback so the
    //      row still renders SOMETHING (the previous default).
    //   4. The literal string "Component" — only when even the id is
    //      missing (extremely rare).
    const rawExplicitName = asString(
      pickField(
        r,
        // PBI calls this "Topic" but the runtime telemetry routes topics
        // through the traversed-components feed, so we accept both names.
        "componentName",
        "topicName",
        "topic",
        "name",
        "title",
        "displayName",
        "componentDisplayName",
      ),
    );
    const componentId = asString(
      pickField(
        r,
        // Widened ID field candidates. PBI's M query also reads from any
        // of these aliases. Some payload variants only carry a bare `id`
        // or `topicId` instead of the more explicit `componentId`.
        "componentId",
        "componentID",
        "botComponentId",
        "botcomponentid",
        "botComponentID",
        "BotComponentId",
        "topicId",
        "topicID",
        "Topicid",
        "id",
        "Id",
        "ID",
      ),
    );
    // If the "explicit" name field happens to be a GUID itself (a bug we
    // have observed where the runtime writes the componentId into the
    // name field), discard it — we'd rather fall through to the lookup
    // and return a friendly topic name. Same for empty / whitespace.
    const explicitName =
      rawExplicitName && !UUID_LIKE_RE.test(rawExplicitName.trim())
        ? rawExplicitName
        : "";

    // Capture the trigger label up front so we can BOTH (a) synthesize a
    // PBI-style lookup key when the event has no componentId and the
    // trigger identifies a system-emitted topic, AND (b) emit it back on
    // the parsed row's `trigger` field.
    const triggerRaw = asString(
      pickField(r, "trigger", "triggerType", "source", "triggerKind", "triggerReason"),
    );
    const triggerNorm = triggerRaw.toLowerCase().replace(/[\s_-]+/g, "");

    // PBI's M layer synthesizes two Components rows PER CONFIG:
    //   `{cfgId}-cs` -> "Conversation Start"
    //   `{cfgId}-ui` -> "Unrecognized Intent"
    // and rewrites the Traversed Components Component ID to one of those
    // synthesized keys whenever the source event has a null Component ID.
    // PBI's M layer (Traversed Components partition expression)
    // synthesizes a stable Component ID for
    // events with a null componentId, gated STRICTLY on the literal
    // Trigger string:
    //   - Trigger = "Conversation Start" → `${cfgId}-cs`
    //   - Trigger = "Unrecognized Intent" → `${cfgId}-ui`
    //   - any other trigger → bare `${cfgId}` (no suffix)
    // The synthesised `-cs` / `-ui` keys match dedicated synthetic
    // rows in the Components table (created by Components M as
    // `AdditionalRows`), so they join cleanly to the friendly names
    // "Conversation Start" and "Unrecognized Intent". The bare-cfgId
    // case does NOT match any Components row, so those events land
    // under the blank-topic bucket in PBI's `Resolution Rate Drivers`.
    // `synthesizedName` carries the canonical friendly name when we
    // recognised the trigger, used as a fallback for the non-strict
    // Topics / Triggers visuals when the Components-map lookup misses
    // (e.g. AgentConfigService dedupes configs per agent, so a
    // synthesised `${cfgId}-cs` for a deduped-out configuration won't
    // be in the lookup). For the strict-name RRD aggregator the
    // fallback is suppressed — the row becomes blank, matching PBI.
    let lookupId = componentId;
    let synthesizedName = "";
    if (!lookupId) {
      // PBI source-of-truth (Traversed Components M expression):
      //   if [Component ID] = null and [Agent Configuration ID] <> null then
      //       if [Trigger] = "Conversation Start" then [Agent Configuration ID] & "-cs"
      //       else if [Trigger] = "Unrecognized Intent" then [Agent Configuration ID] & "-ui"
      //       else [Agent Configuration ID]
      //   else [Component ID]
      // Strict trigger gating — case-sensitive exact match against the
      // literal strings "Conversation Start" / "Unrecognized Intent".
      // Any other trigger value with a null componentId becomes the
      // BARE agent configuration ID, which does NOT match any row in
      // the Components table (Components rows are real botcomponentid
      // GUIDs, or `{cfgId}-cs`, or `{cfgId}-ui`). Those events surface
      // under the blank-topic row in PBI's RRD visual. The previous
      // always-route-to-"Conversation Start" behaviour over-attributed
      // those events to Conversation Start and under-counted blank.
      const triggerExact = triggerRaw.trim();
      if (triggerExact === "Conversation Start") {
        synthesizedName = "Conversation Start";
        if (ctx.agentConfigurationId) {
          lookupId = `${ctx.agentConfigurationId.toLowerCase()}-cs`;
        }
      } else if (triggerExact === "Unrecognized Intent") {
        synthesizedName = "Unrecognized Intent";
        if (ctx.agentConfigurationId) {
          lookupId = `${ctx.agentConfigurationId.toLowerCase()}-ui`;
        }
      } else if (ctx.agentConfigurationId) {
        lookupId = ctx.agentConfigurationId.toLowerCase();
      }
    }
    const lookedUpName =
      lookupId && componentLookup ? componentLookup(lookupId) : "";
    // Belt-and-suspenders: if the lookup value itself is a UUID (data-
    // quality bug — the `name` field in cat_copilotcomponents JSON was
    // populated with the component id), treat the lookup as a miss so
    // we never surface a raw GUID as the friendly Topic name. When the
    // lookup misses for an id we synthesised ourselves, fall back to
    // the synthesised canonical name (see the comment above for why
    // this matters for AgentConfigService's per-agent deduping).
    const lookedUpNameSafe =
      lookedUpName && !UUID_LIKE_RE.test(lookedUpName.trim())
        ? lookedUpName
        : synthesizedName;

    // PBI's `Resolution Rate Drivers` table binds Topic to
    // `Components.Name` via a JOIN from Traversed Components.Component
    // ID -> Components.Component ID -> Components.Name. PBI does NOT
    // surface the per-event name from the Traversed Components JSON.
    // Mirror that priority here: prefer the Components-table lookup
    // (which is sourced from cat_copilotcomponents.Name) over any name
    // field the runtime happens to write on the event, so our Topic
    // column matches the PBI report 1:1 for every component that has a
    // valid Components row.
    //
    // Fallback chain when the lookup misses (no matching Components row):
    //   1. The event's own non-GUID name field (if any).
    //   2. A trigger-derived friendly label for the well-known system
    //      topics (Conversation Start / Unrecognized Intent) so events
    //      whose Components synthesis didn't run still show a meaningful
    //      name instead of a GUID. PBI's M does this same substitution.
    //   3. The raw componentId, but ONLY if it isn't a UUID — we never
    //      want to surface a Dataverse GUID as the user-facing Topic.
    //   4. The trigger text itself when it carries something readable.
    //   5. Literal "Unknown topic" as a final safety net so the column
    //      is never blank and never shows an id.
    const triggerFriendly =
      triggerNorm === "conversationstart" || triggerNorm === "cs"
        ? "Conversation Start"
        : triggerNorm === "unrecognizedintent" ||
            triggerNorm === "unrecognized" ||
            triggerNorm === "ui"
          ? "Unrecognized Intent"
          : "";
    const componentIdNotGuid =
      componentId && !UUID_LIKE_RE.test(componentId.trim()) ? componentId : "";
    const triggerAsName =
      triggerRaw && !UUID_LIKE_RE.test(triggerRaw.trim()) ? triggerRaw : "";
    // PBI parity: `Resolution Rate Drivers` binds Topic STRICTLY to
    // `Components.Name` via the Components JOIN. Lookup misses surface
    // as a blank-topic row in PBI. When `strictName` is enabled (the
    // `Resolution Rate Drivers` aggregator passes it) we drop EVERY
    // fallback — even the synthesised "Conversation Start" /
    // "Unrecognized Intent" name — so blank lookups stay blank.
    //
    // The RRD caller bootstraps synth coverage for every cfgId in the
    // KPI batch (see RealConversationKpiPluginService.listComponentsPerformance
    // augmentedMap), so misses here are genuine lookup failures — e.g.
    // events whose ctx.agentConfigurationId is null, or events whose
    // componentId is a non-null GUID not present in the Components
    // universe. Both cases collapse to blank in PBI too.
    //
    // Other callers (the "Triggers and topics" pivot, diagnostic
    // surfaces) keep the friendlier fallbacks via the default
    // `strictName: false`.
    const strictComponentName =
      lookedUpName && !UUID_LIKE_RE.test(lookedUpName.trim())
        ? lookedUpName
        : "";
    const componentName = options?.strictName
      ? strictComponentName
      : lookedUpNameSafe ||
        explicitName ||
        triggerFriendly ||
        componentIdNotGuid ||
        triggerAsName ||
        "Unknown topic";

    return {
      componentName,
      trigger: triggerRaw || "\u2014",
      outcome: resolvedOutcome,
      sessionId,
      conversationId: ctx.conversationId,
      kpiUrl: ctx.kpiUrl,
      // Surface the raw componentId so the RRD aggregator can include
      // it in its `window.__cskDebug.rrd` diagnostic ring — needed for
      // the PBI-vs-app blank-topic parity investigation (events whose
      // lookupId existed but missed against the Components universe).
      componentId: (componentId ?? "").toLowerCase(),
    } satisfies TraversedComponentRow;
  });
}

/**
 * Parses `cat_sessionsdetails` and returns a Map keyed by session id with
 * the session's outcome value. Used by `listTraversedComponents` to join
 * traversed-component rows onto their parent session's outcome (mirrors
 * the PBI report's `Session Details.Outcome` join). Only sessions whose
 * outcome JSON value resolves to a real bucket are added — missing /
 * unrecognized outcomes are left out so the caller can bucket them as
 * "None" the way the PBI pivot does.
 */
export function parseSessionOutcomes(raw: unknown): Map<string, GlobalOutcome> {
  const map = new Map<string, GlobalOutcome>();
  const rows = toArray(safeJsonParse(raw));
  logShapeOnce("parseSessionOutcomes", rows);
  for (const r of rows) {
    const sessionId = asString(
      pickField(r, "sessionId", "sessionID", "id", "session"),
    );
    if (!sessionId) continue;
    // PBI's Session Details M query reads ONLY the `Outcome` text column
    // (it does NOT fall back to `globalOutcomeCode` / `outcomeCode` /
    // any numeric option-set field). Mirror that exactly: a session
    // record with `outcome: ""` but `globalOutcomeCode: 3` resolves to
    // BLANK in PBI (→ None bucket), not "Escalated". Reading the
    // numeric fallback was overstating Escalated by ~5 sessions and
    // understating None by ~6 on the live tenant.
    const outcome = asOutcomeOrNull(
      pickField(r, "outcome", "globalOutcome", "sessionOutcome", "Outcome"),
    );
    if (!outcome) continue;
    map.set(sessionId, outcome);
    // Also store the lowercased key so case-mismatched lookups still hit.
    map.set(sessionId.toLowerCase(), outcome);
  }
  return map;
}

/**
 * Rich projection of `cat_sessionsdetails` used by KPI rate calculations
 * and the autonomous "Average duration" card. Each element corresponds to
 * one session inside the source JSON array and carries the fields the PBI
 * `Session Details` table exposes:
 *   - `sessionId`            (Session ID)
 *   - `outcome`              (Outcome — "HandOff" normalised to "Escalated")
 *   - `engagement`           (Engagement — "Engaged" / "Unengaged" / "")
 *   - `startTime` / `endTime` (Start Time UTC / End Time UTC, ISO strings)
 *   - `csat`                  (CSAT — Int64 score, null when blank — used by
 *                              the Resolution Rate Drivers visual's CSAT
 *                              column which averages this per-session field
 *                              across the sessions touching each topic)
 *   - `isLastSessionDetail`  (per PBI: TRUE for the LITERAL last record in
 *                              the array — `Position == SessionCount - 1`
 *                              in the M source. No filter on populated
 *                              fields.)
 *
 * The PBI semantic model computes the `Is Last Session Detail` flag by
 * adding an Index column and tagging the row at `Position == SessionCount
 * - 1`. We mirror that exactly so `Average duration` and `Successful runs`
 * resolve to the same row PBI does (blank Outcome/Engagement on the last
 * row is preserved, matching PBI's tabular model behaviour).
 */
export interface SessionDetailRow {
  sessionId: string;
  outcome: GlobalOutcome | null;
  /**
   * Raw, UN-normalised value of the `Outcome` field on the source
   * Session Details JSON record. PBI's `Successful runs` DAX measure
   * specifically tests `LOWER(TRIM(COALESCE(Outcome, ""))) = "none"`
   * as part of its `IsUnengagedNoErrorNone` sentinel — a check that
   * cannot be expressed against the normalised `outcome` field above
   * (which maps both BLANK and the literal string "None" to `null`).
   * Keep the raw string here so the autonomous Successful% computation
   * can mirror PBI's predicate exactly.
   */
  outcomeRaw: string;
  engagement: string;
  startTime: string;
  endTime: string;
  outcomeReason: string;
  /**
   * Raw value of the `Implied Success` field on the source Session
   * Details JSON record. PBI's `Successful runs` DAX measure tests
   * `LOWER(TRIM(COALESCE([Implied Success], ""))) = "true"` as an
   * override that flips a conversation to success regardless of any
   * other outcome-reason check. Stored as a raw string so the
   * autonomous Successful% computation can match the DAX exactly.
   */
  impliedSuccess: string;
  isLastSessionDetail: boolean;
  /**
   * Per-session CSAT score (PBI `Session Details[CSAT]` column, Int64).
   * `null` when the source JSON omits the field or the value is blank /
   * non-numeric. PBI's CSAT measure averages this column across the
   * sessions that pass the visual filter (excluding blanks), so callers
   * should treat `null` as "exclude from average".
   */
  csat: number | null;
}

export function parseSessionDetails(raw: unknown): SessionDetailRow[] {
  const rows = toArray(safeJsonParse(raw));
  logShapeOnce("parseSessionDetails", rows);
  if (rows.length === 0) return [];
  const parsed: (SessionDetailRow & { _index: number })[] = rows.map((r, i) => {
    const sessionId = asString(
      pickField(r, "sessionId", "sessionID", "id", "session", "Session ID"),
    );
    const outcome = asOutcomeOrNull(
      pickField(
        r,
        "outcome",
        "globalOutcome",
        "sessionOutcome",
        "Outcome",
      ),
    );
    // Preserve the raw outcome string in addition to the normalised
    // enum value. PBI's `Successful runs` predicate checks for the
    // literal value "none" — which our `asOutcomeOrNull` normaliser
    // collapses to `null` — so the normalised field alone cannot
    // distinguish a BLANK outcome from an explicit "None" outcome.
    const outcomeRaw = asString(
      pickField(
        r,
        "outcome",
        "globalOutcome",
        "sessionOutcome",
        "Outcome",
      ),
    );
    const engagement = asString(
      pickField(r, "engagement", "Engagement", "engagementState"),
    );
    const startTime = asString(
      pickField(
        r,
        "startTime",
        "startTimeUtc",
        "startTimeUTC",
        "Start Time (UTC)",
        "startTimeUtcIso",
      ),
    );
    const endTime = asString(
      pickField(
        r,
        "endTime",
        "endTimeUtc",
        "endTimeUTC",
        "End Time (UTC)",
        "endTimeUtcIso",
      ),
    );
    // PBI's Session Details M expands the `outcomeReason` JSON property
    // (camelCase) verbatim — it does NOT read a generic `reason`
    // alias. Including `reason` as a fallback here caused the
    // Autonomous "Successful %" to drift below PBI on multi-session
    // runs where the runtime wrote an `error_*` value into a `reason`
    // sibling field while `outcomeReason` itself stayed blank — PBI
    // saw blank (success), we saw the error string (fail). Stick to
    // the two canonical names PBI itself recognises.
    const outcomeReason = asString(
      pickField(r, "outcomeReason", "Outcome Reason"),
    );
    // PBI's `Successful runs` DAX has an explicit override path:
    //   LOWER(TRIM(COALESCE([Implied Success], ""))) = "true"
    // When that field is "true" the conversation counts as successful
    // regardless of any other outcome-reason check. Surface the raw
    // string here so the autonomous Successful% computation can apply
    // the override. Accept both the camelCase runtime alias and the
    // PBI "Implied Success" column name.
    const impliedSuccess = asString(
      pickField(r, "impliedSuccess", "Implied Success", "implied_success"),
    );
    // PBI's Session Details M expands `CSAT` from the same JSON record
    // (Int64). Accept the canonical PBI column name and the camelCase
    // variant the runtime telemetry emits. Coerce to a finite number or
    // null so downstream consumers can short-circuit on "no CSAT".
    const csatRaw = pickField(r, "csat", "CSAT", "csatScore", "csat_score");
    const csatNum =
      csatRaw === null || csatRaw === undefined || csatRaw === ""
        ? NaN
        : Number(csatRaw);
    const csat = Number.isFinite(csatNum) ? csatNum : null;
    return {
      _index: i,
      sessionId,
      outcome,
      outcomeRaw,
      engagement,
      startTime,
      endTime,
      outcomeReason,
      impliedSuccess,
      isLastSessionDetail: false,
      csat,
    };
  });
  // PBI parity: `Is Last Session Detail` in the Session Details M is
  // literally `Position == SessionCount - 1` — the last element of the
  // array, period. NO filter on Outcome/Engagement being populated.
  // Source: Session Details table partition
  // M expression. Using a stricter filter (last-with-outcome-and-
  // engagement) drifted the autonomous Successful% and Avg Duration
  // away from PBI on conversations whose last session-details row had
  // blank Outcome/Engagement — we'd pick an EARLIER row, PBI picks the
  // literal last. Downstream consumers (SummaryTab) already guard on
  // blank start/end times when computing duration so a literal-last
  // row with blank times correctly contributes BLANK to the average
  // (which is what PBI's AVERAGEX does — it skips BLANK rows).
  if (parsed.length > 0) parsed[parsed.length - 1].isLastSessionDetail = true;
  return parsed.map((entry) => {
    const { _index, ...rest } = entry;
    void _index;
    return rest;
  });
}

/**
 * Per-row parse cache for `parseSessionDetails`. Keyed on the row
 * object reference, so the same row passed through multiple aggregators
 * (sidebar `aggregateKpisFromCopilotKpis` AND SummaryTab's autonomous
 * useMemo both walk every row in `transcriptRows`) only pays the JSON
 * parse cost once. Entries auto-release when React Query evicts the
 * underlying rows.
 */
const sessionDetailsRowCache = new WeakMap<object, SessionDetailRow[]>();

/**
 * Memoized variant of `parseSessionDetails`. Behaviour is identical to
 * the plain function on a cache miss; on a hit it returns the same
 * array reference, which is safe because consumers treat the result
 * as read-only. Use this whenever the same row will be parsed by more
 * than one caller in the same render pass.
 */
export function parseSessionDetailsForRow(row: object, raw: unknown): SessionDetailRow[] {
  const cached = sessionDetailsRowCache.get(row);
  if (cached) return cached;
  const parsed = parseSessionDetails(raw);
  sessionDetailsRowCache.set(row, parsed);
  return parsed;
}

export function parseUnrecognizedUtterances(
  raw: unknown,
  ctx: RowContext,
  sessionOutcomes?: Map<string, GlobalOutcome>,
): UnrecognizedUtteranceRow[] {
  const rows = toArray(safeJsonParse(raw));
  // Dev diagnostic: surface the actual key names of the first parsed row
  // so we can confirm field-name parity with the PBI report. Source-of-
  // truth from the PBI Fallback page (Unrecognized Utterances table
  // visual) is the column `Unrecognized Utterances.Unrecognized
  // Utterance` — our key normalizer collapses casing/separators so
  // `unrecognizedUtterance` matches whether the plugin emits the field
  // as "unrecognizedUtterance", "Unrecognized Utterance",
  // "unrecognized_utterance", or "UnrecognizedUtterance".
  logShapeOnce("parseUnrecognizedUtterances", rows);
  return rows.map((r, i) => ({
    utterance: asString(
      pickField(
        r,
        // Canonical PBI source-column name (Unrecognized Utterances
        // entity, "Unrecognized Utterance" property). Highest priority
        // because this is what the Conversation KPI plugin actually
        // ships per the PBI report binding.
        "unrecognizedUtterance",
        // Defensive aliases for plugin-version drift / casing variants.
        "utterance",
        "utteranceText",
        "text",
        "userMessage",
        "userQuery",
        "userInput",
        "userTurn",
        "query",
        "message",
        "prompt",
        "input",
        "content",
      ),
    ),
    sessionId: asString(pickField(r, "sessionId", "sessionID", "id")) || `${ctx.conversationId}-${i}`,
    startTimeUtc: asIsoDate(pickField(r, "startTimeUtc", "startTimeUTC", "startTime", "timestamp", "createdOn")) || ctx.conversationDate,
    usedGenerativeAnswer: asBoolean(pickField(r, "usedGenerativeAnswer", "generativeAnswerUsed", "gaUsed", "triggeredKnowledge")),
    usedAiKnowledge: asBoolean(pickField(r, "usedAiKnowledge", "aiKnowledgeUsed", "knowledgeUsed")),
    status: asString(pickField(r, "status"), "Unhandled"),
    outcome:
      asOutcomeOrNull(pickField(r, "outcome", "globalOutcome")) ??
      (sessionOutcomes
        ? sessionOutcomes.get(
            asString(pickField(r, "sessionId", "sessionID", "id")),
          ) ??
          sessionOutcomes.get(
            asString(
              pickField(r, "sessionId", "sessionID", "id"),
            ).toLowerCase(),
          ) ??
          null
        : null) ??
      "",
    kpiUrl: ctx.kpiUrl,
  } satisfies UnrecognizedUtteranceRow));
}

export function parseUserPrompts(raw: unknown, ctx: RowContext): UserPromptRow[] {
  const rows = toArray(safeJsonParse(raw));
  // Dev-mode diagnostic: log the keys of the first parsed row once so we
  // can confirm the real JSON shape if "User Message" / "Agent Response"
  // ever come back empty.
  logShapeOnce("parseUserPrompts", rows);
  if (!rows.length) return [];

  // The Conversation KPI plugin emits cat_userprompts in one of two shapes:
  //
  // (A) Message-event log — flat array of one entry per turn, distinguished
  //     by a Speaker / role field. Matches what the plugin actually emits
  //     against the cat_copilotkpi table:
  //       [
  //         { "Session ID": "...", "Speaker": "agent", "Message": "Hello..." },
  //         { "Session ID": "...", "Speaker": "user",  "Message": "hi" },
  //         { "Session ID": "...", "Speaker": "agent", "Message": "Sure..." },
  //         ...
  //       ]
  //     We walk the events in order and pair each user turn with the
  //     *next* agent turn in the same session — one row per user prompt,
  //     mirroring the PBI "User Prompts" table.
  //
  // (B) Pre-paired rows — each entry already carries a userMessage +
  //     agentResponse pair. Older fixtures use this shape; keep support.
  const looksLikeEventLog = rows.some((r) => {
    const speaker = asString(
      pickField(r, "speaker", "role", "from", "sender", "actor", "author"),
    ).toLowerCase();
    return (
      speaker === "user" ||
      speaker === "agent" ||
      speaker === "bot" ||
      speaker === "assistant" ||
      speaker === "human" ||
      speaker === "customer"
    );
  });

  if (looksLikeEventLog) {
    return pairUserPromptEvents(rows, ctx);
  }

  // Legacy pre-paired shape — one row already contains both turns.
  return rows.map((r) => ({
    conversationId: ctx.conversationId,
    agent: ctx.agent,
    conversationDate:
      asIsoDate(
        pickField(r, "conversationDate", "timestamp", "createdOn", "dateTime", "date"),
      ) || ctx.conversationDate,
    userMessage: extractMessageText(
      pickField(
        r,
        "userMessage",
        "userText",
        "userQuery",
        "userMsg",
        "user",
        "userInput",
        "userQuestion",
        "question",
        "prompt",
        "query",
        "text",
        "input",
        "message",
      ),
    ),
    agentResponse: extractMessageText(
      pickField(
        r,
        "agentResponse",
        "agentMessage",
        "agentMsg",
        "agent",
        "botMessage",
        "botResponse",
        "botMsg",
        "answer",
        "response",
        "generatedAnswer",
        "reply",
        "output",
        "assistant",
        "assistantMessage",
        "messageResponse",
      ),
    ),
    kpiUrl: ctx.kpiUrl,
  } satisfies UserPromptRow));
}

/**
 * Reduce a flat message-event log (one row per turn, with a Speaker field)
 * into PBI-style user-prompt pairs. Walks the events in order and pairs
 * each user turn with the next agent turn that follows it in the same
 * session. Leading agent greetings and trailing user messages without a
 * reply are preserved as single-sided rows so nothing is silently dropped.
 */
function pairUserPromptEvents(
  events: AnyRecord[],
  ctx: RowContext,
): UserPromptRow[] {
  type Turn = {
    sessionId: string;
    speaker: "user" | "agent" | "other";
    message: string;
    timestamp: string;
  };

  const turns: Turn[] = events.map((evt) => {
    const speakerRaw = asString(
      pickField(evt, "speaker", "role", "from", "sender", "actor", "author"),
    ).toLowerCase();
    let speaker: Turn["speaker"] = "other";
    if (
      speakerRaw === "user" ||
      speakerRaw === "human" ||
      speakerRaw === "customer"
    ) {
      speaker = "user";
    } else if (
      speakerRaw === "agent" ||
      speakerRaw === "bot" ||
      speakerRaw === "assistant" ||
      speakerRaw === "system"
    ) {
      speaker = "agent";
    }
    return {
      sessionId:
        asString(
          pickField(
            evt,
            "sessionId",
            "sessionID",
            "session_id",
            "conversationId",
            "conversationID",
            "id",
          ),
        ) || ctx.conversationId,
      speaker,
      message:
        extractMessageText(
          pickField(evt, "message", "text", "content", "body", "value"),
        ) || extractMessageText(pickField(evt, "attachments")),
      timestamp:
        asIsoDate(
          pickField(
            evt,
            "timestamp",
            "time",
            "createdOn",
            "dateTime",
            "date",
            "conversationDate",
          ),
        ) || ctx.conversationDate,
    };
  });

  const result: UserPromptRow[] = [];

  const emit = (user: Turn, agentResponse: string) => {
    const sid = user.sessionId.trim() || ctx.conversationId;
    result.push({
      conversationId: sid,
      agent: ctx.agent,
      conversationDate: user.timestamp || ctx.conversationDate,
      userMessage: user.message,
      agentResponse,
      kpiUrl: ctx.kpiUrl,
    });
  };

  // PBI "User Prompts" parity: one row per user turn. The agent response is
  // every agent turn that follows it until the next user turn, joined by a
  // blank line. Agent turns before the first user turn (greetings) are not
  // rows of their own.
  let pending: { user: Turn; replies: string[] } | null = null;
  for (const turn of turns) {
    if (turn.speaker === "user") {
      if (pending) emit(pending.user, pending.replies.join("\n\n"));
      pending = { user: turn, replies: [] };
    } else if (turn.speaker === "agent" && pending && turn.message) {
      pending.replies.push(turn.message);
    }
    // speaker === "other" → skip (system/tool events aren't prompts).
  }
  if (pending) emit(pending.user, pending.replies.join("\n\n"));

  return result;
}

export function parseAmbiguousUtterances(raw: unknown, ctx: RowContext): IntentCandidateRow[] {
  const rows = toArray(safeJsonParse(raw));
  // Dev-mode diagnostic: log the keys of the first parsed row once so we
  // can confirm the real JSON shape if the Topic disambiguation pivot
  // collapses every row under "—" (i.e. the title field name we expect
  // doesn't appear in the actual payload).
  logShapeOnce("parseAmbiguousUtterances", rows);

  // PBI semantic-model shape (authoritative — see "Ambiguous Utterances"
  // and "Intent Candidates" M queries in the published .pbit):
  //
  //   cat_ambiguousutterances = [
  //     {
  //       "Session ID": "...",
  //       "Ambiguous Utterance": "I want to discuss about weather…",
  //       "Intent Candidates ID": "...",
  //       "Intent Candidates": [
  //         { "Intent Id": "...", "Intent Score": 0.92, "Title": "Climate change" },
  //         { "Intent Id": "...", "Intent Score": 0.08, "Title": "Weather"        }
  //       ]
  //     },
  //     ...
  //   ]
  //
  // PBI's "Intent Candidates" table is the result of expanding the inner
  // list, so each row carries ONE `Title` (from a single candidate) and
  // the parent's `Ambiguous Utterance` text. The Topic Disambiguation
  // pivot then groups by `Title` (top level) → `Ambiguous Utterance` →
  // `Conversation ID` → `KPI URL`.
  //
  // We mirror that here: fan out one IntentCandidateRow per
  // (utterance × inner intent-candidate). Legacy / mock payloads that
  // already flatten the title onto the parent row are still handled by
  // the fallback branch below so unit-test fixtures keep working.
  const out: IntentCandidateRow[] = [];
  const titleAliases = [
    "title",
    "Title",
    "topicName",
    "topic",
    "topicDisplayName",
    "topicTitle",
    "intentName",
    "intent",
    "intentTitle",
    "intentDisplayName",
    "candidateName",
    "candidateTitle",
    "candidate",
    "matchedIntent",
    "matchedTopic",
    "selectedIntent",
    "selectedTitle",
    "selectedTopic",
    "displayName",
    "name",
  ] as const;
  const utteranceAliases = [
    "Ambiguous Utterance",
    "ambiguousUtterance",
    "utterance",
    "text",
    "userMessage",
    "userQuery",
  ] as const;
  rows.forEach((r, i) => {
    const parentId =
      asString(pickField(r, "intentCandidateId", "intentCandidatesId", "Intent Candidates ID", "id")) ||
      `${ctx.conversationId}-${i}`;
    const ambiguousUtterance = asString(pickField(r, ...utteranceAliases));

    // PBI shape: nested `Intent Candidates` array. Fan out one row per
    // candidate so the Topic Disambiguation pivot's L1 grouping (Title)
    // resolves to a real intent name like "Climate change" instead of
    // collapsing to "—" because no Title lives at the parent level.
    const candidates = pickField(
      r,
      "Intent Candidates",
      "intentCandidates",
      "candidates",
      "topics",
    );
    if (Array.isArray(candidates) && candidates.length > 0) {
      candidates.forEach((c, j) => {
        if (!isObject(c) && typeof c !== "string") return;
        // Some payload variants emit a bare array of strings.
        const titleFromObj = isObject(c)
          ? asString(pickField(c, ...titleAliases), "")
          : "";
        const title =
          titleFromObj || (typeof c === "string" ? c : "") || "—";
        const candidateId = isObject(c)
          ? asString(pickField(c, "intentCandidateId", "intentId", "Intent Id", "id")) ||
            `${parentId}-${j}`
          : `${parentId}-${j}`;
        out.push({
          intentCandidateId: candidateId,
          title,
          ambiguousUtterance,
          conversationId: ctx.conversationId,
          kpiUrl: ctx.kpiUrl,
          conversationDate: ctx.conversationDate,
        } satisfies IntentCandidateRow);
      });
      return;
    }

    // Fallback A: legacy flat shape — title sits at the top level next
    // to a single ambiguousUtterance string.
    const flatTitle = asString(pickField(r, ...titleAliases), "");
    if (flatTitle) {
      out.push({
        intentCandidateId: parentId,
        title: flatTitle,
        ambiguousUtterance,
        conversationId: ctx.conversationId,
        kpiUrl: ctx.kpiUrl,
        conversationDate: ctx.conversationDate,
      } satisfies IntentCandidateRow);
      return;
    }

    // Fallback B: legacy nested-utterances shape — `ambiguousUtterances`
    // is the nested list of strings/records (older mocks). One row per
    // inner utterance, title falls back to "—".
    const legacyUtterances = pickField(
      r,
      "ambiguousUtterances",
      "utterances",
      "ambiguous",
      "ambiguous_utterances",
    );
    if (Array.isArray(legacyUtterances) && legacyUtterances.length > 0) {
      legacyUtterances.forEach((u, j) => {
        const utteranceText =
          typeof u === "string"
            ? u
            : isObject(u)
              ? asString(pickField(u, ...utteranceAliases))
              : "";
        out.push({
          intentCandidateId: `${parentId}-${j}`,
          title: "—",
          ambiguousUtterance: utteranceText,
          conversationId: ctx.conversationId,
          kpiUrl: ctx.kpiUrl,
          conversationDate: ctx.conversationDate,
        } satisfies IntentCandidateRow);
      });
      return;
    }

    // Last resort: emit a single placeholder row so a sparse payload at
    // least surfaces ITS utterance even if no candidate was provided.
    out.push({
      intentCandidateId: parentId,
      title: "—",
      ambiguousUtterance,
      conversationId: ctx.conversationId,
      kpiUrl: ctx.kpiUrl,
      conversationDate: ctx.conversationDate,
    } satisfies IntentCandidateRow);
  });
  return out;
}

export function parseTrackedVariables(raw: unknown, ctx: RowContext): TrackedVariableRow[] {
  // Tracked-variable JSON sometimes arrives double-encoded (a JSON string
  // *inside* a JSON string). Peel one extra layer if the first parse still
  // returns a string starting with '[' or '{'.
  let parsed: unknown = safeJsonParse(raw);
  if (typeof parsed === "string") {
    const t = parsed.trim();
    if (t.startsWith("[") || t.startsWith("{")) {
      const inner = safeJsonParse(parsed);
      if (inner != null) parsed = inner;
    }
  }

  // Dev-mode diagnostic: if `raw` looked non-empty but `parsed` produced
  // nothing useful, surface the raw payload so we can identify the shape.
  logRawOnce("parseTrackedVariables.raw", raw, parsed);

  // Tracked variables come in two common shapes:
  //   1. Array of { name, value } records
  //   2. Single object treated as a name→value map
  if (isObject(parsed) && !Array.isArray(parsed)) {
    // If the object has a recognized envelope (items/value/rows/data/results)
    // we fall through to `toArray` below. Otherwise treat it as a map of
    // name → primitive.
    const hasEnvelope = ["items", "value", "rows", "data", "results"].some(
      (k) => Array.isArray((parsed as AnyRecord)[k]),
    );
    if (!hasEnvelope) {
      const looksLikeMap = Object.values(parsed).every((v) => typeof v !== "object" || v === null);
      if (looksLikeMap) {
        logShapeOnce("parseTrackedVariables[map]", [parsed]);
        return Object.entries(parsed)
          .filter(([name]) => name && name !== "kpiUrl")
          .map(([name, value]) => ({
            conversationId: ctx.conversationId,
            kpiUrl: ctx.kpiUrl,
            name,
            value: asString(value),
          } satisfies TrackedVariableRow));
      }
    }
  }

  const rows = toArray(parsed);
  logShapeOnce("parseTrackedVariables", rows);
  const extracted = rows
    .map((r) => {
      const name = asString(
        pickField(
          r,
          "name",
          "key",
          // Some agents serialize tracked variables as `{ "id": "<name>", "value": "<val>" }`
          // (e.g. `cr8ca_testvariable` / "test value"). Treat `id` as a fallback for the
          // display name so those rows don't render with an empty Name column. We keep
          // `name` / `key` ahead of `id` so conformant payloads still take precedence.
          "id",
          "variableName",
          "varName",
          "trackedVariableName",
          "trackedVariable",
          "variable",
          "displayName",
          "propertyName",
          "parameterName",
          "slotName",
          "label",
        ),
      );
      const value = asString(
        pickField(
          r,
          "value",
          "val",
          "variableValue",
          "trackedVariableValue",
          "currentValue",
          "state",
          "data",
          "content",
        ),
      );
      return {
        conversationId: ctx.conversationId,
        kpiUrl: ctx.kpiUrl,
        name,
        value,
      } satisfies TrackedVariableRow;
    })
    // Drop fully blank rows so an empty `[{}]` payload doesn't pollute the grid.
    .filter((r) => r.name !== "" || r.value !== "");
  if (extracted.length > 0) return extracted;

  // Permissive fallback: when the canonical {name,value} extraction yielded
  // nothing useful but the parsed payload IS a populated object (or array of
  // objects) with primitive-valued keys, treat every key as a variable name
  // and its value as the variable value. This handles agents that serialize
  // tracked variables as a free-form record (e.g. `{ "employeeId": "E123",
  // "region": "NA" }` or `[{ "employeeId": "E123", "region": "NA" }]`) and
  // makes sure the user always sees SOMETHING when the table really has
  // populated payloads.
  const flattened: TrackedVariableRow[] = [];
  const flattenObject = (obj: AnyRecord) => {
    for (const [k, v] of Object.entries(obj)) {
      if (!k || k === "kpiUrl") continue;
      if (v == null) continue;
      if (typeof v === "object") {
        // Stringify nested objects so the user can still see the shape.
        flattened.push({
          conversationId: ctx.conversationId,
          kpiUrl: ctx.kpiUrl,
          name: k,
          value: JSON.stringify(v).slice(0, 200),
        });
        continue;
      }
      flattened.push({
        conversationId: ctx.conversationId,
        kpiUrl: ctx.kpiUrl,
        name: k,
        value: String(v),
      });
    }
  };
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (isObject(item) && !Array.isArray(item)) flattenObject(item as AnyRecord);
    }
  } else if (isObject(parsed) && !Array.isArray(parsed)) {
    flattenObject(parsed as AnyRecord);
  }
  return flattened;
}

// ---------------------------------------------------------------------------
// Tool executions (cat_toolexecutions)
// ---------------------------------------------------------------------------

/**
 * Recognised step-type tokens emitted by the plugin (case-insensitive).
 * Anything else falls through to "Other" so the Tools tab still shows the
 * row in the catch-all bucket.
 */
function asStepType(v: unknown): string {
  const raw = asString(v).trim();
  if (!raw) return "Other";
  const key = raw.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (key === "mcp") return "Mcp";
  if (key === "code") return "Code";
  if (key === "action") return "Action";
  if (key === "reasoning") return "Reasoning";
  if (key === "customprompt" || key === "prompt") return "CustomPrompt";
  if (key === "other") return "Other";
  // Preserve any unexpected label verbatim so the user can still see what
  // the orchestrator emitted (e.g. a future step type) instead of having
  // it silently collapse into "Other".
  return raw;
}

function asExecutionStatus(v: unknown): string {
  const raw = asString(v).trim();
  if (!raw) return "Incomplete";
  const key = raw.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (key === "succeeded" || key === "success" || key === "ok") return "Succeeded";
  if (key === "failed" || key === "failure" || key === "error") return "Failed";
  if (key === "incomplete" || key === "pending" || key === "inprogress") return "Incomplete";
  if (key === "skipped" || key === "skip") return "Skipped";
  return raw;
}

/**
 * Derives a display-friendly tool name from the raw `Component ID`.
 *
 * Component-id shapes:
 *   - "MCP:cr123_agentA.action.MicrosoftDataverse-DataverseMCPServerDeprecated:read_query"
 *   - "P:CaptureContextTool"
 *   - "cr123_agentB.action.Office365Outlook-SendEmail"
 *   - "Code" | "Reasoning"
 *
 * We unwrap the MCP/P prefixes and strip the agent-id envelope so the UI
 * displays the tool name on its own. Returns the raw value for any shape
 * we don't recognise so the user never loses information.
 */
function deriveToolName(componentId: string): string {
  if (!componentId) return "(unknown)";
  let s = componentId;
  // Strip MCP: or P: prefix.
  if (s.startsWith("MCP:")) s = s.slice(4);
  else if (s.startsWith("P:")) s = s.slice(2);
  // Drop the agent-id envelope: anything before ".action." can be elided
  // because every action under the same agent shares the same prefix and
  // it just adds visual noise.
  const actionIdx = s.indexOf(".action.");
  if (actionIdx >= 0) s = s.slice(actionIdx + ".action.".length);
  return s || componentId;
}

/**
 * Parses `cat_toolexecutions` (JSON array of tool-step records, one per
 * orchestrator step) into typed `ToolExecutionRow`s. Pulls conversation
 * context (`conversationId` / `agent` / `conversationDate` / `outcome` /
 * `kpiUrl`) from the supplied `RowContext` so each row carries every
 * column the Tools tab needs without an extra join.
 */
export function parseToolExecutions(raw: unknown, ctx: RowContext): ToolExecutionRow[] {
  const rows = toArray(safeJsonParse(raw));
  logShapeOnce("parseToolExecutions", rows);
  logRawOnce("parseToolExecutions", raw, rows.length ? rows : null);
  return rows.map((r, i) => {
    const componentId = asString(
      pickField(r, "componentId", "ComponentID", "Component ID", "componentID", "tool", "toolName"),
    );
    const sessionId =
      asString(pickField(r, "sessionId", "SessionId", "Session ID")) ||
      `${ctx.conversationId}-${i}`;
    const execTimeRaw = pickField(
      r,
      "executionTimeSeconds",
      "Execution Time Seconds",
      "executionTimeMs",
      "Execution Time Ms",
      "duration",
      "durationSeconds",
    );
    const execTime =
      execTimeRaw == null || execTimeRaw === ""
        ? null
        : Number(execTimeRaw);
    const failureMessage = asString(
      pickField(r, "failureMessage", "Failure Message", "errorMessage", "error"),
      "",
    );
    return {
      sessionId,
      componentId,
      toolName: deriveToolName(componentId),
      stepType: asStepType(pickField(r, "stepType", "Step Type", "type", "kind")),
      executionTimeSeconds:
        execTime != null && Number.isFinite(execTime) ? execTime : null,
      status: asExecutionStatus(
        pickField(r, "status", "executionStatus", "Execution Status", "result"),
      ),
      failureMessage: failureMessage || null,
      conversationId: ctx.conversationId,
      agent: ctx.agent,
      conversationDate: ctx.conversationDate,
      outcome: ctx.globalOutcome ?? "Unengaged",
      kpiUrl: ctx.kpiUrl,
    } satisfies ToolExecutionRow;
  });
}

// ---------------------------------------------------------------------------
// Cat_copilotkpi row → ConversationRow (one ConversationRow per parent row)
// ---------------------------------------------------------------------------

import type { Cat_copilotkpis } from "../../../generated/models/Cat_copilotkpisModel";

export function toConversationRow(
  row: Cat_copilotkpis,
  agentLookup: (id: string | undefined) => string,
  kpiUrl?: string
): ConversationRow {
  const configId = row._cat_copilotconfigurationid_value;
  return {
    conversationId: asString(row.cat_conversationid, row.cat_copilotkpiid),
    agent: agentLookup(configId) || asString(row.cat_copilotconfigurationidname, "Unknown agent"),
    channelId: row.cat_channelid,
    aadObjectId: row.cat_aadobjectid,
    conversationDate: asIsoDate(row.cat_conversationdate),
    globalOutcome: outcomeFromCode(row.cat_globaloutcomecode),
    sessions: asNumber(row.cat_sessions, 1),
    turns: asNumber(row.cat_turns),
    csat: row.cat_csat == null ? undefined : asNumber(row.cat_csat),
    kpiUrl,
  } satisfies ConversationRow;
}
