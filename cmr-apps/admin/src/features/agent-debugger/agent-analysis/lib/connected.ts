import type { ConversationDigest } from "../models/AgentAnalysis";
import { parseConversation, type TranscriptRow } from "./parseTranscript";

type AgentRef = { id: string; name: string; schema?: string };
const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

/**
 * Folds connected agents' transcripts into the conversations that called them. A connected agent writes its own
 * transcript, under its own bot, named "{conversationId}_…", so its failures and tool calls aren't in the caller's.
 * The caller's conversation count stays the same; the child's steps and failures are labelled "(via Agent)".
 * `children` are the child transcripts grouped per conversation; `digests` are changed in place.
 */
export function foldConnected(digests: ConversationDigest[], children: TranscriptRow[][], agents: AgentRef[]): ConversationDigest[] {
  const parents = digests.filter((d) => d.connectedConversation);
  const byId = new Map(agents.map((a) => [a.id.toLowerCase(), a.name]));
  const bySchema = new Map(agents.filter((a) => a.schema).map((a) => [a.schema!.toLowerCase(), a.name]));
  const label = (schema: string) => bySchema.get(schema.toLowerCase()) ?? schema;
  for (const d of parents) {
    // Steps logged by the caller name the connected agent by schema name.
    d.path = d.path.map((p) => (p.kind === "agent" && bySchema.has(p.name.toLowerCase()) ? { ...p, name: label(p.name) } : p));
    d.calls = d.calls?.map((c) => (bySchema.has(c.toLowerCase()) ? label(c) : c));
  }
  for (const g of children) {
    const head = g[0];
    const via = byId.get(String(head._bot_conversationtranscriptid_value ?? "").toLowerCase()) ?? "Connected agent";
    const name = head.name ?? "";
    const childStart = time(head.conversationstarttime ?? head.createdon);
    // A resumed conversation has several digests under one id: pick the latest that began before the child.
    const owner = parents
      .filter((d) => name.startsWith(d.connectedConversation + "_"))
      .sort((a, b) => time(b.start) - time(a.start))
      .find((d, _, all) => time(d.start) <= childStart || d === all[all.length - 1]);
    if (!owner) continue;
    const child = parseConversation(g, via);
    for (const f of child.failures) owner.failures.push({ ...f, tool: f.tool === "Agent" ? via : `${f.tool} (via ${via})` });
    for (const p of child.path) if (p.status !== "topic") owner.path.push({ ...p, name: `${p.name} (via ${via})` });
    if (child.toolFailure) {
      owner.toolFailure = true;
      // The caller's step is named for the tool, which can differ from the connected agent's own name.
      const agentSteps = owner.path.filter((p) => p.kind === "agent" && !p.name.endsWith(` (via ${via})`));
      const step = [...agentSteps].reverse().find((p) => p.name === via) ?? agentSteps[agentSteps.length - 1];
      if (step) step.status = "failed";
    }
  }
  return digests;
}
