// Turns conversationtranscript rows into a ConversationDigest. Port of
// prototype/aggregate_agents.py (per-conversation part). Keeps clipped user prompts, not the full history.
import type { Ambiguity, ConversationDigest, Feedback, PathStep, ToolFailure, Turn, Unrecognized } from "../models/AgentAnalysis";

export interface TranscriptRow {
  conversationtranscriptid?: string;
  name?: string;
  conversationstarttime?: string;
  createdon?: string;
  content?: string;
  metadata?: string;
  /** The agent that wrote the transcript; read only for connected agents' transcripts. */
  _bot_conversationtranscriptid_value?: string;
}

type Obj = Record<string, unknown>;
interface Step extends PathStep { id?: string | null }

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

function safeJson(text: string | undefined): Obj {
  if (!text) return {};
  try { return obj(JSON.parse(text)); } catch { return {}; }
}

export const batchId = (r: TranscriptRow) => Number(safeJson(r.metadata).BatchId ?? 0) || 0;
export const conversationKey = (r: TranscriptRow) => `${r.name ?? ""}|${r.conversationstarttime ?? r.createdon ?? ""}`;

function spanToMs(ts: unknown): number | null {
  const m = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(str(ts));
  return m ? Math.round((+m[1] * 3600 + +m[2] * 60 + parseFloat(m[3])) * 1000) : null;
}

function classifyError(msg: unknown): string {
  const s = str(msg);
  const http = /returned (\d{3})|\((\d{3})\)$/.exec(s);
  if (http) return `HTTP ${http[1] ?? http[2]}`;
  const lower = s.toLowerCase();
  const map: [string, string][] = [["licen", "Licence"], ["service plan", "Licence"], ["timeout", "Timeout"], ["timed out", "Timeout"], ["consent", "Consent"], ["unauthori", "Unauthorized"],
    ["forbidden", "Forbidden"], ["not found", "Not found"], ["throttl", "Throttled"], ["cancel", "Cancelled"], ["required", "Missing input"]];
  return map.find(([k]) => lower.includes(k))?.[1] ?? "Other";
}

/** MCP results start with a "Title: …" / "ReferenceId: …" preamble that repeats the message. */
function stripEnvelope(text: string): string {
  let t = text;
  while (/^(Title|ReferenceId):/i.test(t)) {
    const at = t.indexOf("\n");
    if (at < 0) break;
    t = t.slice(at + 1).trimStart();
  }
  return t || text;
}

/** Text kept in full (no length cap), on one line. */
function clip(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function parseMaybe(v: unknown): Obj | null {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Obj;
  const raw = str(v).trim();
  if (!raw.startsWith("{")) return null;
  try { return obj(JSON.parse(raw)); } catch { return null; }
}

/** The readable part of an error: "X failed: Connector returned 403: {error:{message}}" becomes the message. */
export function errorText(raw: unknown): string {
  let t = str(raw).replace(/^[\w .&()-]{1,80} failed: /, "");
  const http = /^Connector returned (\d{3}): ([\s\S]*)$/.exec(t);
  if (http) {
    const body = parseMaybe(http[2]);
    const err = body ? obj(body.error) : {};
    const inner = str(err.message || body?.Message || body?.message);
    t = inner ? `${inner} (${http[1]})` : `Returned ${http[1]}`;
  }
  // Node paths like 'x_Agent.topic.Brief/entry_1/check_2/.../ask_9' bury the reason; keep the topic and last node.
  t = t.replace(/'[^'\s]*\.topic\.([A-Za-z0-9_]+)\/(?:[^'/]+\/)*([^'/]+)'/g, "'$1 > $2'");
  return clip(stripEnvelope(t));
}

const ERROR_TEXT = /^(error executing tool|connector returned\s+[45]\d\d|(error|exception)\s*[:-]|(unauthorized|forbidden)\b)/i;

/**
 * Tools that ran but handed the planner an error still log "Completed". The failure is in the
 * result body: MCP {isError}, connected agents {is_error}, connectors {error} or {statusCode>=400}.
 */
export function hiddenFailure(result: unknown): string | null {
  const body = parseMaybe(result);
  if (!body) {
    // Plain-text results: only an error that leads the text, so answers that mention errors don't count.
    const text = str(result).trim();
    return ERROR_TEXT.test(text) ? clip(text) : null;
  }
  const flag = body.isError ?? body.is_error;
  const flagged = flag === true || str(flag).toLowerCase() === "true";
  const err = body.error && typeof body.error === "object" ? obj(body.error) : null;
  const status = Number(body.statusCode ?? body.status);
  const httpFailed = Number.isFinite(status) && status >= 400;
  if (!flagged && !err && !httpFailed) return null;
  const content = Array.isArray(body.content) ? body.content.map(obj).find((b) => str(b.text)) : undefined;
  const msg = str(err?.message) || str(body.error_message) || str(body.agent_response) || (content ? stripEnvelope(str(content.text)) : "")
    || (typeof body.error === "string" ? body.error : "") || (httpFailed ? `Returned ${status}` : "The tool reported a failure.");
  return clip(httpFailed && !/\(\d{3}\)$/.test(msg) && !msg.startsWith("Returned") ? `${msg} (${status})` : msg);
}

/** Topic schema name from a DialogTracing topicId; null for trigger/component ids that have no readable name. */
function topicOf(id: string): string | null {
  if (id.includes(".topic.")) return id.split(".topic.").pop() || null;
  return !id || id.includes(".") || /bot_?[0-9a-f]{16,}/i.test(id) ? null : id;
}

function planStepName(taskId: unknown, stepType: unknown): [string | null, string] {
  const tid = str(taskId);
  if (tid.startsWith("P:UniversalSearchTool") || stepType === "KnowledgeSource") return ["Knowledge search", "knowledge"];
  if (tid.startsWith("MCP:")) return [tid.slice(tid.lastIndexOf(":") + 1), "mcp"];
  if (tid.includes("InvokeConnectedAgentTaskAction.")) return [tid.split("InvokeConnectedAgentTaskAction.").pop()!, "agent"];
  if (tid.includes(".topic.") || stepType === "CustomTopic") return [tid.split(".topic.").pop()!, "topic"];
  if (tid.includes(".agent.") || stepType === "Agent") return ["Child agent: " + tid.split(".agent.").pop(), "agent"];
  if (tid.startsWith("P:")) return [tid.slice(2).replace(/Tool$/, ""), "tool"];
  if (tid.includes(".action.")) return [tid.split(".action.").pop()!, "action"];
  return [tid || null, "tool"];
}

const SOURCE_TYPES: Record<string, string> = {
  PublicSiteSearchSource: "Public websites", SharePointSearchSource: "SharePoint", BingSearchSource: "Web search",
  DataverseStructuredSearchSource: "Dataverse", GraphConnectorSearchSource: "Graph connector", FileAttachmentComponent: "File attachment",
};

/** "x.topic.Overview_7qqF0IJs" → "Overview", "x.knowledge.PublicSiteSearchSource.0" → "Public websites", dvindexer ids → "Uploaded file". */
export function knowledgeName(id: string): string {
  const k = /\.knowledge\.([A-Za-z]+)/.exec(id)?.[1];
  if (k) return SOURCE_TYPES[k] ?? k.replace(/SearchSource$|Source$/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
  if (/\.component\.dvindexer_/i.test(id)) return "Uploaded file";
  const tail = id.split(/\.(?:topic|component|knowledge)\./).pop() || id;
  return tail.replace(/_[A-Za-z0-9]{12,}$/, "").replace(/_/g, " ") || id;
}

/** Agentic knowledge calls return "[N results]" then Title/URL blocks: hit count and the sites or files found. */
function searchResult(result: unknown): { hits: number; sources: string[]; refs: string[] } | null {
  const text = str(result);
  const m = /^\s*\[(\d+) results?\]/.exec(text);
  if (!m) return null;
  const sources = new Set<string>(), refs = new Set<string>();
  for (const u of text.matchAll(/^URL:\s*(\S+)/gm)) {
    try { sources.add(new URL(u[1]).hostname.replace(/^www\./, "")); } catch { /* not a URL */ }
    refs.add(u[1].replace(/[?#].*$/, ""));
  }
  for (const t of text.matchAll(/^Title:\s*(.+)$/gm)) {
    const title = t[1].trim();
    if (!sources.size) sources.add(title);
    if (/^https?:\/\//i.test(title)) refs.add(title.replace(/[?#].*$/, ""));
    else if (/\.\w{2,5}$/.test(title)) refs.add(title);
  }
  return { hits: Number(m[1]), sources: [...sources], refs: [...refs] };
}

function markStep(steps: Step[], callId: string | null, name: string, status: string, ms: number | null) {
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s.status === "started" && ((callId && s.id === callId) || (!callId && s.name === name))) {
      s.status = status;
      s.ms = ms;
      return;
    }
  }
  steps.push({ name, id: callId, status, ms, kind: null });
}

function actTs(a: Obj): number {
  if (a.timestampMs) return Number(a.timestampMs);
  const t = a.timestamp;
  if (typeof t === "number") return t * 1000;
  if (typeof t === "string" && t) {
    const d = Date.parse(t);
    if (!Number.isNaN(d)) return d;
    const n = Number(t);
    return Number.isNaN(n) ? 0 : n * 1000;
  }
  return 0;
}

const MAX_TURNS = 60;
const MAX_CALLS = 60;
const MAX_REFS = 40;
const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

const short = (text: string) =>
  text.replace(/<[a-z/][^>]*>/gi, " ").replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]).replace(/\s+/g, " ").trim();

/** A rated reply in full, keeping line breaks so it can be read as written. */
const long = (text: string) =>
  text.replace(/<br\s*\/?>/gi, "\n").replace(/<[a-z/][^>]*>/gi, " ").replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m])
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/** The card Copilot Studio sends to sign the person in; it asks for nothing they see as a reply. */
const SIGN_IN_CARD = "application/vnd.microsoft.card.oauth";

/** Text of a message; card submits and cards without text get a placeholder in parentheses. A sign-in card has none. */
function messageText(a: Obj, full = false): string {
  const t = (full ? long : short)(str(a.text));
  if (t) return t;
  // Customer-conversation agents log a sub-agent handoff or voice-session sync as a textless message with
  // `value.deltaTranscripts`. It's orchestration state, not something the person said.
  if (Array.isArray(obj(a.value).deltaTranscripts)) return "";
  if (a.value && typeof a.value === "object") return "(card response)";
  const cards = Array.isArray(a.attachments) ? a.attachments.map(obj).filter((c) => str(c.contentType) !== SIGN_IN_CARD) : [];
  return cards.length ? "(card)" : "";
}

/** System topics that catch what no other topic recognized. */
const FALLBACK: Record<string, Unrecognized> = { fallback: "Fallback", conversationalboosting: "Generative answers" };
/** The "did you mean" system topic, by the name the test pane's DialogTracing gives it. */
const MULTIPLE_TOPICS = "MultipleTopicsMatched";
/** The option "None of these" in the "did you mean" lists. */
const NO_TOPIC = "NoTopic";

/** The JSON array in a variable's text value ("[...]"), else empty. */
function parseList(v: unknown): Obj[] {
  const raw = str(v).trim();
  if (!raw.startsWith("[")) return [];
  try { const list = JSON.parse(raw); return Array.isArray(list) ? list.map(obj) : []; } catch { return []; }
}

function feedbackOf(v: Obj): { reaction: Feedback["reaction"]; comment: string } | null {
  if (str(v.actionName) !== "feedback") return null;
  const a = obj(v.actionValue);
  const reaction = str(a.reaction).toLowerCase();
  if (reaction !== "like" && reaction !== "dislike") return null;
  const f = parseMaybe(a.feedback);
  const comment = short(str(f ? f.feedbackText : a.feedback));
  return { reaction, comment };
}

const num = (v: unknown) => (typeof v === "number" ? v : v == null || v === "" ? null : Number(v));

/** Milliseconds between `from` and `to` covered by at least one span; spans still open run to `to`. */
function covered(spans: [number, number][], open: Iterable<number>, from: number, to: number): number {
  const all = [...spans, ...[...open].map((s): [number, number] => [s, to])]
    .map(([s, e]): [number, number] => [Math.max(s, from), Math.min(e, to)]).filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  let total = 0, end = -Infinity;
  for (const [s, e] of all) {
    if (e <= end) continue;
    total += e - Math.max(s, end);
    end = e;
  }
  return total;
}
const round = (v: number | null) => (v == null || Number.isNaN(v) ? null : Math.round(v));

/** Builds one digest from all rows (BatchId splits) of a conversation. */
export function parseConversation(parts: TranscriptRow[], agent: string): ConversationDigest {
  parts = [...parts].sort((a, b) => batchId(a) - batchId(b));
  const first = parts[0];
  const start = first.conversationstarttime ?? first.createdon ?? "";
  let acts: Obj[] = [];
  for (const p of parts) {
    const list = safeJson(p.content).activities;
    if (Array.isArray(list)) acts = acts.concat(list.map(obj));
  }
  acts.sort((a, b) => actTs(a) - actTs(b));

  let userN = 0, botN = 0, hadFail = false, hadConsent = false, lastUserTs: number | null = null;
  /** When the person last sent a message; a step that asked them something ran its call after this. */
  let answeredAt: number | null = null;
  let engine = "classic", dur: number | null = null, events = 0, noise = 0;
  let design = false, channel: string | null = null;
  const topics = new Set<string>(), steps: Step[] = [], fails: ToolFailure[] = [], lat: number[] = [], consent = new Set<string>();
  const callNames = new Map<string, string>();
  // Step id -> name, the message it answers, and whether it's a topic (failures are named after it, with no path entry).
  const planSteps = new Map<string, [string, unknown, boolean]>();
  const connectedStart = new Map<string, number>();
  let connectedConversation: string | null = null;
  const failedSteps: { tool: string; rids: unknown[] }[] = [];
  const traceErrors: { code: string; message: string; rid: unknown; last: string | null }[] = [];
  const knowledge = { answered: 0, missed: 0, cited: [] as string[], failed: [] as string[] };
  const calls = new Set<string>(), refs = new Set<string>();
  const addRefs = (list: string[]) => { for (const r of list) if (refs.size < MAX_REFS) refs.add(r); };
  const turns: Turn[] = [], feedback: Feedback[] = [], choices = new Map<Turn, string[]>();
  const replies = new Map<string, { text: string; prompt: string }>();
  let lastReply: { text: string; prompt: string } | null = null;
  let session = { type: null as string | null, outcome: null as string | null, reason: null as string | null, turns: null as number | null };
  let lastOutcome: string | null = null, escalated = false, csat: number | null = null;
  /** The person who chatted: their Entra (AAD) object id only, never a name. Anonymous channels have none. */
  let user: string | null = null;
  // Wall-clock spans of the steps in the current turn, so a reply's wait splits into step time and the agent's own time.
  const open = new Map<string, number>();
  let spans: [number, number][] = [];
  const endSpan = (key: string, ts: number, ms: number | null) => {
    const began = open.get(key) ?? (ms != null && ts ? ts - ms : null);
    open.delete(key);
    if (began != null && ts) spans.push([began, ts]);
  };
  // The turn in progress. Past MAX_TURNS it isn't kept in `turns`, so later replies and failures can't change a kept turn.
  let current: Turn | undefined;
  const cur = (): Turn | undefined => current;
  const startTurn = (turn: Turn) => {
    if (turns.length < MAX_TURNS) turns.push(turn);
    current = turn;
  };
  // "Did you mean": the turn whose message matched several topics, and the person's next message, which answers it.
  let asked: Turn | undefined, answering: Turn | undefined;
  const picks = new Map<Turn, string>();
  /** Per-message view of a topic: which topic answered, and whether it was a fallback. */
  const noteTopic = (t: string) => {
    if (/^escalate$/i.test(t)) escalated = true;
    const turn = cur();
    if (!turn) return;
    const fb = FALLBACK[t.toLowerCase()];
    // Answering "did you mean": the disambiguation topic resumes to read the pick, and "None of these" goes to the
    // fallback. Neither is a new question or an unrecognized message; only the topic picked counts.
    if (turn === answering) {
      if (!fb && t !== MULTIPLE_TOPICS) turn.topic ??= t;
      return;
    }
    turn.topic ??= t;
    if (fb) turn.unrecognized ??= fb;
  };
  const addTopic = (t: string) => {
    noteTopic(t);
    if (!topics.has(t)) steps.push({ name: "Topic: " + t, status: "topic", ms: null, kind: null });
    topics.add(t);
  };

  for (const act of acts) {
    events++;
    const failsBefore = fails.length + failedSteps.length + traceErrors.length;
    const kind = str(act.valueType || act.name || act.type);
    const v = obj(act.value);
    const ts = actTs(act);
    if (act.channelId) channel = channel ?? str(act.channelId);

    if (act.type === "message") {
      if (obj(act.from).role === 1) {
        if (!user && obj(act.from).aadObjectId) user = str(obj(act.from).aadObjectId);
        // An empty message isn't something the person said: Teams sends one to resume their request after signing them
        // in silently. The request, its steps and its reply stay in the current turn.
        if (!messageText(act)) continue;
        userN++;
        lastUserTs = ts;
        answeredAt = ts;
        open.clear();
        spans = [];
        const turn: Turn = { text: messageText(act), ms: null, topic: null };
        // The message right after "did you mean" is the pick; the one after that starts afresh.
        answering = asked && !answering ? turn : undefined;
        if (!answering) asked = undefined;
        startTurn(turn);
      } else if (messageText(act)) {
        // Skips the empty placeholder some agents send before the real answer.
        botN++;
        const turn = cur();
        if (lastUserTs) {
          lat.push(ts - lastUserTs);
          if (turn && turn.ms == null) {
            turn.ms = Math.round(ts - lastUserTs);
            if (engine !== "classic" && ts) turn.stepMs = Math.round(covered(spans, open.values(), lastUserTs, ts));
          }
          lastUserTs = null;
        }
        const reply = { text: messageText(act, true) || "(no text)", prompt: turn?.text ?? "" };
        if (turn && turn.reply == null) turn.reply = messageText(act) || "(no text)";
        if (act.id) replies.set(str(act.id), reply);
        if (act.timestampMs) replies.set(str(act.timestampMs), reply);
        lastReply = reply;
      }
    } else if (kind === "message/submitAction") {
      const f = feedbackOf(v);
      if (f) {
        const r = replies.get(str(act.replyToId)) ?? lastReply;
        feedback.push({ ...f, reply: r?.text ?? "", prompt: r?.prompt ?? "" });
      }
    } else if (kind === "CSATSurveyResponse") {
      const r = num(v.rating ?? v.response);
      if (r != null && !Number.isNaN(r)) csat = r;
    } else if (kind === "UnknownIntent") {
      const turn = cur();
      if (turn) turn.unrecognized = "Unknown intent";
      else if (str(v.userQuery)) startTurn({ text: short(str(v.userQuery)), ms: null, topic: null, unrecognized: "Unknown intent" });
    } else if (kind === "VariableAssignment") {
      // "Did you mean" is read only from the variables the Multiple Topics Matched topic sets, which every channel logs.
      const id = str(v.id).toLowerCase();
      const turn = cur();
      if (id === "topic.intentoptions" && turn && turn !== answering) {
        const names = parseList(v.newValue).filter((o) => str(o.TopicId) !== NO_TOPIC).map((o) => short(str(o.DisplayName))).filter(Boolean);
        if (names.length) {
          addTopic(MULTIPLE_TOPICS);
          turn.ambiguous = true;
          asked = turn;
          choices.set(turn, names);
        }
      } else if (id === "system.recognizer.selectedintent" && asked) {
        const name = short(str(obj(parseMaybe(v.newValue)).DisplayName));
        if (name) picks.set(asked, name);
        asked = undefined;
      }
    } else if (kind === "IntentRecognition") {
      const title = str(v.intentTitle);
      if (title) noteTopic(title);
    } else if (kind === "EscalationRequested" || kind === "HandOff") {
      escalated = true;
    } else if (kind === "ConversationInfo") {
      design = design || !!v.isDesignMode;
      lastOutcome = v.lastSessionOutcome ? str(v.lastSessionOutcome) : lastOutcome;
    } else if (kind === "SessionInfo") {
      const s = Date.parse(str(v.startTimeUtc)), e = Date.parse(str(v.endTimeUtc));
      if (!Number.isNaN(s) && !Number.isNaN(e)) dur = (e - s) / 1000;
      session = { type: v.type ? str(v.type) : null, outcome: v.outcome ? str(v.outcome) : null, reason: v.outcomeReason ? str(v.outcomeReason) : null, turns: num(v.turnCount) };
    } else if (kind === "ToolCallTrace" && Object.keys(v).every((k) => k === "status")) {
      noise++;
    } else if (kind === "ThinkingTrace") {
      noise++;
      engine = "agentic";
    } else if (kind.startsWith("ToolCallTrace:")) {
      engine = "agentic";
      const state = kind.split(":")[1];
      const cid = v.toolCallId ? str(v.toolCallId) : null;
      // durationMs can be a few milliseconds for a call that took seconds; the Started→Completed gap is what users waited.
      const began = cid && state !== "Started" ? open.get("tc:" + cid) : undefined;
      if (cid && state === "Started") { if (ts) open.set("tc:" + cid, ts); }
      else if (cid && (state === "Completed" || state === "Failed")) endSpan("tc:" + cid, ts, num(v.durationMs));
      let tname = str(v.toolDisplayName || v.toolName) || "?";
      if (state === "Started" && cid) callNames.set(cid, tname);
      else if (cid && callNames.has(cid)) tname = callNames.get(cid)!;
      if (v.toolKind === "knowledge") tname = "Knowledge search";
      const ms = began != null && ts ? ts - began : num(v.durationMs);
      const raw = str(v.toolName);
      const search = /^knowledge_?search/i.test(raw) || v.toolKind === "knowledge" || v.toolKind === "search";
      if (raw && raw !== "skill" && !search && calls.size < MAX_CALLS) {
        const shown = str(v.toolDisplayName);
        calls.add(shown && shown !== raw ? `${raw}|${shown}` : raw);
      }
      if (str(v.toolName) === "skill") {
        // Skill loads log Started or Completed for a call, rarely both; either means it loaded.
        tname = str(obj(v.filledParameters).skill || v.toolDisplayName) || "skill";
        if (calls.size < MAX_CALLS) calls.add(tname);
        const known = cid ? steps.find((s) => s.id === cid) : undefined;
        if (state === "Failed") {
          const message = errorText(v.errorMessage || v.status);
          fails.push({ tool: tname, error: classifyError(v.errorMessage || v.status), message });
          hadFail = true;
          if (known) known.status = "failed";
          else steps.push({ name: tname, id: cid, status: "failed", ms, kind: "skill" });
        } else if (known) known.ms = ms ?? known.ms;
        else steps.push({ name: tname, id: cid, status: "completed", ms, kind: "skill" });
      } else if (state === "Started") steps.push({ name: tname, id: cid, status: "started", ms: null, kind: v.toolKind ? str(v.toolKind) : null });
      else if (state === "Completed") {
        const found = search ? searchResult(v.result) : null;
        if (found) {
          if (found.hits) knowledge.answered++;
          else { knowledge.missed++; const t = cur(); if (t) t.noAnswer = true; }
          knowledge.cited.push(...found.sources);
          // Web search results aren't the agent's own sources.
          if (!/web/i.test(raw)) addRefs(found.refs);
        }
        const hidden = search ? null : hiddenFailure(v.result);
        if (hidden) {
          fails.push({ tool: tname, error: classifyError(hidden), message: hidden, hidden: true });
          hadFail = true;
        }
        markStep(steps, cid, tname, hidden ? "failed" : "completed", ms);
      } else if (state === "Failed") {
        const message = errorText(v.errorMessage || v.status);
        fails.push({ tool: tname, error: classifyError(v.errorMessage || v.status), message });
        markStep(steps, cid, tname, "failed", ms);
        hadFail = true;
      }
    } else if (kind === "turn.awaitConsent") {
      hadConsent = true;
      for (const c of Array.isArray(v.connectors) ? v.connectors : []) consent.add(str(obj(c).name));
    } else if (kind === "DialogTracing") {
      for (const ac of Array.isArray(v.actions) ? v.actions.map(obj) : []) {
        const topic = topicOf(str(ac.topicId));
        if (topic) addTopic(topic);
      }
    } else if (kind === "DynamicPlanReceived") {
      engine = "generative";
    } else if (kind === "DynamicPlanStepTriggered") {
      if (engine === "classic") engine = "generative";
      const [sname, skind] = planStepName(v.taskDialogId, v.type);
      const tid = str(v.taskDialogId);
      if (tid && skind !== "topic" && skind !== "knowledge" && calls.size < MAX_CALLS) calls.add(tid.startsWith("MCP:") ? tid.split(":")[1] : tid);
      const sid = str(v.stepId);
      if (sid && ts) open.set("plan:" + sid, ts);
      if (skind === "topic" && sname) {
        addTopic(sname);
        if (sid) planSteps.set(sid, ["Topic: " + sname, act.replyToId, true]);
      } else if (sname) {
        const t = cur();
        if (t) t.topic ??= sname;
        steps.push({ name: sname, id: "plan:" + sid, status: "started", ms: null, kind: skind });
        planSteps.set(sid, [sname, act.replyToId, false]);
      }
    } else if (kind === "DynamicPlanStepFinished") {
      const sid = str(v.stepId);
      const began = sid ? open.get("plan:" + sid) : undefined;
      const st = v.state;
      const failed = (typeof st === "number" && st >= 2) || (typeof st === "string" && /fail|error|exception|cancel/i.test(st));
      // Many Finished events carry no executionTime; the time since Triggered is the step's duration then.
      let ms = spanToMs(v.executionTime) ?? (began != null && ts ? ts - began : null);
      // A step that stopped to ask the person something logs 00:00:00 or nothing; its call ran after their answer.
      if (!ms && began == null && planSteps.get(sid)?.[2] === false && answeredAt != null && ts) ms = ts - answeredAt;
      // A failed step logs 00:00:00 however long it ran (often it sat waiting on the person), so its time is unknown.
      else if (ms === 0 && failed) ms = null;
      if (sid) endSpan("plan:" + sid, ts, ms);
      let hit = planSteps.get(sid);
      // Some transcripts log only the Finished event; its taskDialogId still names the step.
      if (!hit && v.taskDialogId) {
        const [sname, skind] = planStepName(v.taskDialogId, v.type);
        if (sname && skind === "topic") hit = ["Topic: " + sname, act.replyToId, true];
        else if (sname) {
          steps.push({ name: sname, id: "plan:" + sid, status: "started", ms: null, kind: skind });
          hit = [sname, act.replyToId, false];
        }
      }
      if (hit) {
        planSteps.delete(sid);
        const [sname, rid, isTopic] = hit;
        // The error trace answers the same message as the Finished event, which can differ from the Triggered one (card submits).
        if (failed) { failedSteps.push({ tool: sname, rids: [act.replyToId, rid].filter(Boolean) }); hadFail = true; }
        if (!isTopic) markStep(steps, "plan:" + sid, sname, failed ? "failed" : "completed", ms);
      }
    } else if (kind === "ConnectedAgentInitializeTraceData") {
      // The connected agent's own transcript is named "{conversationId}_…"; the service reads it from there.
      connectedConversation ??= str(v.conversationId) || null;
      const child = str(v.botSchemaName);
      if (child && ts) open.set("ca:" + child, ts);
      // Generative agents already logged this call as a plan step, and the agentic orchestrator as a tool call with the same id.
      const pid = str(v.planStepId);
      if (child && !planSteps.has(pid) && !callNames.has(pid)) {
        steps.push({ name: child, id: "ca:" + child, status: "started", ms: null, kind: "agent" });
        connectedStart.set(child, ts);
        if (calls.size < MAX_CALLS) calls.add(child);
      }
    } else if (kind === "ConnectedAgentCompletedTraceData") {
      const child = str(v.connectedAgentBotSchemaName);
      endSpan("ca:" + child, ts, null);
      const began = connectedStart.get(child);
      if (began != null) {
        connectedStart.delete(child);
        markStep(steps, "ca:" + child, child, "completed", ts && began ? ts - began : null);
      }
    } else if (kind === "KnowledgeTraceData") {
      const failedTypes = Array.isArray(v.failedKnowledgeSourcesTypes) ? v.failedKnowledgeSourcesTypes.map(str).filter(Boolean) : [];
      for (const f of failedTypes) knowledge.failed.push(SOURCE_TYPES[f] ?? f);
      if (v.isKnowledgeSearched) {
        const cited = Array.isArray(v.citedKnowledgeSources) ? v.citedKnowledgeSources.map(str).filter(Boolean) : [];
        if (str(v.completionState) === "Answered") knowledge.answered++;
        else { knowledge.missed++; const t = cur(); if (t) t.noAnswer = true; }
        for (const name of new Set(cited.map(knowledgeName))) knowledge.cited.push(name);
        addRefs(cited);
      }
    } else if (kind === "ErrorTraceData") {
      // Authoring errors name the topic node that broke, e.g. "...at 'x_Agent.topic.GuidedSupportBrief/entry/...'".
      const inTopic = /\.topic\.([A-Za-z0-9_]+)/.exec(str(v.errorMessage))?.[1];
      // Blame the last step only if it's still running or already failed; after a step that completed, the agent itself failed.
      const lastStep = [...steps].reverse().find((s) => s.kind);
      const last = inTopic ? `Topic: ${inTopic}` : lastStep && lastStep.status !== "completed" ? lastStep.name : null;
      traceErrors.push({ code: str(v.errorCode) || "Error", message: errorText(v.errorMessage), rid: act.replyToId, last });
      hadFail = true;
    }
    const turn = cur();
    if (turn && fails.length + failedSteps.length + traceErrors.length > failsBefore) turn.failed = true;
  }

  for (const fs of failedSteps) {
    const i = traceErrors.findIndex((e) => e.rid && fs.rids.includes(e.rid));
    const hit = i >= 0 ? traceErrors.splice(i, 1)[0] : null;
    fails.push({ tool: fs.tool, error: hit?.code ?? "Step failed", message: hit?.message || undefined });
  }
  for (const e of traceErrors) fails.push({ tool: e.last ?? "Agent", error: e.code, message: e.message || undefined });

  session.outcome ??= lastOutcome;
  if (session.outcome === "Escalated" || session.outcome === "HandOff") escalated = true;
  const ambiguous: Ambiguity[] = turns.flatMap((t) =>
    t.ambiguous ? [{ utterance: t.text, options: choices.get(t) ?? [], picked: picks.get(t) ?? null }] : []);

  return {
    agent,
    // One conversation id can span several sessions (separate transcripts), so key by the transcript record.
    id: str(first.conversationtranscriptid) || str(first.name),
    transcriptName: str(first.name),
    start,
    engine,
    channel,
    design,
    userMsgs: userN,
    botMsgs: botN,
    toolFailure: hadFail,
    consent: hadConsent,
    failures: fails,
    consentConnectors: [...consent].sort(),
    calls: [...calls],
    path: steps.slice(0, 40).map(({ name, status, ms, kind }) => ({ name, status, ms: round(ms), kind: kind ?? null })),
    topics: [...topics].sort(),
    replyMs: lat.map((x) => Math.round(x)),
    knowledge: { ...knowledge, refs: [...refs] },
    ...(connectedConversation ? { connectedConversation } : {}),
    turns,
    session,
    escalated,
    feedback,
    csat,
    ambiguous,
    durationSec: round(dur),
    events,
    noise,
    // Voice calls put the call's id (the start of the conversation name) in aadObjectId; that isn't a person.
    user: user && str(first.name).toLowerCase().startsWith(user.toLowerCase()) ? null : user,
  };
}
