/**
 * Turns a conversation transcript (conversationtranscripts.content) into the execution flow of the measured message —
 * the same cards as Agent Debugger's Execution flow (CopilotStudioKitAdmin/src/features/agent-debugger/utils/
 * build-flow-steps.ts and components/flow/WorkflowCanvasModel.ts), in transcript order:
 * - timed steps: MCP server connections, the orchestrator's plan steps, Microsoft Copilot Harness tool calls and reasoning;
 * - untimed cards: variables set, intents recognised, errors, condition branches taken, topics only node traces record
 *   (e.g. On Error, Inactive) and generative answers outside a plan step.
 * The measured message is the last user message (context turns of multi-turn prompts come before it). Its steps are read
 * up to the agent's last reply within 5 minutes; the flow's time runs to the end of the turn as Agent Debugger times it
 * (turnEnd: turn.complete arrives a moment after the reply), the same window as the stored response time (Response
 * Analyzer | Enrich Agent Time (Child)). The time no step covers is unattributed (as in
 * Agent Debugger's Performance timeline). Untimed cards cover the whole turn, also after the reply. The transcript format
 * isn't a documented contract, so unknown events are ignored; events are matched by `name` or `valueType` and timestamps
 * normalised as in Agent Debugger (utils/transcript/timestamp.ts).
 */
import type { RunEvent, RunStep, RunSteps } from "../models/types";
import { classifyStep, execTimeToMs, stepName } from "./stepClassification";
import { readableComponentName } from "./stepSources";

export const REPLY_WINDOW_MS = 5 * 60_000;
/** A plan step can close a moment after the reply (e.g. a connected agent); later events belong to the next turn. */
const AFTER_REPLY_TOLERANCE_MS = 5_000;
/** A knowledge search's trace can be written just after its step finishes. */
const KNOWLEDGE_TRACE_TOLERANCE_MS = 1000;
/**
 * A child agent's own plumbing: collecting its input and handing its answer back. Agent Debugger leaves both out of the
 * flow and the timings (WorkflowCanvasModel.ts, turn-timing.ts).
 */
const AGENT_PLUMBING = new Set(["P:CaptureContextTool", "P:SendMessageTool"]);
/** Numbers below this are Unix seconds, above it milliseconds. */
const UNIX_MS_THRESHOLD = 1_000_000_000_000;

/** Thrown when the transcript content isn't a readable transcript (shown as a read error, not "no step details"). */
export class UnreadableTranscriptError extends Error {
  constructor() {
    super("The conversation transcript couldn't be read (its content is empty or not valid JSON).");
    this.name = "UnreadableTranscriptError";
  }
}

interface Activity {
  type?: string;
  name?: string;
  valueType?: string;
  timestamp?: unknown;
  timestampMs?: unknown;
  from?: { role?: number | string };
  value?: unknown;
}

type Values = Record<string, unknown>;
const valuesOf = (a: Activity): Values => (a.value && typeof a.value === "object" ? (a.value as Values) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const eventName = (a: Activity) => a.name || a.valueType || "";

/** Unix seconds or milliseconds, as a number or numeric string, or an ISO date string → milliseconds. */
function toMs(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? (Math.abs(value) < UNIX_MS_THRESHOLD ? value * 1000 : value) : undefined;
  if (typeof value !== "string" || !value.trim()) return undefined;
  const numeric = Number(value.trim());
  if (Number.isFinite(numeric)) return toMs(numeric);
  const parsed = Date.parse(value.trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}
const timeOf = (a: Activity) => toMs(a.timestampMs) ?? toMs(a.timestamp) ?? NaN;
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** The component a plan step ran: topic, tool, action or agent schema name; the server of an MCP tool ("MCP:<server>:<tool>"). */
function componentOf(taskDialogId: string): string | undefined {
  if (taskDialogId.startsWith("MCP:")) {
    const parts = taskDialogId.split(":");
    return parts.length >= 3 ? parts[1] : undefined;
  }
  return !taskDialogId.startsWith("P:") && taskDialogId.includes(".") ? taskDialogId : undefined;
}
const isUser = (a: Activity) => a.from?.role === 1 || a.from?.role === "user";
const isAgent = (a: Activity) => a.from?.role === 0 || a.from?.role === "bot";
const isMessage = (a: Activity) => a.type === "message";

/** Timed activities in time order (stable for equal times), with each one's position in the transcript. */
function readActivities(content: string): { activities: Activity[]; seq: Map<Activity, number> } {
  let parsed: { activities?: unknown };
  try {
    parsed = JSON.parse(content) as { activities?: unknown };
  } catch {
    throw new UnreadableTranscriptError();
  }
  if (!parsed || !Array.isArray(parsed.activities)) throw new UnreadableTranscriptError();
  const timed = (parsed.activities as Activity[])
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => a && typeof a === "object" && Number.isFinite(timeOf(a)))
    .map(({ a, i }) => ({ a, i, t: timeOf(a) }));
  return {
    activities: [...timed].sort((x, y) => x.t - y.t || x.i - y.i).map((x) => x.a),
    seq: new Map(timed.map((x) => [x.a, x.i])),
  };
}

interface Window {
  start: number;
  /** The agent's last reply within the reply window. */
  end: number;
  /** The agent's first reply within the reply window. */
  firstReply: number;
  /** The measured message's events (up to just after the reply). */
  events: Activity[];
  /** Every event of the turn, also after the reply (Agent Debugger's turn: up to the next user message). */
  turnEvents: Activity[];
  /** Position of each activity in the transcript: the order of the flow's cards (Agent Debugger's activity index). */
  seq: Map<Activity, number>;
  /** 1-based number of the measured user message. */
  turn: number;
}

/** The measured message's window, or why there is none. */
function measuredWindow(activities: Activity[], seq: Map<Activity, number>): Window | "noSteps" | "noReply" {
  let last = -1;
  activities.forEach((a, i) => { if (isMessage(a) && isUser(a)) last = i; });
  if (last < 0) return "noSteps";
  const start = timeOf(activities[last]);
  const after = activities.slice(last + 1).filter((a) => timeOf(a) >= start);
  const replies = after.filter((a) => isMessage(a) && isAgent(a) && timeOf(a) >= start && timeOf(a) <= start + REPLY_WINDOW_MS);
  if (replies.length === 0) return "noReply";
  const end = Math.max(...replies.map(timeOf));
  const firstReply = Math.min(...replies.map(timeOf));
  const turn = activities.slice(0, last + 1).filter((a) => isMessage(a) && isUser(a)).length;
  return { start, end, firstReply, events: after.filter((a) => timeOf(a) <= end + AFTER_REPLY_TOLERANCE_MS), turnEvents: after, seq, turn };
}

/**
 * MCP servers connected for the turn, one step each (DynamicServerInitialize → DynamicServerToolsList of the same
 * server), as Agent Debugger's "MCP server" nodes.
 */
function toolServerSteps(w: Window): RunStep[] {
  const events = w.events.filter((a) => eventName(a).startsWith("DynamicServer") && timeOf(a) <= w.end);
  const named = unique(events.map((a) => str(valuesOf(a).dialogSchemaName)));
  // Events without a server name: one server, named "MCP Server" as in Agent Debugger.
  const servers = named.length ? named : events.length ? [""] : [];
  return servers.flatMap((server, i) => {
    const own = server ? events.filter((a) => str(valuesOf(a).dialogSchemaName) === server) : events;
    const init = own.find((a) => eventName(a) === "DynamicServerInitialize") ?? own[0];
    const tools = own.filter((a) => eventName(a) === "DynamicServerToolsList").pop() ?? own[own.length - 1];
    if (!init) return [];
    const from = timeOf(init);
    const toolCount = tools ? (valuesOf(tools).toolsList as unknown[] | undefined) : undefined;
    return [{
      id: `mcp-${i}`, name: server ? readableComponentName(server) : "MCP Server", typeLabel: "MCP server", kind: "setup" as const,
      startMs: from - w.start, durationMs: Math.max(0, timeOf(tools ?? init) - from), depth: 0, finished: true, failed: false,
      detail: Array.isArray(toolCount) ? `${toolCount.length} tool${toolCount.length === 1 ? "" : "s"}` : undefined,
      component: server || undefined, seq: w.seq.get(init),
    }];
  });
}

/**
 * Plan steps (DynamicPlanStepTriggered → DynamicPlanStepFinished), clipped at the reply. A step without a finish event
 * (Agent Debugger shows its time as "Unknown") ends at what follows it: a knowledge search at its search results
 * (UniversalSearchToolTraceData), any step at the orchestrator's next plan (DynamicPlanReceived of the same plan), else at
 * the reply. Without this a search would run until the reply and hide the orchestrator's time after it.
 */
function planSteps(w: Window): RunStep[] {
  const nestedPlans = new Set<string>();
  const connectedAgents = new Map<string, string>();
  const finishedById = new Map<string, Activity>();
  const knowledge: Activity[] = [];
  const replans: { at: number; plan: string }[] = [];
  for (const a of w.events) {
    const v = valuesOf(a);
    const name = eventName(a);
    if (name === "DynamicPlanReceived") replans.push({ at: timeOf(a), plan: str(v.planIdentifier) });
    if (name === "DynamicPlanReceived" && str(v.parentPlanStepIdentifier)) nestedPlans.add(str(v.planIdentifier));
    else if (name === "ConnectedAgentInitializeTraceData" && str(v.planStepId)) connectedAgents.set(str(v.planStepId), str(v.botSchemaName));
    else if (name === "DynamicPlanStepFinished" && str(v.stepId) && !finishedById.has(str(v.stepId))) finishedById.set(str(v.stepId), a);
    else if (name === "UniversalSearchToolTraceData") knowledge.push(a);
  }

  const steps: RunStep[] = [];
  const seen = new Set<string>();
  const usedTraces = new Set<Activity>();
  for (const a of w.events) {
    if (eventName(a) !== "DynamicPlanStepTriggered") continue;
    const v = valuesOf(a);
    const stepId = str(v.stepId);
    const taskDialogId = str(v.taskDialogId);
    // A re-emitted trigger for the same step is the same step.
    if (!stepId || seen.has(stepId) || timeOf(a) > w.end || AGENT_PLUMBING.has(taskDialogId)) continue;
    seen.add(stepId);
    const begin = timeOf(a);
    const finishedEvent = finishedById.get(stepId);
    const fv = finishedEvent ? valuesOf(finishedEvent) : {};
    const { typeLabel, kind } = classifyStep(taskDialogId, str(v.type));
    const agent = connectedAgents.get(stepId);
    const sources = kind === "knowledge"
      ? knowledge.find((k) => !usedTraces.has(k) && timeOf(k) >= begin && (!finishedEvent || timeOf(k) <= timeOf(finishedEvent) + KNOWLEDGE_TRACE_TOLERANCE_MS))
      : undefined;
    if (sources) usedTraces.add(sources);
    const nextPlan = replans.find((r) => r.at > begin && r.plan === str(v.planIdentifier));
    const inferredEnd = Math.min(w.end, sources ? timeOf(sources) : Infinity, nextPlan ? nextPlan.at : Infinity);
    const measured = finishedEvent ? Math.max(execTimeToMs(fv.executionTime), timeOf(finishedEvent) - begin) : inferredEnd - begin;
    const knowledgeSources = sources ? strings(valuesOf(sources).knowledgeSources) : [];
    const sourceCount = knowledgeSources.length;
    const state = str(fv.state).toLowerCase();
    steps.push({
      id: stepId,
      // Connected agents: the invoke action's display name (as Agent Debugger), else the agent's schema name.
      name: agent && !componentOf(taskDialogId) ? readableComponentName(agent) : stepName(taskDialogId),
      typeLabel, kind,
      startMs: begin - w.start,
      // A step can finish a moment after the reply (e.g. a connected agent): it keeps its time, as in Agent Debugger.
      durationMs: Math.max(0, Math.min(measured, w.end + AFTER_REPLY_TOLERANCE_MS - begin)),
      depth: nestedPlans.has(str(v.planIdentifier)) ? 1 : 0,
      finished: Boolean(finishedEvent),
      failed: Boolean(finishedEvent) && Boolean(state) && state !== "completed",
      detail: sourceCount ? `${sourceCount} knowledge source${sourceCount === 1 ? "" : "s"}` : undefined,
      component: kind === "knowledge" ? undefined : componentOf(taskDialogId),
      sources: sourceCount ? unique(knowledgeSources) : undefined,
      seq: w.seq.get(a),
    });
  }
  return steps;
}

/**
 * Microsoft Copilot Harness tool calls (ToolCallTrace:Started → ToolCallTrace:Completed / :Failed with the same
 * toolCallId), as Agent Debugger reads them (parse-generative-transcript.ts). A loaded skill reports toolName "skill"
 * and its name in toolDisplayName. A call without an end event (a skill runs its own commands) ends at the last tool
 * status it reported before the next call or the reply.
 */
function harnessToolSteps(w: Window): RunStep[] {
  const events = w.events.filter((a) => eventName(a).startsWith("ToolCallTrace") && timeOf(a) <= w.end);
  const ended = new Map<string, Activity>();
  for (const a of events) {
    const id = str(valuesOf(a).toolCallId);
    if (id && (eventName(a) === "ToolCallTrace:Completed" || eventName(a) === "ToolCallTrace:Failed") && !ended.has(id)) ended.set(id, a);
  }
  const started = events.filter((a) => eventName(a) === "ToolCallTrace:Started" && str(valuesOf(a).toolCallId));
  return started.flatMap((a, i): RunStep[] => {
    const v = valuesOf(a);
    const id = str(v.toolCallId);
    if (started.findIndex((s) => str(valuesOf(s).toolCallId) === id) !== i) return [];
    const begin = timeOf(a);
    const end = ended.get(id);
    const next = started.slice(i + 1).find((s) => timeOf(s) > begin);
    const until = next ? timeOf(next) : w.end;
    const to = end ? timeOf(end) : Math.max(begin, ...events.filter((e) => timeOf(e) >= begin && timeOf(e) < until).map(timeOf));
    const toolName = str(v.toolName);
    const toolKind = str(v.toolKind);
    const skill = toolName === "skill";
    const knowledge = toolKind === "search" || /^knowledge/i.test(toolName);
    const { typeLabel, kind }: Pick<RunStep, "typeLabel" | "kind"> = skill ? { typeLabel: "Skill", kind: "action" }
      : knowledge ? { typeLabel: "Knowledge", kind: "knowledge" }
        : toolKind === "agent" ? { typeLabel: "Agent", kind: "connectedAgent" } : { typeLabel: "Tool", kind: "tool" };
    return [{
      id: `tool-${id}`,
      name: str(v.toolDisplayName) || toolName || "Tool",
      typeLabel, kind,
      startMs: begin - w.start,
      durationMs: Math.max(0, Math.min(to, w.end) - begin),
      depth: 0,
      finished: Boolean(end),
      failed: eventName(end ?? a) === "ToolCallTrace:Failed",
      component: skill ? str(v.componentSchemaName) || undefined : undefined,
      seq: w.seq.get(a),
    }];
  });
}

/** The child conversation id in a Copilot Harness agent call's result ({"conversation_id": ...}), as Agent Debugger reads it. */
function harnessChildConversationId(w: Window, toolCallId: string): string {
  for (const a of w.events) {
    const v = valuesOf(a);
    if (eventName(a) !== "ToolCallTrace:Completed" || str(v.toolKind) !== "agent" || str(v.toolCallId) !== toolCallId || typeof v.result !== "string") continue;
    try {
      const id = (JSON.parse(v.result) as Values)?.conversation_id;
      if (typeof id === "string" && id) return id;
    } catch {
      // Not JSON: no child conversation id.
    }
  }
  return "";
}

/**
 * Where each connected agent's own transcript is, by the plan step (or Copilot Harness tool call) that called it: the
 * conversation id Agent Debugger builds from ConnectedAgentInitializeTraceData (connected-agent-service.ts
 * detectConnectedAgents). Its transcript's name contains this id.
 */
function connectedAgentConversations(w: Window, parentConversationId?: string): Map<string, string> {
  const ids = new Map<string, string>();
  for (const a of w.events) {
    if (eventName(a) !== "ConnectedAgentInitializeTraceData") continue;
    const v = valuesOf(a);
    const sessionId = str(v.sessionId);
    const key = str(v.planStepId) || sessionId;
    if (!sessionId || ids.has(key)) continue;
    const trace = str(v.conversationId);
    const generative = harnessChildConversationId(w, key);
    const id = generative ? `${trace || parentConversationId || ""}_${generative}` : trace || (parentConversationId ? `${parentConversationId}_${sessionId}` : "");
    if (id) ids.set(key, id);
  }
  return ids;
}

const identity = (value: string | undefined) => (value ?? "").toLocaleLowerCase().replace(/[^a-z0-9]/g, "");

/** Agent Debugger's readableNodeIdentifier (utils/topic-node-metadata.ts): "condition_1ElseActions" → "Condition 1 else actions". */
function readableNodeIdentifier(value: string, stripSuffix = true): string {
  const withoutSuffix = stripSuffix
    ? value.replace(/_([A-Za-z0-9]{6,10})$/, (match, suffix: string) => (/\d/.test(suffix) && /[a-zA-Z]/.test(suffix) ? "" : match))
    : value;
  const words = withoutSuffix
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_.-]+/g, " ")
    .trim()
    .split(/\s+/);
  return words.map((word, i) => (i === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : /^[A-Z0-9]+$/.test(word) ? word : word.toLowerCase())).join(" ");
}

/** Agent Debugger's readableCondition (utils/condition-branch-labels.ts): "IsBlank(Topic.Answer)" → "Answer is blank". */
function readableCondition(expression: string): string | undefined {
  const text = expression.trim().replace(/^=\s*/, "");
  if (!text) return undefined;
  const variable = "((?:Topic|Global|System)\\.[A-Za-z_][\\w]*(?:\\.[A-Za-z_][\\w]*)*)";
  const blank = text.match(new RegExp(`^(!\\s*)?IsBlank\\(\\s*${variable}\\s*\\)$`, "i"));
  const notBlank = text.match(new RegExp(`^Not\\(\\s*IsBlank\\(\\s*${variable}\\s*\\)\\s*\\)$`, "i"));
  if (blank || notBlank) {
    const name = blank ? blank[2] : (notBlank as RegExpMatchArray)[1];
    return `${readableNodeIdentifier(name.replace(/^(Topic|Global|System)\./i, ""), false)} is ${notBlank || blank?.[1] ? "not blank" : "blank"}`;
  }
  return text;
}

/**
 * Title of a condition branch the turn took, as Agent Debugger's resolveConditionBranchTitle without the topic's authored
 * labels (it reads them from the topic's YAML): the recorded branch name ("Else: Else"), else a readable condition.
 */
function conditionBranchTitle(trace: Values): string | undefined {
  const branchId = str(trace.conditionBranchId).trim();
  const recorded = str(trace.conditionBranchDisplayName).trim();
  // A group entry or an exit status alone does not establish a selected branch.
  if (!branchId && !recorded) return undefined;
  const groupId = str(trace.conditionGroupId).trim();
  const isElse = Boolean(groupId && branchId === `${groupId}ElseActions`);
  if (recorded && recorded !== branchId && recorded !== groupId) return isElse ? `Else: ${recorded}` : recorded;
  if (isElse) return "Else branch";
  return readableCondition(str(trace.conditionExpression)) || readableNodeIdentifier(branchId || recorded) || "Recorded branch";
}

/** Condition branches recorded by an activity: a NodeTraceData node, or each ConditionGroupTrace of a DialogTracing. */
function conditionTraces(a: Activity): Values[] {
  const v = valuesOf(a);
  if (eventName(a) === "NodeTraceData") return [v];
  if (eventName(a) !== "DialogTracing" || !Array.isArray(v.actions)) return [];
  return (v.actions as unknown[]).flatMap((action) => {
    const trace = action && typeof action === "object" ? (action as Values).resultTrace : undefined;
    return trace && typeof trace === "object" && str((trace as Values).$type) === "ConditionGroupTrace" ? [trace as Values] : [];
  });
}

/**
 * The untimed cards Agent Debugger adds to the flow (utils/build-flow-steps.ts): variables set, intents recognised,
 * errors, condition branches taken, topics that only node traces record (NodeTraceData of a topic no plan step ran, e.g.
 * On Error or Inactive; one card per topic) and generative answers given outside a plan step. They cover the whole turn,
 * so a topic that runs after the reply (Inactive) is a card too.
 */
function flowEvents(w: Window, steps: RunStep[]): RunEvent[] {
  const events: RunEvent[] = [];
  const card = (a: Activity, name: string, typeLabel: string, failed = false) =>
    events.push({ id: `event-${events.length}`, name, typeLabel, atMs: timeOf(a) - w.start, failed, seq: w.seq.get(a) });
  const stepIdentities = steps.flatMap((s) => [identity(s.name), identity(s.component)]).filter(Boolean);
  const topics = new Map<string, Activity[]>();
  // The plan step running (Agent Debugger's in-flight step: the last one triggered, until it finishes).
  let running: string | undefined;
  let generativeAnswers = false;
  for (const a of w.turnEvents) {
    const v = valuesOf(a);
    const name = eventName(a);
    if (name === "DynamicPlanStepTriggered") running = str(v.stepId) || running;
    if (name === "DynamicPlanStepFinished" && running === str(v.stepId)) running = undefined;
    if (name === "VariableAssignment") card(a, str(v.name) || "VariableAssignment", str(v.type) ? `Scope: ${str(v.type)}` : "Variable assignment");
    else if (name === "IntentRecognition") card(a, str(v.intentTitle) || str(v.intentId) || "IntentRecognition", "Intent Recognition");
    else if (name === "ErrorTraceData" && a.type === "trace") card(a, str(v.errorCode) || "ErrorTraceData", "Error", true);
    else if (name === "GenerativeAnswersSupportData" && !running && !generativeAnswers) {
      // Agent Debugger attaches generative answers to the running plan step; otherwise they're one card for the turn.
      generativeAnswers = true;
      card(a, "GenerativeAnswers", "Diagnostic");
    }
    for (const trace of conditionTraces(a)) {
      const title = conditionBranchTitle(trace);
      if (title) card(a, title, "Condition branch");
    }
    const topic = name === "NodeTraceData" ? str(v.topicDisplayName).trim() : "";
    if (topic) topics.set(identity(topic) || topic, [...(topics.get(identity(topic) || topic) ?? []), a]);
  }
  for (const nodes of topics.values()) {
    const title = str(valuesOf(nodes[0]).topicDisplayName).trim();
    const id = identity(title);
    // A topic the orchestrator ran is its plan step's card (ExecutionFlow also compares the steps' display names).
    if (!id || !stepIdentities.some((c) => c === id || c.endsWith(id))) card(nodes[0], title, "Topic");
  }
  events.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  // Without plan steps or condition branches, Agent Debugger lists the cards by kind (build-flow-steps.ts).
  if (steps.some((s) => s.kind !== "setup") || events.some((e) => e.typeLabel === "Condition branch")) return events;
  const rank = (e: RunEvent) => ["Intent Recognition", "Variable", "Error", "Topic", "Diagnostic"]
    .indexOf(e.typeLabel.startsWith("Scope:") || e.typeLabel === "Variable assignment" ? "Variable" : e.typeLabel);
  const after = Math.max(0, ...events.map((e) => e.seq ?? 0)) + 1;
  return events.sort((a, b) => rank(a) - rank(b)).map((e, i) => ({ ...e, seq: after + i }));
}

/**
 * The thoughts of a Microsoft Copilot Harness turn, rebuilt as Agent Debugger does (parse-generative-transcript.ts):
 * ThinkingTrace chunks extend the current thought, a trace equal to the chunks so far closes it, and a message or tool
 * call ends an unfinished one. A thought repeating the previous one isn't a new one. Unlike Agent Debugger, the closing
 * trace is compared without surrounding whitespace: the chunks can end with a blank line the closing trace doesn't have,
 * and the thought would otherwise be shown twice. Each is a Reasoning step with the thought's text, timed as Agent
 * Debugger times it: from its first chunk to its last. The closing trace is left out because it's written with the
 * following tool call or reply, so it can trail the thought by the time the model takes to write the answer. The
 * model's time before it starts writing a thought and while it writes the answer is unattributed.
 */
function reasoningSteps(w: Window): RunStep[] {
  const steps: RunStep[] = [];
  let buffer = "";
  let first: Activity | undefined;
  let lastChunk = 0;
  let previous = "";
  const close = (to: number) => {
    const text = buffer.trim();
    if (text && text !== previous && first) {
      const from = timeOf(first) - w.start;
      steps.push({
        id: `reasoning-${steps.length}`, name: "Reasoning", typeLabel: "Reasoning", kind: "reasoning",
        startMs: from, durationMs: Math.max(0, Math.min(to, w.end - w.start) - from), depth: 0, finished: true, failed: false, seq: w.seq.get(first),
        thought: text,
      });
    }
    if (text) previous = text;
    buffer = "";
  };
  for (const a of w.events) {
    const name = eventName(a);
    const at = timeOf(a) - w.start;
    if (name === "ThinkingTrace") {
      const text = str(valuesOf(a).thinkingText);
      if (!text) continue;
      if (!buffer) first = a;
      if (buffer && text.trim() && text.trim() === buffer.trim()) close(lastChunk);
      else { buffer += text; lastChunk = at; }
    } else if (buffer && (isMessage(a) || name === "ToolCallTrace:Started")) {
      close(lastChunk);
    }
  }
  if (buffer) close(lastChunk);
  return steps;
}

/** Nested steps stay right after their parent (the top-level step that contains their start). */
export function inTimeOrder(steps: RunStep[]): RunStep[] {
  const top = steps.filter((s) => s.depth === 0).sort((a, b) => a.startMs - b.startMs);
  const nested = steps.filter((s) => s.depth > 0).sort((a, b) => a.startMs - b.startMs);
  const ordered: RunStep[] = [];
  for (const parent of top) {
    ordered.push(parent);
    for (const child of nested) {
      if (!ordered.includes(child) && child.startMs >= parent.startMs && child.startMs <= parent.startMs + parent.durationMs) ordered.push(child);
    }
  }
  return [...ordered, ...nested.filter((s) => !ordered.includes(s))];
}

/** Events Agent Debugger also counts to the end of a turn, besides the agent's replies and its steps' ends. */
const TURN_END_EVENTS = new Set(["turn.complete", "DynamicPlanFinished", "DynamicServerToolsList"]);

/**
 * When the turn ends, as Agent Debugger times it (utils/turn-timing.ts turnTimeBounds): the latest of the agent's last
 * reply, the turn's completion events (turn.complete arrives a moment after the reply) and its steps' ends, reasoning
 * excepted. Only within a few seconds of the reply: later events belong to what follows (e.g. an inactivity topic).
 */
function turnEnd(w: Window, steps: RunStep[]): number {
  const limit = w.end + AFTER_REPLY_TOLERANCE_MS;
  const marks = w.events.filter((a) => TURN_END_EVENTS.has(eventName(a))).map(timeOf);
  const stepEnds = steps.filter((s) => s.kind !== "reasoning").map((s) => w.start + s.startMs + s.durationMs);
  return Math.max(w.end, ...[...marks, ...stepEnds].filter((t) => t <= limit));
}

/**
 * Execution flow of the measured message in a transcript; `null` content means the transcript isn't saved yet. Throws
 * UnreadableTranscriptError for empty or malformed content. `conversationId` (the run's) locates connected agents'
 * transcripts whose trace doesn't name them.
 */
export function parseRunSteps(content: string | null | undefined, conversationId?: string): RunSteps {
  if (content === null || content === undefined) return { status: "notSaved", totalMs: null, steps: [] };
  if (!content.trim()) throw new UnreadableTranscriptError();
  const { activities, seq } = readActivities(content);
  const window = measuredWindow(activities, seq);
  if (window === "noSteps" || window === "noReply") return { status: window, totalMs: null, steps: [] };
  const firstReplyMs = window.firstReply - window.start;
  const lastReplyMs = window.end - window.start;
  const children = connectedAgentConversations(window, conversationId);
  const steps = [...toolServerSteps(window), ...planSteps(window), ...harnessToolSteps(window), ...reasoningSteps(window)].map((s) => {
    const childConversationId = s.kind === "connectedAgent" ? children.get(s.id) ?? children.get(s.id.replace(/^tool-/, "")) : undefined;
    return childConversationId ? { ...s, childConversationId } : s;
  });
  const totalMs = turnEnd(window, steps) - window.start;
  const events = flowEvents(window, steps);
  // Generative orchestration always records a plan, even one with no steps, and Microsoft Copilot Harness agents their
  // reasoning and tool calls; classic topics don't.
  const orchestrated = window.events.some((a) => ["DynamicPlanReceived", "ThinkingTrace"].includes(eventName(a))
    || eventName(a).startsWith("ToolCallTrace"));
  if (steps.length === 0 && !orchestrated && events.length === 0) return { status: "noSteps", totalMs, firstReplyMs, lastReplyMs, steps: [] };
  return {
    status: "ready", totalMs, firstReplyMs, lastReplyMs, startedAtMs: window.start, steps: inTimeOrder(steps), turnNumber: window.turn,
    ...(events.length ? { events } : {}),
  };
}

/**
 * A connected agent's own steps from its transcript records (merged in order, as Agent Debugger merges them), the way
 * Agent Debugger lists them in the agent's box (parse-transcript.ts buildChildTopicsFromTurns): its plan steps, Copilot
 * Harness tool calls and reasoning, not its MCP server connections. Timed from the run's prompt and clipped at its reply;
 * nested under the agent (depth 1) and placed right after it in transcript order. When the agent ran no plan step, its MCP
 * server connections, as Agent Debugger falls back to them.
 */
export function connectedAgentSteps(contents: string[], run: Pick<RunSteps, "startedAtMs" | "totalMs" | "firstReplyMs" | "lastReplyMs">, agent: Pick<RunStep, "id" | "seq">): RunStep[] {
  if (run.startedAtMs === undefined || run.totalMs === null) return [];
  const lastReplyMs = run.lastReplyMs ?? run.totalMs;
  const merged = contents.flatMap((c) => {
    try {
      return readActivities(c).activities;
    } catch {
      return [];
    }
  });
  const order = new Map(merged.map((a, i) => [a, i]));
  const events = [...merged].sort((a, b) => timeOf(a) - timeOf(b) || (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const w: Window = {
    start: run.startedAtMs, end: run.startedAtMs + lastReplyMs, firstReply: run.startedAtMs + (run.firstReplyMs ?? lastReplyMs),
    events, turnEvents: events, seq: order, turn: 0,
  };
  const own = [...planSteps(w), ...harnessToolSteps(w), ...reasoningSteps(w)];
  // Without plan steps, Agent Debugger shows the agent's MCP server connections instead (extractChildTopics).
  return (own.length ? own : toolServerSteps(w))
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
    .map((s, i) => ({ ...s, id: `${agent.id}/${s.id}`, depth: 1, seq: (agent.seq ?? 0) + (i + 1) / 1000 }));
}

/** The run's steps with each connected agent's own steps (by its child conversation id) right after it. */
export function withConnectedAgentSteps(run: RunSteps, transcripts: Map<string, string[]>): RunSteps {
  if (run.status !== "ready" || transcripts.size === 0) return run;
  const steps = run.steps.flatMap((s) => {
    const contents = s.childConversationId ? transcripts.get(s.childConversationId) : undefined;
    return contents?.length ? [s, ...connectedAgentSteps(contents, run, s)] : [s];
  });
  return { ...run, steps };
}
