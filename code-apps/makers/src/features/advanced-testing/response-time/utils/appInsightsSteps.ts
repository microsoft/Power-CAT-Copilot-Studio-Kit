/**
 * Times a run's execution flow with Copilot Studio's Application Insights telemetry, for runs whose agent time comes from
 * Application Insights. The window starts where the Response Analyzer | Enrich Agent Time (Child) flow's query measures
 * from, the last BotMessageReceived, and runs to the last BotMessageSend within 5 minutes, so the flow shows the whole
 * turn, the same window as the stored response time.
 *
 * The cards are the conversation transcript's, the same as Agent Debugger's (withAppInsightsTimes): Application Insights
 * only gives the times of the steps it logs — topics and tools (TopicStart / TopicEnd) and MCP server calls (dependencies).
 * It doesn't log the orchestrator's plan, knowledge searches, connected agents or reasoning, which keep the transcript's
 * times. The events arrive within minutes but the transcript only about 30 minutes after the conversation; until then the
 * flow is what Application Insights logs alone (topics, tools, connector, MCP and flow calls, generative answers, errors).
 */
import type { RunEvent, RunStep, RunSteps } from "../models/types";
import { classifyStep, stepName } from "./stepClassification";
import { REPLY_WINDOW_MS } from "./transcriptSteps";

/** Calls of the same connector operation this close together are one step ("3 calls"). */
const GROUP_GAP_MS = 1000;
/** GenerativeAnswers and OnErrorLog can be logged just after the reply they belong to. */
const AFTER_REPLY_TOLERANCE_MS = 5_000;
const MAX_SOURCES_SHOWN = 3;

/** Thrown when Application Insights answers with an error or something that isn't a query result. */
export class AppInsightsQueryError extends Error {
  constructor(detail?: string) {
    super(detail ? `Application Insights returned an error: ${detail}` : "The Application Insights response couldn't be read.");
    this.name = "AppInsightsQueryError";
  }
}

/**
 * Every topic, dependency and custom event of the conversation around the prompt (10 minutes before to 1 hour after,
 * as the agent-time query). `conversationId` and `startedOn` must already be validated (they're put into the query).
 */
export function runStepsKql(conversationId: string, startedOn: string): string {
  return [
    `let sent = todatetime("${startedOn}");`,
    "union customEvents, dependencies",
    "| where timestamp between ((sent - 10m) .. (sent + 1h))",
    `| where tostring(customDimensions.conversationId) == "${conversationId}"`,
    "| project timestamp, itemType, name, type, target, duration, success = tostring(success), dims = tostring(customDimensions)",
    "| order by timestamp asc",
    "| take 2000",
  ].join("\n");
}

interface AiEvent {
  t: number;
  itemType: string;
  name: string;
  type: string;
  target: string;
  durationMs: number;
  failed: boolean;
  dims: Record<string, unknown>;
}

const text = (v: unknown) => (typeof v === "string" ? v : "");

/** "2026-11-23T14:07:36.0827895Z" → milliseconds (fractions beyond milliseconds are dropped). */
function timeOf(value: unknown): number {
  return typeof value === "string" ? Date.parse(value.replace(/(\.\d{3})\d+/, "$1")) : NaN;
}

function parseDims(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") return value as Record<string, unknown>;
  if (typeof value !== "string" || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

interface QueryTable { columns?: { name?: string }[]; rows?: unknown[][] }

/** Events of the query result (cat_AppInsightsResponse) in time order. */
function readEvents(response: unknown): AiEvent[] {
  let body: { tables?: QueryTable[]; error?: { message?: string; code?: string } };
  try {
    body = (typeof response === "string" ? JSON.parse(response) : response) as typeof body;
  } catch {
    throw new AppInsightsQueryError();
  }
  if (body?.error) throw new AppInsightsQueryError(body.error.message || body.error.code || "unknown error");
  const table = body?.tables?.[0];
  if (!table || !Array.isArray(table.rows)) throw new AppInsightsQueryError();
  const col = new Map((table.columns ?? []).map((c, i) => [c.name ?? "", i]));
  const cell = (row: unknown[], name: string) => row[col.get(name) ?? -1];
  return table.rows
    .map((row): AiEvent => ({
      t: timeOf(cell(row, "timestamp")),
      itemType: text(cell(row, "itemType")),
      name: text(cell(row, "name")),
      type: text(cell(row, "type")),
      target: text(cell(row, "target")),
      durationMs: Math.max(0, Number(cell(row, "duration")) || 0),
      failed: String(cell(row, "success")).toLowerCase() === "false",
      dims: parseDims(cell(row, "dims")),
    }))
    .filter((e) => Number.isFinite(e.t))
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.t - b.e.t || a.i - b.i)
    .map((x) => x.e);
}

const isCustomEvent = (e: AiEvent, name: string) => e.itemType === "customEvent" && e.name === name;
const spaced = (s: string) => s.replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim();

/** How a dependency appears in the flow: MCP server, connection check, connector action or flow. */
function classifyDependency(e: AiEvent): Pick<RunStep, "name" | "typeLabel" | "kind"> {
  const operation = e.target.split("/").pop() ?? "";
  const connector = e.name || e.target || "Dependency";
  if (e.type === "CloudFlow") return { name: connector, typeLabel: "Flow", kind: "action" };
  if (e.type !== "Connector") return { name: connector, typeLabel: e.type || "Dependency", kind: "other" };
  if (/^mcp_/i.test(operation)) return { name: `${connector} - ${spaced(operation.slice(4))}`, typeLabel: "MCP server", kind: "tool" };
  if (/mcp/i.test(operation)) return { name: connector, typeLabel: "MCP server", kind: "tool" };
  if (/test(connection)?$/i.test(operation)) return { name: connector, typeLabel: "Connection check", kind: "setup" };
  return { name: operation ? `${connector} — ${operation}` : connector, typeLabel: "Connector Action", kind: "action" };
}

/** Connector, MCP and flow calls; calls of the same operation close together are one step. */
function dependencySteps(events: AiEvent[], start: number, end: number): RunStep[] {
  const groups: { key: string; from: number; to: number; calls: number; failed: boolean; first: AiEvent }[] = [];
  for (const e of events) {
    if (e.itemType !== "dependency" || e.t < start || e.t > end) continue;
    const key = `${e.type}|${e.name}|${e.target}`;
    const last = groups[groups.length - 1];
    if (last?.key === key && e.t <= last.to + GROUP_GAP_MS) {
      last.to = Math.max(last.to, e.t + e.durationMs);
      last.calls += 1;
      last.failed ||= e.failed;
    } else {
      groups.push({ key, from: e.t, to: e.t + e.durationMs, calls: 1, failed: e.failed, first: e });
    }
  }
  return groups.map((g, i) => ({
    id: `dependency-${i}`,
    ...classifyDependency(g.first),
    startMs: g.from - start,
    durationMs: Math.max(0, Math.min(g.to, end) - g.from),
    depth: 0,
    finished: g.to <= end,
    failed: g.failed,
    detail: g.calls > 1 ? `${g.calls} calls` : undefined,
  }));
}

/**
 * Topics and tools started for the prompt (TopicStart → its TopicEnd), clipped at the reply. TopicStart also marks tools
 * (".action." schema names), typed as Agent Debugger types them; topics are named by TopicAction's display name. The
 * system root dialog (a name without a schema prefix) isn't a step. A topic without an end is waiting for the user, so it
 * runs until the reply; a tool has no end event, so it runs until the next topic or tool starts (nestInTopics shortens it
 * to its own calls).
 */
function topicSteps(events: AiEvent[], start: number, end: number): RunStep[] {
  const displayNames = new Map<string, string>();
  for (const e of events) {
    if (isCustomEvent(e, "TopicAction") && text(e.dims.TopicId) && text(e.dims.TopicName)) displayNames.set(text(e.dims.TopicId), text(e.dims.TopicName));
  }
  return events.flatMap((e, i): RunStep[] => {
    const schema = text(e.dims.TopicName);
    if (!isCustomEvent(e, "TopicStart") || e.t < start || e.t > end || !schema.includes(".")) return [];
    const ended = events.find((x) => x.t >= e.t && isCustomEvent(x, "TopicEnd") && text(x.dims.TopicName) === schema);
    const type = classifyStep(schema);
    const next = events.find((x) => x.t > e.t && isCustomEvent(x, "TopicStart") && text(x.dims.TopicName).includes("."));
    const to = ended ? Math.min(ended.t, end) : type.kind === "topic" || !next ? end : Math.min(next.t, end);
    return [{
      id: `topic-${i}`,
      name: displayNames.get(schema) ?? stepName(schema),
      ...type,
      startMs: e.t - start, durationMs: Math.max(0, to - e.t), depth: 0,
      finished: Boolean(ended && ended.t <= end), failed: false,
      component: schema,
    }];
  });
}

/** "en.wikipedia.org, britannica.com +2 more" from the comma-separated source URLs. */
function sourcesText(sources: string): string | undefined {
  const hosts = [...new Set(sources.split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
    try {
      return new URL(s).hostname.replace(/^www\./, "");
    } catch {
      return s;
    }
  }))];
  if (hosts.length === 0) return undefined;
  const more = hosts.length - MAX_SOURCES_SHOWN;
  return `${hosts.slice(0, MAX_SOURCES_SHOWN).join(", ")}${more > 0 ? ` +${more} more` : ""}`;
}

/**
 * Generative answers: from the topic's SearchAndSummarizeContent action (logged when it starts and again when it ends)
 * to its GenerativeAnswers event.
 */
function knowledgeSteps(events: AiEvent[], start: number, end: number): RunStep[] {
  return events.flatMap((e, i): RunStep[] => {
    if (!isCustomEvent(e, "GenerativeAnswers") || e.t < start || e.t > end + AFTER_REPLY_TOLERANCE_MS) return [];
    const action = text(e.dims.ActionId);
    const begun = events.find((x) => x.t >= start && x.t <= e.t && isCustomEvent(x, "TopicAction")
      && text(x.dims.Kind) === "SearchAndSummarizeContent" && (!action || text(x.dims.ActionId) === action));
    const from = Math.min(begun?.t ?? e.t, end);
    const result = text(e.dims.Result);
    const detail = [sourcesText(text(e.dims.Sources)), result && result !== "Answered" ? result : ""].filter(Boolean).join(" · ");
    return [{
      id: `knowledge-${i}`, name: "Generative answers", typeLabel: "Knowledge", kind: "knowledge",
      startMs: from - start, durationMs: Math.max(0, Math.min(e.t, end) - from), depth: 0, finished: true, failed: false,
      detail: detail || undefined,
    }];
  });
}

function errorEvents(events: AiEvent[], start: number, end: number): RunEvent[] {
  return events.flatMap((e, i): RunEvent[] => (isCustomEvent(e, "OnErrorLog") && e.t >= start && e.t <= end + AFTER_REPLY_TOLERANCE_MS
    ? [{ id: `error-${i}`, name: text(e.dims.ErrorCode) || "Error", typeLabel: "Error", atMs: e.t - start, failed: true }]
    : []));
}

/**
 * Calls that start inside a topic or tool ran in it (a topic calling a connector or generative answers, a tool's
 * connector call). Agent Debugger shows only the topic or tool, so they aren't steps of their own; a tool has no end
 * event, so it ends with its last call (the time after it is the orchestrator's), and fails when a call fails (a topic
 * handles a failed call itself, e.g. with On Error). Calls outside any topic or tool are steps.
 */
function withCallsInTopics(calls: RunStep[], topics: RunStep[]): { steps: RunStep[]; measured: RunStep[] } {
  const inside = new Map<string, RunStep[]>();
  const outside: RunStep[] = [];
  for (const call of calls) {
    const parent = topics
      .filter((t) => call.startMs >= t.startMs && call.startMs < t.startMs + t.durationMs)
      .sort((a, b) => b.startMs - a.startMs)[0];
    if (parent) inside.set(parent.id, [...(inside.get(parent.id) ?? []), call]);
    else outside.push(call);
  }
  const measured: RunStep[] = [];
  const shortened = topics.map((s) => {
    const own = inside.get(s.id) ?? [];
    if (s.kind === "topic" || own.length === 0) {
      // A tool without an end or calls only runs until the next topic or tool starts: Application Insights didn't time it.
      if (s.kind === "topic" || s.finished) measured.push(s);
      return s;
    }
    const callsEnd = Math.max(...own.map((c) => c.startMs + c.durationMs));
    const tool = { ...s, durationMs: s.finished ? s.durationMs : Math.max(0, callsEnd - s.startMs), failed: s.failed || own.some((c) => c.failed) };
    measured.push(tool);
    return tool;
  });
  return { steps: [...shortened, ...outside], measured };
}

interface Timeline {
  totalMs: number;
  /** BotMessageReceived → first BotMessageSend. */
  firstReplyMs: number;
  turnNumber: number;
  /** Topics and tools, with the calls outside them (what Application Insights alone shows). */
  steps: RunStep[];
  /** The topics and tools Application Insights timed and every MCP server call group, for timing the transcript's cards. */
  timed: RunStep[];
  errors: RunEvent[];
}

/** The measured message in the Application Insights events, or why there is none. */
function timeline(response: unknown): Timeline | "notLogged" | "noReply" {
  const events = readEvents(response);
  const received = events.filter((e) => isCustomEvent(e, "BotMessageReceived"));
  if (received.length === 0) return "notLogged";
  const start = Math.max(...received.map((e) => e.t));
  const replies = events.filter((e) => isCustomEvent(e, "BotMessageSend") && e.t >= start && e.t <= start + REPLY_WINDOW_MS);
  if (replies.length === 0) return "noReply";
  const end = Math.max(...replies.map((e) => e.t));
  const firstReply = Math.min(...replies.map((e) => e.t));
  const calls = dependencySteps(events, start, end);
  const { steps, measured } = withCallsInTopics([...calls, ...knowledgeSteps(events, start, end)], topicSteps(events, start, end));
  const timed = [...measured, ...calls.filter((c) => c.typeLabel === "MCP server")];
  return {
    totalMs: end - start, firstReplyMs: firstReply - start, turnNumber: received.length, steps, timed, errors: errorEvents(events, start, end),
  };
}

/**
 * Steps of the measured message from the Application Insights query result (see runStepsKql) alone: shown until the
 * conversation transcript is saved.
 */
export function parseAppInsightsSteps(response: unknown): RunSteps {
  const t = timeline(response);
  if (t === "notLogged" || t === "noReply") return { status: t, source: "appInsights", totalMs: null, steps: [] };
  if (t.steps.length === 0 && t.errors.length === 0) {
    return { status: "noSteps", source: "appInsights", totalMs: t.totalMs, firstReplyMs: t.firstReplyMs, steps: [] };
  }
  return {
    status: "ready", source: "appInsights", totalMs: t.totalMs, firstReplyMs: t.firstReplyMs,
    steps: [...t.steps].sort((a, b) => a.startMs - b.startMs), turnNumber: t.turnNumber,
    ...(t.errors.length ? { events: t.errors } : {}),
  };
}

const identity = (value: string | undefined) => (value ?? "").toLocaleLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Whether an Application Insights step times a transcript card: the same topic or tool (schema name), an MCP server call
 * of the card's server (an MCP server connection or MCP tool; the server's schema name contains the connector and
 * operation, e.g. "…Office365Outlook-MeetingManagementMCPServer" for "Office 365 Outlook - Meeting Management"), or a
 * topic only node traces record, by its display or schema name.
 */
function times(logged: RunStep, card: { name: string; typeLabel: string; component?: string }): boolean {
  if (logged.typeLabel === "MCP server") {
    const server = identity(logged.name);
    return Boolean(server) && (card.typeLabel === "MCP server" || card.typeLabel === "MCP tool") && identity(card.component).includes(server);
  }
  if (card.component) return logged.component === card.component;
  if (card.typeLabel !== "Topic" || logged.kind !== "topic") return false;
  const name = identity(card.name);
  return Boolean(name) && (identity(logged.name) === name || identity(logged.component).endsWith(name));
}

/**
 * The transcript's execution flow (the same cards, in the same order, as Agent Debugger) timed with Application
 * Insights: a card Application Insights logs takes its time (a topic only node traces record becomes a timed step); the
 * others keep the transcript's duration. Both sources record the agent's last reply, so the transcript's times are moved by
 * the difference between their times to it (the transcript stamps the prompt earlier). The turn's time and the time to the
 * first reply are Application Insights'. Without a transcript yet, the steps Application Insights logs are shown alone.
 */
export function withAppInsightsTimes(response: unknown, transcript: RunSteps | null): RunSteps {
  const t = timeline(response);
  if (t === "notLogged" || t === "noReply" || transcript?.status !== "ready" || transcript.totalMs === null) return parseAppInsightsSteps(response);
  const { totalMs } = t;
  const shift = (transcript.lastReplyMs ?? transcript.totalMs) - totalMs;
  const used = new Set<RunStep>();
  const loggedFor = (card: { name: string; typeLabel: string; component?: string }) => {
    const match = t.timed.filter((s) => !used.has(s)).sort((a, b) => a.startMs - b.startMs).find((s) => times(s, card));
    if (match) used.add(match);
    return match;
  };
  // Shifted onto Application Insights' time (a card can then start before the prompt or end after the reply; the
  // unattributed time only counts the part within the turn).
  const ordered = [...transcript.steps].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const steps = ordered.map((s): RunStep => {
    const logged = loggedFor(s);
    return logged
      ? { ...s, startMs: logged.startMs, durationMs: logged.durationMs, failed: s.failed || logged.failed }
      : { ...s, startMs: s.startMs - shift };
  });
  const events: RunEvent[] = [];
  for (const e of transcript.events ?? []) {
    const logged = e.typeLabel === "Topic" ? loggedFor({ name: e.name, typeLabel: e.typeLabel }) : undefined;
    if (logged) {
      steps.push({
        id: `topic-${e.id}`, name: e.name, typeLabel: "Topic", kind: "topic", startMs: logged.startMs, durationMs: logged.durationMs,
        depth: 0, finished: logged.finished, failed: false, component: logged.component, seq: e.seq,
      });
    } else {
      events.push({ ...e, atMs: e.atMs - shift });
    }
  }
  // Transcript order keeps a child agent's steps right after it, whichever source timed them.
  steps.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  return {
    status: "ready", source: "appInsights", totalMs, firstReplyMs: t.firstReplyMs, steps, turnNumber: transcript.turnNumber ?? t.turnNumber,
    ...(events.length ? { events } : {}),
  };
}
