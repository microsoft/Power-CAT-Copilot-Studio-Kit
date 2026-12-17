// What the agent is set up with (bot components) versus what its conversations used.
import type { ConversationDigest, SetupItem } from "../models/AgentAnalysis";

export interface ComponentRow { name?: string; schemaname?: string; componenttype?: number; data?: string }

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const yaml = (data: string, key: string) => new RegExp(`^\\s*${key}:\\s*(.+?)\\s*$`, "m").exec(data)?.[1].replace(/^["']|["']$/g, "");
const cleanUrl = (u: string) => {
  let t = u;
  try { t = decodeURIComponent(u); } catch { /* keep as is */ }
  return t.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
};
const fileOf = (u: string) => cleanUrl(u).split("/").pop() || "";
const CALLABLE = /\.(action|tool|skill|agent|InvokeConnectedAgentTaskAction|component)\.(.+)$/;

/** One setup item per callable component and knowledge source; topics and settings are skipped. */
export function setupItem(r: ComponentRow): SetupItem | null {
  const schema = r.schemaname ?? "", data = r.data ?? "", name = r.name?.trim() || schema;
  const kind = yaml(data, "kind") ?? "";
  if (r.componenttype === 14) return { name, source: "knowledge", keys: [norm(schema)], file: cleanUrl(name) };
  if (r.componenttype === 16) {
    const site = yaml(data, "siteUrl") ?? yaml(data, "site");
    const url = site && /^https?:\/\//i.test(site) ? cleanUrl(site) : undefined;
    const file = url && /targetKind:\s*File/.test(data) ? fileOf(site!) : undefined;
    return { name, source: "knowledge", keys: [norm(schema)], url: file ? undefined : url, file };
  }
  if (r.componenttype !== 9 || schema.includes(".topic.") || kind === "AdaptiveDialog") return null;
  const tail = CALLABLE.exec(schema)?.[2] ?? "";
  const keys = new Set([schema, tail, tail.replace(/_[A-Za-z0-9]{3}$/, ""), name, yaml(data, "modelDisplayName"), yaml(data, "operationId"),
    yaml(data, "flowId"), yaml(data, "workflowId"), kind === "InlineAgentSkill" ? yaml(data, "name") : undefined]
    .filter((k): k is string => !!k && k !== "InvokeMCP").map(norm).filter((k) => k.length > 2));
  const source = schema.includes(".skill.") || kind === "InlineAgentSkill" ? "skill"
    : schema.includes(".agent.") || kind === "AgentDialog" || /InvokeConnectedAgent/.test(schema) || /kind:\s*(InvokeConnectedAgentTaskAction|ConnectedAgentTool)\b/.test(data) ? "agent" : "tool";
  return { name, source, keys: [...keys], mcp: kind === "McpTool" || undefined };
}

export interface SetupUse { item: SetupItem; convs: number }
export interface SetupUsage {
  /** Whether the analyzed conversations recorded calls; older saved digests didn't. */
  tracked: boolean;
  items: SetupUse[];
  /** MCP servers can't be told apart from their operations' names; true when some call matched nothing else. */
  mcpUnclear: boolean;
}

/** How many conversations used each setup item. Knowledge counts conversations whose searches returned one of its documents. */
export function setupUsage(setup: SetupItem[], cs: ConversationDigest[]): SetupUsage {
  const tracked = cs.length > 0 && cs.every((c) => Array.isArray(c.calls));
  const byKey = new Map<string, number[]>();
  setup.forEach((it, i) => { if (it.source !== "knowledge") for (const k of it.keys) byKey.set(k, [...(byKey.get(k) ?? []), i]); });
  const counts = setup.map(() => 0);
  let unmatched = false;
  for (const c of cs) {
    const hit = new Set<number>();
    for (const call of c.calls ?? []) {
      const found = call.split("|").flatMap((part) => byKey.get(norm(part)) ?? []);
      if (found.length) found.forEach((i) => hit.add(i));
      else unmatched = true;
    }
    const refs = (c.knowledge.refs ?? []).map((r) => ({ id: norm(r), url: /^https?:/i.test(r) ? cleanUrl(r) : "" }));
    if (refs.length)
      setup.forEach((it, i) => {
        if (it.source !== "knowledge") return;
        if (refs.some((r) => it.keys.includes(r.id) || (it.url && r.url && (r.url === it.url || r.url.startsWith(it.url + "/")))
          || (it.file && ((r.url && r.url.endsWith("/" + it.file)) || r.id === norm(it.file))))) hit.add(i);
      });
    hit.forEach((i) => counts[i]++);
  }
  return { tracked, items: setup.map((item, i) => ({ item, convs: counts[i] })), mcpUnclear: unmatched };
}

/** Knowledge sources whose documents can be recognized in a search result. */
export const traceable = (it: SetupItem) => !!(it.url || it.file);
