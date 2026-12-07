/**
 * Where a step ran, for Run details and Compare runs: the knowledge sources it searched, the tool servers it connected,
 * the knowledge it cited, or its own topic / tool / agent — by the component's display name (botcomponents.name), or a
 * readable form of the schema name until (or when) the name can't be read.
 */
import type { RunStep } from "../models/types";

/** Display names by component schema name. */
export type ComponentNames = Record<string, string>;

const MAX_SOURCES_SHOWN = 3;

/** "ppa_interviewAgent.action.WorkIQUserMCP-WorkIQUserPreview" → "Work IQ User Preview"; drops the random id suffix of knowledge sources. */
export function readableComponentName(schemaName: string): string {
  let leaf = schemaName.split(".").pop() ?? schemaName;
  if (leaf.includes("-")) leaf = leaf.split("-").pop() ?? leaf;
  // Random ids end knowledge source schema names, e.g. "_xg_NqdiI54nj20epihD"; they contain digits, words don't.
  leaf = leaf.replace(/_[A-Za-z0-9]{1,4}_(?=[A-Za-z]*\d)[A-Za-z0-9]{8,}$/, "").replace(/_(?=[A-Za-z]*\d)[A-Za-z0-9]{16,}$/, "");
  const words = leaf
    .replace(/[_]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim();
  return words || schemaName;
}

export const componentName = (schemaName: string, names: ComponentNames) => names[schemaName] ?? readableComponentName(schemaName);

/** Every component schema name the steps refer to (for the display-name lookup). */
export function stepSchemaNames(steps: RunStep[]): string[] {
  return [...new Set(steps.flatMap((s) => [...(s.component ? [s.component] : []), ...(s.sources ?? [])]))];
}

/** The step's name: its component's display name when it ran one (topic, tool, agent), otherwise the parsed name. */
export function stepDisplayName(step: Pick<RunStep, "name" | "component">, names: ComponentNames): string {
  return step.component && names[step.component] ? names[step.component] : step.name;
}

/** "Resume job roles, FAQ +2 more" from schema names. */
export function sourceList(sources: string[], names: ComponentNames): string {
  const shown = sources.slice(0, MAX_SOURCES_SHOWN).map((s) => componentName(s, names));
  const more = sources.length - shown.length;
  return more > 0 ? `${shown.join(", ")} +${more} more` : shown.join(", ");
}

/**
 * Time of the turn no step covers, as Agent Debugger's "Unattributed time" (utils/turn-timing.ts unattributedIntervals):
 * the turn's time minus the time covered by at least one top-level step. The transcript and Application Insights don't
 * say what the agent did then (mostly its model planning and writing the answer); it isn't necessarily idle time.
 */
export function unattributedMs(steps: Pick<RunStep, "startMs" | "durationMs" | "depth">[], totalMs: number): number {
  const ranges = steps
    .filter((s) => s.depth === 0)
    .map((s) => [Math.max(0, s.startMs), Math.min(totalMs, s.startMs + s.durationMs)] as const)
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);
  let cursor = 0;
  let idle = 0;
  for (const [from, to] of ranges) {
    if (from > cursor) idle += from - cursor;
    cursor = Math.max(cursor, to);
  }
  return idle + Math.max(0, totalMs - cursor);
}

/** Duration as Agent Debugger writes it (utils/format-ms.ts): "205 ms", "6.30 s", "1m 50s". */
export function formatStepDuration(ms: number): string {
  const v = Math.max(0, ms);
  if (v < 1000) return `${Math.round(v)} ms`;
  if (v < 60_000) return `${(v / 1000).toFixed(2)} s`;
  return `${Math.floor(v / 60_000)}m ${Math.round((v % 60_000) / 1000)}s`;
}

