import type { ConversationDigest } from "../models/AgentAnalysis";
import { SLOW_MS, isAgentBound, isAutonomous, isSlowMedian, isUnfinished, sourceOf, toolStats, type Filter, type ToolStat } from "./analysis";
import { ms, percentileSorted, plural } from "./format";

export type Stage = "open" | "understand" | "act" | "knowledge" | "agent" | "answer";
export type Severity = "danger" | "warning" | "info";

export const STAGES: { key: Stage; label: string; hint: string }[] = [
  { key: "open", label: "Starts", hint: "The conversation starts and the user is let in" },
  { key: "understand", label: "Understands", hint: "The agent works out what the user wants" },
  { key: "act", label: "Tools", hint: "Flows, connectors, and skills" },
  { key: "knowledge", label: "Knowledge", hint: "Knowledge search" },
  { key: "agent", label: "Child agents", hint: "Child and connected agents" },
  { key: "answer", label: "Answers", hint: "The user gets a reply" },
];

export interface Doc { label: string; url: string }

export interface Issue {
  id: string;
  stage: Stage;
  severity: Severity;
  title: string;
  /** One sentence, plain language. */
  what: string;
  /** Short evidence chips, such as the error code. */
  evidence: string[];
  ids: string[];
  filter: Filter;
  steps: string[];
  docs: Doc[];
  /** Step where it breaks, used to draw the path. */
  failAt?: string;
}

export type IssueKind = "error" | "slow" | "other";
/** Errors: a step failed or never returned. Slow: a step or reply kept users waiting. */
export const issueKind = (i: Issue): IssueKind => (/^(err|unfinished):/.test(i.id) ? "error" : /^slow/.test(i.id) ? "slow" : "other");
const LEARN = "https://learn.microsoft.com/microsoft-copilot-studio/";
const D = {
  errors: { label: "Error codes", url: `${LEARN}error-codes` },
  auth: { label: "User sign-in and sharing", url: `${LEARN}configuration-end-user-authentication#required-user-sign-in-and-agent-sharing` },
  share: { label: "Share an agent", url: `${LEARN}admin-share-bots` },
  ca: { label: "Conditional Access", url: `${LEARN}security-conditional-access` },
  dlp: { label: "Data policies", url: `${LEARN}admin-data-loss-prevention` },
  flow: { label: "Agent flows", url: `${LEARN}advanced-flow` },
  tools: { label: "Add tools", url: `${LEARN}add-tools-custom-agent` },
  connectors: { label: "Connectors", url: `${LEARN}advanced-connectors` },
  topics: { label: "Create topics", url: `${LEARN}authoring-create-edit-topics` },
  system: { label: "System topics", url: `${LEARN}authoring-system-topics` },
  knowledge: { label: "Knowledge sources", url: `${LEARN}knowledge-copilot-studio` },
  agents: { label: "Connected agents", url: `${LEARN}authoring-add-other-agents` },
  fx: { label: "Power Fx in topics", url: `${LEARN}advanced-power-fx` },
  cards: { label: "Ask with Adaptive Cards", url: `${LEARN}authoring-ask-with-adaptive-card` },
  improve: { label: "Improve effectiveness", url: `${LEARN}analytics-improve-agent-effectiveness` },
};

/** Readable tool name: "SummarizeResume_n6M" becomes "Summarize Resume". */
export function label(tool: string): string {
  const topic = /^Topic: (.+)$/.exec(tool);
  if (topic) return `The ${label(topic[1])} topic`;
  const child = /^Child agent: (.+)$/.exec(tool);
  if (child) return `Child agent "${label(child[1])}"`;
  const s = tool.replace(/_[A-Za-z0-9]{2,4}$/, "").replace(/([A-Z]\w*)-([A-Z])/g, "$1: $2").replace(/[-_]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

type Play = Pick<Issue, "title" | "what" | "steps" | "docs"> & { stage?: Stage; severe?: boolean };

/** Fix guidance per error, written for the maker who owns the agent. */
function playbook(tool: string, code: string, kind: string | null): Play {
  const who = tool === "Agent" ? "the agent" : tool;
  const isFlow = /^Flow/.test(code) || kind === "action";
  if (code === "AccessToBotDenied")
    return {
      stage: "open", severe: true, title: "Users are turned away before the agent replies",
      what: "These users reached the agent but weren't allowed to talk to it.",
      steps: [
        "In Copilot Studio, open Share and check the users or security groups that can chat with the agent.",
        "If sign-in is required, confirm affected users are in an allowed group.",
        "Check Conditional Access policies for the channel they used.",
        "Republish and retry as one of the affected users.",
      ],
      docs: [D.auth, D.share, D.ca],
    };
  if (code === "AgentBlocked" || code === "DataLossPreventionViolation")
    return {
      stage: "open", severe: true, title: code === "AgentBlocked" ? "The agent is blocked before it runs" : "A data policy blocks the agent",
      what: code === "AgentBlocked" ? "Copilot Studio stopped the agent before it replied. A data policy or an admin block is the usual cause." : "A data policy stopped the agent before it ran.",
      steps: [
        "Ask your admin which data policy applies to this environment.",
        "Find the connector or channel it blocks, then remove it or move it to an allowed group.",
        "Republish and test from the same channel.",
      ],
      docs: [D.dlp, D.errors],
    };
  if (code === "AdaptiveCardResponseInvalid")
    return {
      stage: "understand", title: "A card's Submit reply can't be read",
      what: "The user pressed Submit on an Adaptive Card, but the reply was missing fields the topic needs.",
      steps: [
        "Open the card in the topic named in the replay.",
        "Give every Action.Submit an id and the data the node expects.",
        "Test the card again and press each button.",
      ],
      docs: [D.cards, D.errors],
    };
  if (code === "ContentValidationError" || / topic$/.test(tool))
    return {
      stage: "understand", title: `${who} has a broken formula`,
      what: "A condition or formula in this topic couldn't run, so the conversation stopped.",
      steps: [
        "Open the topic in Copilot Studio and find the node named in the error.",
        "Fix the formula. Blank variables and mismatched types are the usual cause.",
        "Test the topic again with the same user message.",
      ],
      docs: [D.fx, D.topics, D.errors],
    };
  if (code === "FlowActionTimedOut")
    return {
      title: `${who} takes longer than 100 seconds`,
      what: "Agent flows must answer within 100 seconds. This one didn't, so the user got no result.",
      steps: [
        "Open the flow's run history and find the slowest action.",
        "Respond to the agent first, then continue the long work in the same flow.",
        "Tell the user the request is in progress so they don't wait silently.",
      ],
      docs: [D.flow, D.errors],
    };
  if (isFlow && /^Flow/.test(code))
    return {
      title: `The flow behind ${who} fails`,
      what: `Power Automate returned ${code.replace(/^FlowAction/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()} when the agent called it.`,
      steps: [
        "Open the flow's run history around the failed times.",
        "Fix the failing action: its connection, inputs, or the service it calls.",
        "Add a retry policy to that action for short outages.",
        "Test the flow on its own, then retry from the agent.",
      ],
      docs: [D.flow, D.errors],
    };
  if (code === "ConnectorRequestFailure")
    return {
      title: `${who} can't complete its request`,
      what: "The connector call behind this tool returned an error.",
      steps: [
        "Check that the tool's connection is signed in and not expired.",
        "Run the tool from the test pane with the same inputs.",
        "Tighten input descriptions so the agent sends valid values.",
      ],
      docs: [D.tools, D.connectors],
    };
  if (code === "Missing input")
    return {
      stage: "understand", title: `${who} runs without the input it needs`,
      what: "The agent called the tool before it had every required value.",
      steps: ["Mark the input as required and describe it clearly.", "Ask the user for the value when it's missing.", "Retest with the example conversation below."],
      docs: [D.tools, D.topics],
    };
  if (code === "HTTP 400")
    return {
      title: `${who} gets inputs it can't use`,
      what: "The service rejected the request, usually because a value was missing or in the wrong format.",
      steps: ["Open an example and compare the inputs the agent sent with what the service expects.", "Describe each input's format in the tool, for example dates or IDs.", "Retest with the same question."],
      docs: [D.tools],
    };
  if (code === "HTTP 401" || code === "HTTP 403")
    return {
      title: `${who} isn't allowed to read the data`,
      what: "The connection signed in, but it doesn't have permission for this request.",
      steps: ["Check whose credentials the tool uses: the maker's or each user's.", "Grant that account access to the data, or switch to an account that has it.", "Retry from the example conversation."],
      docs: [D.tools, D.connectors],
    };
  if (code === "HTTP 404")
    return {
      title: `${who} asks for something that doesn't exist`,
      what: "The service couldn't find the record, file, or person the agent asked for.",
      steps: ["Check the IDs or names the agent passed in the example.", "Let the agent look the item up first instead of guessing it.", "Reply with a helpful message when nothing is found."],
      docs: [D.tools],
    };
  if (code === "Licence")
    return {
      title: `${who} needs a licence users don't have`,
      what: "The service refused the call because a required licence or service plan is missing.",
      steps: [
        "Read the error below for the service plan it needs.",
        "Assign that plan to the affected users, or remove the tool for users without it.",
        "Retry as one of the affected users.",
      ],
      docs: [D.tools, D.errors],
    };
  if (code === "Timeout")
    return {
      title: `${who} runs out of time`,
      what: kind === "agent" ? "The child agent didn't finish within its time budget, so the parent gave up." : "The call took too long and was stopped.",
      steps: [
        "Open an example and find the slowest step inside it.",
        kind === "agent" ? "Give the child agent fewer steps per request, or answer first and continue in the background." : "Return a quick result first and do the long work after.",
        "Tell the user the request is in progress so they don't wait silently.",
      ],
      docs: [kind === "agent" ? D.agents : D.flow, D.errors],
    };
  if (/^HTTP 5\d\d$/.test(code))
    return {
      title: `${who} hits a service error`,
      what: "The service behind this tool failed while handling the request. Bad input can cause this too.",
      steps: [
        "Read the error below; it often names the field the service couldn't read.",
        "Compare the inputs the agent sent with what the service expects.",
        "Add a retry for short outages, and a clear message when it still fails.",
      ],
      docs: [D.tools, D.connectors],
    };
  if (code === "Cancelled")
    return {
      title: `${who} is cancelled before it finishes`,
      what: "The step stopped part-way, often because the user changed the subject or the parent step ended.",
      steps: ["Open an example to see what happened just before the cancel.", "If users interrupt, confirm the action before running it.", "Retest the full path."],
      docs: [D.tools],
    };
  return {
    title: `${who} fails`,
    what: code === "Step failed" ? "The step ended in a failed state without a specific error." : `The service returned ${code}.`,
    steps: ["Open an example conversation to see the inputs and the failing step.", "Check the service or connection the tool depends on.", "Add a clear error message so users know what to do next."],
    docs: [D.tools, D.errors, D.system],
  };
}

function lastPath(c: ConversationDigest, at?: string): string[] {
  const steps = c.path.filter((p) => p.status !== "topic" || !/^(ConversationStart|Greeting)$/.test(p.name)).map((p) => p.name);
  const i = at ? steps.lastIndexOf(at) : -1;
  const cut = i >= 0 ? steps.slice(0, i + 1) : steps;
  const dedup = cut.filter((n, j) => n !== cut[j - 1]);
  return dedup.slice(-4);
}

/** Typical route to the failing step, from the most common path among affected conversations. */
export function typicalPath(issue: Issue, all: ConversationDigest[]): string[] {
  const set = new Set(issue.ids);
  const m = new Map<string, { n: number; p: string[] }>();
  all.filter((c) => set.has(c.id)).forEach((c) => {
    const p = lastPath(c, issue.failAt);
    const k = p.join(">");
    const e = m.get(k) ?? { n: 0, p };
    e.n++;
    m.set(k, e);
  });
  const best = [...m.values()].sort((a, b) => b.n - a.n)[0]?.p ?? [];
  if (issue.failAt && best[best.length - 1] !== issue.failAt) return [...best.slice(-3), issue.failAt];
  return best;
}

/** Stable key for an error message, so per-call numbers and ids don't split one fault. */
export function signature(message: string): string {
  return message.toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "{id}")
    .replace(/\bturn\d+doc\d+\b/g, "{ref}")
    .replace(/(^|[^\w])\d{4,}(?![a-z])/g, "$1{n}")
    .slice(0, 120);
}

/** Most common service messages for one tool across conversations, counted once per conversation. */
export function topMessages(all: ConversationDigest[], tool: string, code?: string): { text: string; n: number }[] {
  const m = new Map<string, { text: string; n: number }>();
  all.forEach((c) => {
    const seen = new Set<string>();
    c.failures.forEach((f) => {
      if (f.tool !== tool || !f.message || (code && f.error !== code)) return;
      const k = signature(f.message);
      if (seen.has(k)) return;
      seen.add(k);
      const e = m.get(k) ?? { text: f.message, n: 0 };
      e.n++;
      m.set(k, e);
    });
  });
  return [...m.values()].sort((a, b) => b.n - a.n);
}

/** Tools, knowledge and child agents each get their own stage. */
const stageOfKind = (kind: string | null): Stage => {
  const src = sourceOf(kind);
  return src === "knowledge" ? "knowledge" : src === "agent" ? "agent" : "act";
};

export function diagnose(all: ConversationDigest[], precomputedTools?: ToolStat[]): Issue[] {
  const out: Issue[] = [];
  const talked = all.filter((c) => c.userMsgs > 0);
  const base = Math.max(1, talked.length);
  const sev = (n: number, severe = false): Severity => (severe || n >= 10 || n / base >= 0.1 ? "danger" : "warning");
  const allTools = precomputedTools ?? toolStats(all);
  const kinds = new Map(allTools.map((t) => [t.name, t.kind]));
  const byId = new Map(all.map((c) => [c.id, c]));

  // One issue per tool; agent-level errors stay split by code because their fixes differ.
  const groups = new Map<string, { tool: string; codes: Map<string, number>; ids: Set<string> }>();
  all.forEach((c) => c.failures.forEach((f) => {
    const k = f.tool === "Agent" ? `Agent|${f.error}` : f.tool;
    const g = groups.get(k) ?? { tool: f.tool, codes: new Map<string, number>(), ids: new Set<string>() };
    g.codes.set(f.error, (g.codes.get(f.error) ?? 0) + 1);
    g.ids.add(c.id);
    groups.set(k, g);
  }));
  [...groups.entries()].forEach(([k, g]) => {
    const codes = [...g.codes.entries()].sort((a, b) => b[1] - a[1]);
    const specific = codes.find(([c]) => c !== "Step failed" && c !== "Other") ?? codes[0];
    const ids = [...g.ids];
    const agentLevel = g.tool === "Agent";
    // An agent-level fault before the user says anything is a start-up problem, not a tool one.
    const atStart = agentLevel && ids.every((id) => !byId.get(id)?.userMsgs);
    const generic = agentLevel && /^(Error|SystemError|Other|Step failed|InternalServerError)$/i.test(specific[0]);
    const p: Play = generic ? {
      stage: atStart ? "open" : undefined,
      title: atStart ? "The agent hits a system error as the chat opens" : "The agent hits a system error",
      what: "The service stopped the conversation without a specific error code.",
      steps: ["Retry in the test pane to see if it repeats.", "Check that the agent is published and its connections are signed in.", "If it keeps happening, open a support ticket with the conversation id and time."],
      docs: [D.errors, D.system],
    } : playbook(label(g.tool), specific[0], kinds.get(g.tool) ?? null);
    out.push({
      id: `err:${k}`, stage: p.stage ?? (atStart ? "open" : agentLevel ? "act" : stageOfKind(kinds.get(g.tool) ?? null)), severity: sev(ids.length, p.severe), title: p.title.charAt(0).toUpperCase() + p.title.slice(1), what: p.what,
      evidence: [...codes.map(([c, n]) => (codes.length > 1 ? `${c} (${n})` : c)), ...(agentLevel ? [] : [g.tool])], ids,
      filter: agentLevel ? `err:Agent|${specific[0]}` : `tool:${g.tool}`, steps: p.steps, docs: p.docs,
      failAt: agentLevel ? undefined : g.tool,
    });
  });
  const unfinished = new Map<string, Set<string>>();
  all.forEach((c) => new Set(c.path.filter((p) => p.status === "started").map((p) => p.name)).forEach((name) => {
    if (!isUnfinished(c, name)) return;
    const s = unfinished.get(name) ?? new Set<string>();
    s.add(c.id);
    unfinished.set(name, s);
  }));
  [...unfinished.entries()].filter(([, s]) => s.size >= 2).forEach(([name, s]) => out.push({
    id: `unfinished:${name}`, stage: stageOfKind(kinds.get(name) ?? null), severity: "warning", title: `${label(name)} starts but never returns`,
    what: "No result was recorded. Users likely left while waiting, or the step hung.",
    evidence: ["No result", name], ids: [...s], filter: `unfinished:${name}`, failAt: name,
    steps: ["Open an example and check how long the user waited after this step started.", "Check the tool's run history for runs that didn't finish.", "Send a progress message before long steps."],
    docs: [kinds.get(name) === "agent" ? D.agents : D.flow, D.tools],
  }));

  const consent = all.filter((c) => c.consent);
  if (consent.length) {
    const names = [...new Set(consent.flatMap((c) => c.consentConnectors))].map((k) => k.replace(/^shared_/, ""));
    out.push({
      id: "consent", stage: "act", severity: sev(consent.length), title: "Users stop when asked to connect",
      what: "The agent asked users to allow a connection, and they didn't continue.",
      evidence: names, ids: consent.map((c) => c.id), filter: "consent",
      steps: ["If the tool doesn't need each user's identity, switch it to the maker's credentials.", "Otherwise, say up front why users will be asked to connect.", "Retest the first-run experience with a new user."],
      docs: [D.tools, D.connectors],
    });
  }

  const topicIssue = (re: RegExp, id: string, stage: Stage, severity: Severity, title: string, what: string, steps: string[], docs: Doc[]) => {
    const hits = talked.filter((c) => c.topics.some((t) => re.test(t)));
    if (hits.length < 2) return;
    const names = [...new Set(hits.flatMap((c) => c.topics.filter((t) => re.test(t))))];
    out.push({ id, stage, severity, title, what, evidence: names.map((n) => `${n} topic`), ids: hits.map((c) => c.id), filter: `topic:${names.join("|")}`, steps, docs, failAt: names[0] });
  };
  topicIssue(/^(Fallback|OnUnknownIntent)$/i, "fallback", "understand", "warning", "The agent doesn't understand some questions",
    "The fallback topic ran because nothing matched what the user asked.",
    ["Open the examples and note what users asked.", "Add a topic or trigger phrases for the common asks.", "Add a knowledge source so the agent can answer similar questions."], [D.topics, D.knowledge]);
  topicIssue(/^OnError$/i, "onerror", "answer", "warning", "Users see the error message",
    "The error topic ran, so the user got a generic error instead of an answer.",
    ["Open an example and find the step just before the error.", "Fix that step, then customize the error message with a next step for users."], [D.system, D.errors]);
  topicIssue(/^Conversationalboosting$/i, "boosting", "understand", "info", "Questions fall through to knowledge search",
    "No topic matched, so the agent answered from knowledge instead.",
    ["Check whether these answers were good enough.", "Create a topic for any question that needs a fixed answer."], [D.knowledge, D.topics]);

  const greeting = all.filter((c) => !c.userMsgs && !isAutonomous(c));
  if (all.length >= 5 && greeting.length / all.length >= 0.5)
    out.push({
      id: "greeting", stage: "open", severity: "warning", title: "Most people leave after the greeting",
      what: "The agent said hello, and the user never typed anything.",
      evidence: [`${Math.round((100 * greeting.length) / all.length)}% of sessions`], ids: greeting.map((c) => c.id), filter: "greeting",
      steps: ["Rewrite the greeting to say what the agent can help with.", "Offer two or three suggested prompts.", "Check whether the channel opens conversations on its own, for example when a Teams chat loads."],
      docs: [D.system, D.improve],
    });

  allTools.filter((t) => (t.p50 ?? 0) > 30_000 && t.calls >= 2).slice(0, 2).forEach((t) => out.push({
    id: `slow:${t.name}`, stage: stageOfKind(t.kind), severity: "warning", title: `${label(t.name)} keeps users waiting`,
    what: `Half of its calls take longer than ${ms(t.p50)}.`, evidence: [`${ms(t.p50)} typical`, plural(t.calls, "call")],
    ids: all.filter((c) => c.path.some((p) => p.name === t.name && (p.ms ?? 0) >= SLOW_MS)).map((c) => c.id), filter: `slowstep:${t.name}`, failAt: t.name,
    steps: ["Find the slowest part in the tool's run history.", "Send a progress message before the tool runs.", "Cache or narrow what the tool looks up."],
    docs: [t.kind === "agent" ? D.agents : D.flow],
  }));

  const people = talked.filter((c) => !isAutonomous(c));
  const lat: number[] = [];
  for (const c of people) for (const x of c.replyMs) lat.push(x);
  lat.sort((a, b) => a - b);
  const p50 = percentileSorted(lat, 50) ?? 0;
  if (lat.length >= 10 && p50 > 10_000) {
    const timed = people.flatMap((c) => c.turns ?? []).filter((t) => t.ms != null && t.ms >= SLOW_MS && t.stepMs != null);
    const own = timed.length > 0 && timed.filter(isAgentBound).length > timed.length / 2;
    out.push({
      id: "slow-replies", stage: "answer", severity: "warning", title: "Replies are slow",
      what: `A typical reply takes ${ms(p50)}.${own ? " Most of the wait is the agent planning and writing, not its tools." : ""}`,
      evidence: [`${ms(percentileSorted(lat, 95))} for the slowest 5%`],
      ids: people.filter(isSlowMedian).map((c) => c.id), filter: "slowmedian",
      steps: own
        ? ["Ask for shorter answers and tighten the instructions.", "Cut extra planning rounds, for example one search instead of two.", "Try a faster model, and send a progress message before long answers."]
        : ["Open the slowest examples and see which step takes longest.", "Trim knowledge sources and tools the agent rarely needs.", "Send a progress message during long steps."],
      docs: [D.improve],
    });
  }

  const rank = { danger: 0, warning: 1, info: 2 };
  // Hard failures before softer signals such as unfinished or slow steps.
  const soft = (i: Issue) => (/^(unfinished|slow)/.test(i.id) ? 1 : 0);
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || soft(a) - soft(b) || b.ids.length - a.ids.length);
}

/** Things to keep in mind when reading the results. Not problems to fix. */
export function caveats(all: ConversationDigest[]): string[] {
  const out: string[] = [];
  if (!all.length) return out;
  const design = all.filter((c) => c.design).length;
  if (design / all.length >= 0.5) out.push(`${Math.round((100 * design) / all.length)}% came from the test pane, not real users.`);
  const auto = all.filter(isAutonomous).length;
  if (auto / all.length >= 0.3) out.push(`${Math.round((100 * auto) / all.length)}% were started by triggers, not people.`);
  const t = all.map((c) => Date.parse(c.start)).sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; j < t.length; j++) { while (t[j] - t[i] > 5 * 60e3) i++; best = Math.max(best, j - i + 1); }
  if (all.length >= 50 && best / all.length >= 0.5) out.push(`${best} started within 5 minutes. This looks like a load test.`);
  return out;
}

/** How many conversations reach each stage. */
export function stageFlow(all: ConversationDigest[]): Record<Stage, number> {
  const talked = all.filter((c) => c.userMsgs > 0 || isAutonomous(c));
  return {
    open: all.length,
    understand: talked.length,
    act: talked.filter((c) => c.path.some((p) => p.status !== "topic" && stageOfKind(p.kind) === "act")).length,
    knowledge: talked.filter((c) => c.path.some((p) => p.status !== "topic" && stageOfKind(p.kind) === "knowledge")).length,
    agent: talked.filter((c) => c.path.some((p) => p.status !== "topic" && stageOfKind(p.kind) === "agent")).length,
    answer: talked.filter((c) => c.botMsgs > 0 && !c.toolFailure).length,
  };
}
