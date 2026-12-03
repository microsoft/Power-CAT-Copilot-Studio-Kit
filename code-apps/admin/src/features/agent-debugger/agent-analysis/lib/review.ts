// Builds the rows for the review screen: one expandable row per problem, grouped the way Agent Review Center groups them.
import type { ConversationDigest } from "../models/AgentAnalysis";
import { SLOW_MS, isAgentBound, isAutonomous, type ToolStat } from "./analysis";
import { errorGroups, feedbackStats, isTrivialTopic, latency, promptStats, unrecognizedStats } from "./focus";
import { ms, plural } from "./format";

export type ReviewLens = "errors" | "latency" | "unrecognized" | "knowledge" | "feedback";
export const LENSES: ReviewLens[] = ["errors", "latency", "knowledge", "feedback"];
export type ReviewTone = "danger" | "warning" | "success";

export interface ReviewRow {
  key: string;
  title: string;
  tags: string[];
  tone: ReviewTone;
  toneLabel: string;
  /** Share of conversations hit, 0–100; omitted when it isn't meaningful. */
  share?: number;
  /** "3 occurrences", "12 of 19 calls slow", "Jul 24". */
  meta: string;
  last?: string;
  reported?: string;
  reportedLabel?: string;
  cause?: string;
  recommendation?: string;
  /** Conversation ids, newest first. */
  convs: string[];
  /** The user message to show beside each example. */
  asked: Record<string, string>;
  /** A short fact per example, such as how long it waited. */
  notes?: Record<string, string>;
}

export interface Review {
  metrics: { conversations: number; withErrors: number; errorTypes: number; occurrences: number; p50: number | null; p95: number | null; unrecognized: number; unrecognizedConvs: number; searches: number; answered: number };
  lenses: Record<ReviewLens, ReviewRow[]>;
}

/** Plain-language reading of each error class from classifyError: [title verb, cause, recommendation]. */
const ERR: Record<string, [string, string, string]> = {
  "HTTP 400": ["rejects the input", "A value the agent sent was missing or in the wrong format.", "Describe each input's format in the tool, for example dates or URLs, then retest with the same question."],
  "HTTP 401": ["can't sign in", "The connection's sign-in expired or was rejected.", "Reconnect the connection and retry."],
  "HTTP 403": ["isn't allowed", "The connection signed in, but that account has no access to this data.", "Check whose credentials the tool uses, then grant that account access or switch to one that has it."],
  "HTTP 404": ["can't find what it asked for", "The service couldn't find the record, table or column the agent asked for.", "Check the names in the tool's inputs, and let the agent look the item up instead of guessing it."],
  "HTTP 429": ["is throttled", "The service limited how often it can be called.", "Cut repeated calls, or add a retry with a short wait."],
  "HTTP 500": ["hits a service error", "The service failed while handling the request. Bad input can cause this too.", "Read the reported error for the field it couldn't read, and add a retry for short outages."],
  "HTTP 502": ["hits a gateway error", "A service between the agent and the tool failed.", "Retry later, and add a clear message for users when it still fails."],
  "HTTP 503": ["is unavailable", "The service was down or overloaded.", "Retry later, and add a clear message for users when it still fails."],
  Timeout: ["times out", "The call didn't finish within its time budget, so the agent gave up.", "Give it fewer steps per request, and tell the user the request is in progress."],
  Cancelled: ["is cancelled", "The agent stopped waiting, so the call was cancelled. This usually follows a timeout.", "Fix the timeout first; this error goes away with it."],
  Licence: ["needs a licence", "A required licence or service plan is missing for this user.", "Assign the plan named in the error, or remove the tool for users without it."],
  Consent: ["waits for consent", "The user had to approve the connection before it could run.", "Use the maker's credentials for the tool, or tell users to expect a consent prompt."],
  Unauthorized: ["can't sign in", "The connection's sign-in expired or was rejected.", "Reconnect the connection and retry."],
  Forbidden: ["isn't allowed", "That account has no access to this data.", "Grant the account access, or switch to one that has it."],
  "Not found": ["can't find what it asked for", "The service couldn't find what the agent asked for.", "Let the agent look the item up instead of guessing it."],
  Throttled: ["is throttled", "The service limited how often it can be called.", "Cut repeated calls, or add a retry with a short wait."],
  "Missing input": ["is missing an input", "A required input wasn't filled in.", "Make the input required in the tool, or tell the agent where to get it."],
  AdaptiveCardResponseInvalid: ["gets a card reply it can't read", "The user submitted an adaptive card, but the reply didn't match what the card node expected, often because a submit action has no data or id.", "Give every Action.Submit a data object, and check each input id matches the node's output variables."],
  DataLossPreventionViolation: ["is blocked by a data policy", "A data loss prevention policy in this environment blocks a connector or knowledge source the agent uses.", "Ask your admin to allow the connector in the policy, or remove it from the agent."],
  // Platform error codes, as Microsoft describes them in "Resolve Copilot Studio agent error codes".
  SystemError: ["hits a system error", "Copilot Studio failed while producing the reply. It doesn't say why, and it's often temporary, for example when the service is under high demand.", "Retry the same question. If it keeps happening, contact Microsoft support with an example conversation ID."],
  FlowActionTimedOut: ["times out", "An agent flow took more than 100 seconds to return to the agent.", "Find the slow action in the flow's run history, and move work that can finish later after the Return value(s) to Copilot Studio step."],
  FlowActionBadGateway: ["gets a flow error", "Power Automate returned HTTP 502: an action inside the flow failed, or the flow ended before it returned a response.", "Open the flow's run history, fix the failed action, and make sure every path returns a response to the agent."],
  ConnectorRequestFailure: ["gets an error from its connector", "The service behind the connector returned an HTTP error: 4xx means it rejected the request, 5xx means the service had a problem.", "Read the HTTP code and inner error in the reported message, then fix the input or retry later."],
  ConnectorActionBadRequest: ["is missing an input", "A required input wasn't filled in, or was in the wrong format.", "Make the input required in the tool, and describe its format so the agent fills it in."],
  AuthenticationNotConfigured: ["needs sign-in that isn't set up", "The agent uses something that requires user sign-in, but authentication isn't configured, or the channel doesn't support it.", "In Settings > Security > Authentication, choose Authenticate with Microsoft or Authenticate manually."],
  EnforcementMessageC2: ["is out of capacity", "The agent reached its message capacity or the pay-as-you-go limit, so it stopped answering.", "Add prepaid capacity or a pay-as-you-go plan; chat resumes within five minutes."],
  LatestPublishedVersionNotFound: ["has no published version", "The channel couldn't load a published version of the agent.", "Publish the agent."],
};

const KIND: Record<string, string> = { agent: "Connected agent", skill: "Skill", knowledge: "Knowledge", mcp: "MCP tool", action: "Action", tool: "Tool", connector: "Connector" };

/** Newest first. */
const byNewest = (cs: Map<string, ConversationDigest>, ids: Iterable<string>) =>
  [...new Set(ids)].filter((id) => cs.has(id)).sort((a, b) => cs.get(b)!.start.localeCompare(cs.get(a)!.start));

export function buildReview(all: ConversationDigest[], visible: ConversationDigest[], tools: ToolStat[]): Review {
  const byId = new Map(all.map((c) => [c.id, c]));
  const pct = (n: number) => (visible.length ? Math.max(1, Math.round((100 * n) / visible.length)) : 0);
  const firstText = (id: string, pick: (t: ConversationDigest["turns"][number]) => boolean) => {
    const turns = byId.get(id)?.turns ?? [];
    return (turns.find(pick) ?? turns.find((t) => t.text))?.text ?? "";
  };
  const askedBy = (ids: string[], pick: (t: ConversationDigest["turns"][number]) => boolean) =>
    Object.fromEntries(ids.map((id) => [id, firstText(id, pick)]));
  const toolBy = new Map(tools.map((t) => [t.name, t]));

  // Errors: one row per tool + error class.
  const groups = errorGroups(visible);
  const errors: ReviewRow[] = groups.map((g): ReviewRow => {
    const [verb, cause, recommendation] = ERR[g.error] ?? [`fails with ${g.error}`, `The platform returned ${g.error}.`, "Open an example to see the inputs and the step that failed."];
    const t = toolBy.get(g.tool);
    const kind = g.tool === "Agent" ? "Agent" : g.tool.startsWith("Topic: ") ? "Topic" : /MCP server/i.test(g.message ?? "") ? "MCP tool" : KIND[t?.kind ?? ""] ?? KIND[t?.source ?? ""] ?? "Tool";
    const convs = byNewest(byId, g.convs);
    return {
      key: `err:${g.tool}|${g.error}`, title: g.tool === "Agent" ? `The agent ${verb}` : g.tool.startsWith("Topic: ") ? `The ${g.tool.slice(7)} topic ${verb}` : `${g.tool} ${verb}`,
      tags: [kind, g.error], tone: "danger", toneLabel: "Error", share: pct(g.convs.length), meta: plural(g.count, "occurrence"), last: g.last,
      reported: g.message ?? undefined, cause, recommendation, convs, asked: askedBy(convs, (t) => !!t.failed),
    };
  }).sort((a, b) => b.convs.length - a.convs.length || (b.last ?? "").localeCompare(a.last ?? ""));

  // Latency: slow tools, then the slowest single replies. Runs started by a trigger are left out of reply times: no one waits for them.
  const people = visible.filter((c) => !isAutonomous(c));
  const lat = latency(people);
  const slowTools: ReviewRow[] = tools.filter((t) => t.slow > 0).sort((a, b) => b.slow - a.slow).map((t): ReviewRow => {
    const convs = byNewest(byId, visible.filter((c) => c.path.some((p) => p.name === t.name && (p.ms ?? 0) >= SLOW_MS)).map((c) => c.id));
    return {
      key: `slow:${t.name}`, title: `${t.name} keeps users waiting`, tags: [KIND[t.kind ?? ""] ?? KIND[t.source]], tone: "warning", toneLabel: "Slow",
      share: pct(convs.length), meta: `${t.slow} of ${plural(t.calls, "call")} slow`,
      cause: `Half of its calls take longer than ${ms(t.p50)}; the slowest 5% take ${ms(t.p95)}.`,
      recommendation: t.source === "agent" ? "Give the connected agent fewer steps per request, and send a progress message before it runs." : "Find the slowest part in the tool's run history, and send a progress message before it runs.",
      convs, asked: askedBy(convs, (x) => (x.ms ?? 0) >= SLOW_MS),
    };
  });
  // Slow replies where the steps took under half the wait are the agent's own planning and writing: one row for all of them.
  // The rest are grouped by the topic or step that answered, so many slow messages read as one problem.
  type Slow = { conv: string; text: string; ms: number; stepMs?: number };
  const byTopic = new Map<string, { replies: number; slow: Slow[] }>();
  const agentSlow: Slow[] = [];
  let replies = 0;
  for (const c of people)
    for (const t of c.turns ?? []) {
      if (t.ms == null || isTrivialTopic(t.topic)) continue;
      replies++;
      const g = byTopic.get(t.topic ?? "") ?? { replies: 0, slow: [] };
      g.replies++;
      byTopic.set(t.topic ?? "", g);
      if (t.ms < SLOW_MS) continue;
      const x = { conv: c.id, text: t.text || "", ms: t.ms, stepMs: t.stepMs };
      (isAgentBound(t) ? agentSlow : g.slow).push(x);
    }
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const examples = (slow: Slow[]) => {
    const worst = new Map<string, Slow>();
    for (const x of slow) if (x.ms > (worst.get(x.conv)?.ms ?? 0)) worst.set(x.conv, x);
    const convs = byNewest(byId, worst.keys());
    return {
      convs, asked: Object.fromEntries(convs.map((id) => [id, worst.get(id)!.text])),
      notes: Object.fromEntries(convs.map((id) => {
        const w = worst.get(id)!;
        return [id, w.stepMs != null ? `waited ${ms(w.ms)}, steps ran ${ms(w.stepMs)}` : `waited ${ms(w.ms)}`];
      })),
    };
  };
  const agentRows: ReviewRow[] = agentSlow.length ? [(() => {
    const ex = examples(agentSlow);
    const wait = sum(agentSlow.map((x) => x.ms)), steps = sum(agentSlow.map((x) => x.stepMs ?? 0));
    return {
      key: "turn:agent", title: "The agent takes long to plan and write its replies", tags: [], tone: "warning" as const, toneLabel: "Slow",
      share: pct(ex.convs.length), meta: `${agentSlow.length} of ${plural(replies, "reply", "replies")} over ${ms(SLOW_MS)}`,
      cause: `In these replies, tools, searches and topics ran for ${ms(steps / agentSlow.length)} of an average ${ms(wait / agentSlow.length)} wait `
        + `(${Math.round((100 * steps) / wait)}%). The rest was the agent planning its steps and writing the answer.`,
      recommendation: "Ask for shorter answers and tighten the instructions so the agent plans fewer rounds, or try a faster model. Send a message first so users know it's working.",
      ...ex,
    };
  })()] : [];
  const slowTurns: ReviewRow[] = [...byTopic].filter(([, g]) => g.slow.length > 0).sort((a, b) => b[1].slow.length - a[1].slow.length).map(([topic, g]): ReviewRow => {
    const ex = examples(g.slow);
    const waits = g.slow.map((x) => x.ms).sort((a, b) => a - b);
    const timed = g.slow.filter((x) => x.stepMs != null);
    // Only blame knowledge when its steps are measured and took most of the wait.
    const knowledge = /knowledge|search|boost/i.test(topic) && timed.length > 0;
    const split = timed.length ? ` Steps ran for ${ms(sum(timed.map((x) => x.stepMs!)) / timed.length)} of an average ${ms(sum(timed.map((x) => x.ms)) / timed.length)} wait.` : "";
    return {
      key: `turn:${topic}`, title: topic ? `Replies from ${topic} are slow` : "Replies are slow", tags: [], tone: "warning", toneLabel: "Slow",
      share: pct(ex.convs.length), meta: `${g.slow.length} of ${plural(g.replies, "reply", "replies")} over ${ms(SLOW_MS)}`,
      cause: `These replies took ${ms(waits[0])} to ${ms(waits[waits.length - 1])}. A typical reply takes ${ms(lat.p50)}.${split}`,
      recommendation: knowledge
        ? "Search fewer or smaller knowledge sources, and tell users the agent is looking it up."
        : "Open an example to find the slow step, and send a message before it so users know to wait.",
      ...ex,
    };
  });
  const turnRows = [...agentRows.map((r) => [r, agentSlow.length] as const), ...slowTurns.map((r) => [r, byTopic.get(r.key.slice(5))?.slow.length ?? 0] as const)]
    .sort((a, b) => b[1] - a[1]).map(([r]) => r);

  const unrec = unrecognizedStats(visible);
  const unrecognized: ReviewRow[] = unrec.map((u): ReviewRow => {
    const convs = byNewest(byId, u.convs);
    return {
      key: `un:${u.key}`, title: u.text, tags: u.how.map(([h]) => h), tone: "warning", toneLabel: "Fallback", share: pct(u.convs.length),
      meta: plural(u.count, "time"), last: u.last, reported: u.reply ?? undefined, reportedLabel: "Agent replied",
      cause: "No topic matched, so the agent fell back.", recommendation: "Add these words as trigger phrases to the topic that should answer, or turn on generative answers.",
      convs, asked: Object.fromEntries(convs.map((id) => [id, u.text])),
    };
  });

  const knowledge: ReviewRow[] = promptStats(visible).filter((p) => p.noAnswer > 0).sort((a, b) => b.noAnswer - a.noAnswer).map((p): ReviewRow => {
    const convs = byNewest(byId, p.noAnswerConvs);
    return {
      key: `kn:${p.key}`, title: p.text, tags: p.topics.slice(0, 1).map(([t]) => t), tone: "warning", toneLabel: "No answer", share: pct(p.noAnswerConvs.length),
      meta: `found nothing ${plural(p.noAnswer, "time")}`, last: p.noAnswerLast,
      cause: "Knowledge was searched but returned nothing usable.", recommendation: "Add a source that covers this question, or check that the existing source is indexed.",
      convs, asked: Object.fromEntries(convs.map((id) => [id, p.text])),
    };
  });

  const fb = feedbackStats(all);
  const feedback: ReviewRow[] = fb.items.map((f, i): ReviewRow => ({
    key: `fb:${f.conv}:${i}`, title: f.prompt || "No message", tags: [], tone: f.reaction === "dislike" ? "danger" : "success",
    toneLabel: f.reaction === "dislike" ? "Disliked" : "Liked", meta: "", last: f.start, reported: f.reply || undefined, reportedLabel: "Rated reply",
    cause: f.comment ? `User comment: ${f.comment}` : undefined, convs: [f.conv], asked: { [f.conv]: f.prompt },
  }));

  const searches = visible.reduce((n, c) => n + c.knowledge.answered + c.knowledge.missed, 0);
  return {
    metrics: {
      conversations: all.length,
      withErrors: visible.filter((c) => c.failures.length > 0).length, errorTypes: groups.length, occurrences: groups.reduce((n, g) => n + g.count, 0),
      p50: lat.p50, p95: lat.p95, unrecognized: unrec.reduce((n, u) => n + u.count, 0), unrecognizedConvs: new Set(unrec.flatMap((u) => u.convs)).size,
      searches, answered: visible.reduce((n, c) => n + c.knowledge.answered, 0),
    },
    lenses: { errors, latency: [...slowTools, ...turnRows], unrecognized, knowledge, feedback },
  };
}
