// Where the analysis is: screens, tabs, periods and the places Back returns to.
import type { Period } from "../hooks/useAgentAnalysis";
import type { Filter } from "./analysis";
import type { Stage } from "./diagnose";

export type TabKey = "diagnose" | "errors" | "latency" | "feedback" | "sessions" | "prompts" | "ambiguous" | "unrecognized"
  | "usage" | "users" | "tools" | "knowledge" | "agents" | "skills" | "conversations" | "topics";
export type Scope = "conversation" | "agent";
/** Top navigation: the agents grid, one agent's analysis, or settings. */
export type Screen = "agents" | "analysis" | "settings";

/** Days from start to end, inclusive, both at local midnight. */
export interface DateRange { start: Date; end: Date }
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** The last 90 days, ending today. */
export function defaultRange(): DateRange {
  const end = midnight(new Date());
  return { start: new Date(end.getFullYear(), end.getMonth(), end.getDate() - 89), end };
}
/** Start at 00:00 and end at 23:59:59.999 local time, as ISO. */
export const periodOf = (r: DateRange): Period => ({
  since: midnight(r.start).toISOString(),
  until: new Date(r.end.getFullYear(), r.end.getMonth(), r.end.getDate(), 23, 59, 59, 999).toISOString(),
});
/** The local days a period covers. */
export const rangeOf = (p: Period): DateRange => ({ start: midnight(new Date(p.since)), end: midnight(new Date(p.until)) });

export const TAB_LABEL: Record<TabKey, string> = {
  diagnose: "Summary", errors: "Errors", latency: "Latency", feedback: "Feedback", sessions: "Sessions", prompts: "Prompts",
  ambiguous: "Ambiguous", unrecognized: "Fallbacks",
  conversations: "Conversations", tools: "Tools", knowledge: "Knowledge", agents: "Agents", skills: "Skills", topics: "Topics", usage: "General", users: "Users",
};
/** Older tab keys open the tab that now holds them. */
export const TAB_HOME: Partial<Record<TabKey, TabKey>> = { agents: "tools", skills: "tools", unrecognized: "topics", ambiguous: "topics" };

/** Everything that decides what the user is looking at. Going back restores one of these. */
export interface Place {
  scope: Scope;
  tab: TabKey;
  filter: Filter;
  bin: [number, number] | null;
  stage: Stage | null;
  issueId: string | null;
  conversationId: string | null;
  toolName: string | null;
  workspaceId: string | null;
}

export interface Crumb { place: Place; label: string; /** Pushed by a jump (a link that changes the page), not a tab click. */ jump: boolean }

export const pageKeyOf = (p: Place) => `${p.scope}|${p.tab}|${p.filter}|${p.bin?.[0] ?? ""}|${p.scope === "conversation" ? "ws" : ""}`;
export const hasDrawer = (p: Place) => !!(p.conversationId || p.toolName);

export const HOME: Place = { scope: "agent", tab: "usage", filter: "all", bin: null, stage: null, issueId: null, conversationId: null, toolName: null, workspaceId: null };
