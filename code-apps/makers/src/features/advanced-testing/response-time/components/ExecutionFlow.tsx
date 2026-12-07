import { Caption1, CardFooter, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import {
  Bot20Regular,
  BrainCircuit20Regular,
  BranchFork20Regular,
  ChatMultiple20Regular,
  Code20Regular,
  ErrorCircle16Regular,
  Flow20Regular,
  Play20Regular,
} from "@fluentui/react-icons";
import type { RunEvent, RunStep } from "../models/types";
import { stepColor } from "../utils/stepAppearance";
import type { ComponentNames } from "../utils/stepSources";
import { formatStepDuration, sourceList, stepDisplayName, unattributedMs } from "../utils/stepSources";
import { SLOWER_NOTE } from "../utils/compareRuns";
import { ClampedText } from "./shared";

/**
 * Execution flow of one run, laid out like Agent Debugger's (components/flow/WorkflowCanvas.tsx and
 * styles/design/workspace.css `.w-chain` / `.w-rnode` / `.w-agentgrp`): steps as rounded cards on a dotted canvas,
 * joined by connectors, with a child agent's steps inside its dashed box. It's the content of the "Execution flow" card
 * (RunCard), whose header holds the turn's time.
 * The cards are the ones Agent Debugger shows, named and typed the same way and in the same (transcript) order: MCP
 * servers, plan steps, Microsoft Copilot Harness tool calls and reasoning, and its untimed cards (variables, intents,
 * errors, condition branches, topics only node traces record). A child or connected agent is always a dashed agent card,
 * with a body only when its plan has steps. Below the flow, the turn's time no step covers (Agent Debugger's
 * "Unattributed time", mostly the orchestrator's model planning and writing the answer).
 */

const PORT = "7px";
/** Agent Debugger's reasoning colours (CopilotStudioKitAdmin/src/features/agent-debugger/theme/design-tokens.ts). */
const REASON_BORDER = "#E3008C";
const REASON_SURFACE = "#fff4fa";
const REASON_LABEL = "#9c0062";

const useStyles = makeStyles({
  // Grows when Compare runs stretches the cards of a row to one height, so every flow's footer lines up.
  canvas: {
    flexGrow: 1,
    backgroundImage: `radial-gradient(circle, ${tokens.colorNeutralStroke2} 1px, transparent 1px)`,
    backgroundSize: "18px 18px",
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalXXL,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
  },
  chain: { listStyleType: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", alignItems: "center" },
  item: { display: "flex", flexDirection: "column", alignItems: "center", width: "100%" },
  connector: { width: "1px", height: "24px", backgroundColor: tokens.colorNeutralForeground2, flexShrink: 0 },
  port: {
    position: "relative",
    "::before": { content: '""', position: "absolute", left: "50%", width: PORT, height: PORT, marginLeft: "-3.5px", borderRadius: "50%", backgroundColor: tokens.colorNeutralForeground2, zIndex: 1 },
    "::after": { content: '""', position: "absolute", left: "50%", width: PORT, height: PORT, marginLeft: "-3.5px", borderRadius: "50%", backgroundColor: tokens.colorNeutralForeground2, zIndex: 1 },
  },
  hasIn: { "::before": { top: "-4px" } },
  noIn: { "::before": { display: "none" } },
  hasOut: { "::after": { bottom: "-4px" } },
  noOut: { "::after": { display: "none" } },
  node: {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "360px",
    minHeight: "58px",
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    borderRadius: "18px",
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  failed: { border: `${tokens.strokeWidthThin} solid ${tokens.colorPaletteRedBorder2}` },
  glyph: {
    width: "28px", height: "28px", flexShrink: 0, display: "grid", placeItems: "center", borderRadius: tokens.borderRadiusMedium,
  },
  lines: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflowWrap: "anywhere" },
  name: { fontSize: tokens.fontSizeBase300, fontWeight: tokens.fontWeightSemibold, lineHeight: tokens.lineHeightBase300 },
  type: { color: tokens.colorNeutralForeground3 },
  empty: { color: tokens.colorNeutralForeground3, textAlign: "center" },
  footer: {
    display: "flex", justifyContent: "space-between", gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalS, paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM, paddingRight: tokens.spacingHorizontalM,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground2,
  },
  footerValue: { fontWeight: tokens.fontWeightSemibold, fontVariantNumeric: "tabular-nums" },
  note: { color: tokens.colorNeutralForeground2 },
  // Agent Debugger's reasoning box (styles/useFlowStyles.ts `reason`, theme/design-tokens.ts REASON_*): a dashed callout
  // instead of a card.
  reason: {
    boxSizing: "border-box", width: "100%", maxWidth: "360px",
    paddingTop: "10px", paddingBottom: "10px", paddingLeft: tokens.spacingHorizontalM, paddingRight: tokens.spacingHorizontalM,
    border: `${tokens.strokeWidthThin} dashed ${REASON_BORDER}`, borderRadius: "18px", backgroundColor: REASON_SURFACE,
    fontSize: tokens.fontSizeBase200, lineHeight: "18px", color: tokens.colorNeutralForeground2,
  },
  reasonHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: tokens.spacingHorizontalS },
  reasonText: { display: "flex", flexDirection: "column", marginTop: "2px" },
  reasonLabel: {
    display: "flex", alignItems: "center", columnGap: "4px", fontSize: "11px", textTransform: "uppercase", letterSpacing: ".03em",
    color: REASON_LABEL, fontWeight: tokens.fontWeightBold,
  },
  srOnly: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
  failedStatus: {
    display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXXS, flexShrink: 0,
    color: tokens.colorPaletteRedForeground1, fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold,
  },
  durStack: { display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 },
  dur: { fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground2, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  // A step slower than in the other compared runs: only its time changes colour (Fluent's warning foreground); the card
  // stays as in Agent Debugger.
  slow: { color: tokens.colorStatusWarningForeground3 },
  group: {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "416px",
    display: "flex",
    flexDirection: "column",
    borderRadius: "20px",
    border: `${tokens.strokeWidthThick} dashed ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  groupHead: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minHeight: "58px",
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
  },
  groupHeadWithBody: { borderBottom: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke2}` },
  groupType: { textTransform: "uppercase", letterSpacing: "0.02em", fontWeight: tokens.fontWeightSemibold },
  groupBody: {
    listStyleType: "none",
    margin: 0,
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalXXL,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    backgroundImage: `radial-gradient(circle, ${tokens.colorNeutralStroke2} 1px, transparent 1px)`,
    backgroundSize: "18px 18px",
  },
});

/** Agent Debugger's ActivityTypeIcon (components/ui/ActivityTypeIcon.tsx; MCP tools use the MCP server icon). */
function StepIcon({ type }: { type: string }) {
  if (type === "Code") return <Code20Regular aria-hidden />;
  if (type === "MCP server" || type === "MCP tool") return <Play20Regular aria-hidden />;
  if (type === "Flow" || type === "Connector Action" || type === "Skill") return <Flow20Regular aria-hidden />;
  if (type === "Deep reasoning" || type === "Reasoning") return <BrainCircuit20Regular aria-hidden />;
  if (type === "Connected agent" || type === "Child agent" || type === "Custom Prompt") return <Bot20Regular aria-hidden />;
  if (type === "Topic") return <ChatMultiple20Regular aria-hidden />;
  return <BranchFork20Regular aria-hidden />;
}

interface StepItem { kind: "step"; id: string; at: number; seq?: number; step: RunStep; children: RunStep[] }
interface EventItem { kind: "event"; id: string; at: number; seq?: number; event: RunEvent }
type FlowItem = StepItem | EventItem;

const isAgentStep = (step: RunStep) => step.typeLabel === "Child agent" || step.typeLabel === "Connected agent";

/**
 * Top-level steps, each with the nested steps that follow it (a child agent's plan), and the untimed cards, in transcript
 * order as Agent Debugger shows them; by time when the cards have no transcript position (Application Insights alone),
 * a card after a step that starts at the same moment.
 */
function flowItems(steps: RunStep[], events: RunEvent[]): FlowItem[] {
  const items: FlowItem[] = [];
  for (const step of steps) {
    const parent = items[items.length - 1];
    if (step.depth > 0 && parent?.kind === "step") parent.children.push(step);
    else items.push({ kind: "step", id: step.id, at: step.startMs, seq: step.seq, step, children: [] });
  }
  items.push(...events.map((event): EventItem => ({ kind: "event", id: event.id, at: event.atMs, seq: event.seq, event })));
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => (a.item.seq !== undefined && b.item.seq !== undefined ? a.item.seq - b.item.seq : 0)
      || a.item.at - b.item.at || Number(a.item.kind === "event") - Number(b.item.kind === "event") || a.i - b.i)
    .map((x) => x.item);
}

const identity = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Agent Debugger leaves out a topic card from node traces when a step already shows that topic, comparing the steps'
 * component display names too (a topic named "Vielen Dank" whose schema name ends in ThankYou).
 */
function withoutShownTopics(events: RunEvent[], steps: RunStep[], names: ComponentNames): RunEvent[] {
  const shown = steps.map((s) => identity(stepDisplayName(s, names))).filter(Boolean);
  return events.filter((e) => {
    const id = identity(e.name);
    return e.typeLabel !== "Topic" || !id || !shown.some((c) => c === id || c.endsWith(id));
  });
}

const glyphStyle = (typeLabel: string, kind: RunStep["kind"] = "other") => {
  const color = stepColor({ kind, typeLabel });
  return { color, backgroundColor: `color-mix(in srgb, ${color} 12%, white)` };
};

function NodeText({ step, notes, names }: { step: RunStep; notes: string[]; names: ComponentNames }) {
  const styles = useStyles();
  return (
    <span className={styles.lines}>
      <span className={styles.name}>{stepDisplayName(step, names)}</span>
      <Caption1 className={styles.type}>{step.typeLabel}</Caption1>
      {notes.filter((n) => n !== SLOWER_NOTE).map((n) => <Caption1 key={n} className={styles.note}>{n}</Caption1>)}
      {notes.includes(SLOWER_NOTE) && <span className={styles.srOnly}>{SLOWER_NOTE}</span>}
    </span>
  );
}

function Duration({ ms, slow = false }: { ms: number; slow?: boolean }) {
  const styles = useStyles();
  return (
    <span className={styles.durStack}>
      <span className={mergeClasses(styles.dur, slow && styles.slow)} title={slow ? SLOWER_NOTE : undefined}>{formatStepDuration(ms)}</span>
    </span>
  );
}

/** Hover text, as Agent Debugger's "<title> — <type>", plus the knowledge sources searched or tools of a server. */
const hoverText = (step: RunStep, names: ComponentNames, notes: string[] = []) =>
  [`${stepDisplayName(step, names)} — ${step.typeLabel}`, step.sources?.length ? sourceList(step.sources, names) : step.detail,
    notes.includes(SLOWER_NOTE) ? SLOWER_NOTE : undefined].filter(Boolean).join("\n");

function FailedStatus() {
  const styles = useStyles();
  return <span className={styles.failedStatus}><ErrorCircle16Regular aria-hidden />Failed</span>;
}

/**
 * A Microsoft Copilot Harness thought: Agent Debugger's REASONING box with how long the thought took and its text, cut
 * after 2 lines with Show more on the 3rd.
 */
function ReasoningNode({ step, notes, hasIn, hasOut }: { step: RunStep; notes: string[]; hasIn: boolean; hasOut: boolean }) {
  const styles = useStyles();
  const slow = notes.includes(SLOWER_NOTE);
  return (
    <div className={mergeClasses(styles.reason, styles.port, hasIn ? styles.hasIn : styles.noIn, hasOut ? styles.hasOut : styles.noOut)}>
      <span className={styles.reasonHead}>
        <strong className={styles.reasonLabel}><BrainCircuit20Regular aria-hidden />Reasoning</strong>
        <Duration ms={step.durationMs} slow={slow} />
      </span>
      {notes.filter((n) => n !== SLOWER_NOTE).map((n) => <Caption1 key={n} as="p" className={styles.note}>{n}</Caption1>)}
      {slow && <span className={styles.srOnly}>{SLOWER_NOTE}</span>}
      {step.thought && <span className={styles.reasonText}><ClampedText text={step.thought} lines={2} lineHeight="18px" /></span>}
    </div>
  );
}

function FlowNode({ step, notes, names, hasIn, hasOut }: {
  step: RunStep; notes: string[]; names: ComponentNames; hasIn: boolean; hasOut: boolean;
}) {
  const styles = useStyles();
  const slow = notes.includes(SLOWER_NOTE);
  if (step.typeLabel === "Reasoning") return <ReasoningNode step={step} notes={notes} hasIn={hasIn} hasOut={hasOut} />;
  return (
    <div title={hoverText(step, names, notes)}
      className={mergeClasses(styles.node, styles.port, hasIn ? styles.hasIn : styles.noIn, hasOut ? styles.hasOut : styles.noOut, step.failed && styles.failed)}>
      <span className={styles.glyph} style={glyphStyle(step.typeLabel, step.kind)}><StepIcon type={step.typeLabel} /></span>
      <NodeText step={step} notes={notes} names={names} />
      {step.failed && <FailedStatus />}
      <Duration ms={step.durationMs} slow={slow} />
    </div>
  );
}

/** A variable set, intent recognised or error: an untimed card, as in Agent Debugger. */
function EventNode({ event, hasIn, hasOut }: { event: RunEvent; hasIn: boolean; hasOut: boolean }) {
  const styles = useStyles();
  return (
    <div title={`${event.name} — ${event.typeLabel}`}
      className={mergeClasses(styles.node, styles.port, hasIn ? styles.hasIn : styles.noIn, hasOut ? styles.hasOut : styles.noOut, event.failed && styles.failed)}>
      <span className={styles.glyph} style={glyphStyle(event.typeLabel)}><StepIcon type={event.typeLabel} /></span>
      <span className={styles.lines}>
        <span className={styles.name}>{event.name}</span>
        <Caption1 className={styles.type}>{event.typeLabel}</Caption1>
      </span>
      {event.failed && <FailedStatus />}
    </div>
  );
}

function FlowGroup({ item, notes, names, hasIn, hasOut }: {
  item: StepItem; notes: Map<string, string[]>; names: ComponentNames; hasIn: boolean; hasOut: boolean;
}) {
  const styles = useStyles();
  const { step, children } = item;
  const color = stepColor(step);
  const stepNotes = notes.get(step.id) ?? [];
  const slow = stepNotes.includes(SLOWER_NOTE);
  return (
    <div className={mergeClasses(styles.group, styles.port, hasIn ? styles.hasIn : styles.noIn, hasOut ? styles.hasOut : styles.noOut)}
      style={{ borderColor: `color-mix(in srgb, ${color} 42%, ${tokens.colorNeutralStroke2})` }}>
      <div className={mergeClasses(styles.groupHead, children.length > 0 && styles.groupHeadWithBody)} title={hoverText(step, names, stepNotes)}>
        <span className={styles.glyph} style={glyphStyle(step.typeLabel, step.kind)}><StepIcon type={step.typeLabel} /></span>
        <span className={styles.lines}>
          <span className={styles.name}>{stepDisplayName(step, names)}</span>
          <Caption1 className={mergeClasses(styles.type, styles.groupType)}>
            {step.typeLabel}{children.length > 0 && ` · ${children.length} activit${children.length === 1 ? "y" : "ies"}`}
          </Caption1>
          {stepNotes.filter((n) => n !== SLOWER_NOTE).map((n) => <Caption1 key={n} className={styles.note}>{n}</Caption1>)}
          {slow && <span className={styles.srOnly}>{SLOWER_NOTE}</span>}
        </span>
        {step.failed && <FailedStatus />}
        <Duration ms={step.durationMs} slow={slow} />
      </div>
      {children.length > 0 && (
        <ol className={styles.groupBody} aria-label={`Steps inside ${stepDisplayName(step, names)}`}>
          {children.map((child, i) => (
            <li key={child.id} className={styles.item}>
              {i > 0 && <div className={styles.connector} aria-hidden />}
              <FlowNode step={child} notes={notes.get(child.id) ?? []} names={names} hasIn={i > 0} hasOut={i < children.length - 1} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

interface ExecutionFlowProps {
  steps: RunStep[];
  /** Untimed cards (variables, intents, errors), placed among the steps by time. */
  events?: RunEvent[];
  /** Accessible name of the step list, e.g. "Execution flow of Run003". */
  label: string;
  /** The turn's time (prompt → last reply), from the same source as the steps: the unattributed time is the rest. */
  totalMs: number | null;
  /** Extra notes per step id (Compare runs). */
  notes?: Map<string, string[]>;
  /** Display names of the components the steps ran. */
  names: ComponentNames;
}

/** One run's turn as Agent Debugger's execution flow: the canvas, then the unattributed time (a CardFooter). */
export function ExecutionFlow({ steps, events = [], label, totalMs, notes = new Map(), names }: ExecutionFlowProps) {
  const styles = useStyles();
  const items = flowItems(steps, withoutShownTopics(events, steps, names));
  return (
    <>
      <div className={styles.canvas}>
        {items.length === 0
          ? <Caption1 as="p" className={styles.empty}>No execution steps captured for this turn.</Caption1>
          : (
            <ol className={styles.chain} aria-label={label}>
              {items.map((item, i) => {
                const props = { names, hasIn: i > 0, hasOut: i < items.length - 1 };
                return (
                  <li key={item.id} className={styles.item}>
                    {i > 0 && <div className={styles.connector} aria-hidden />}
                    {item.kind === "event"
                      ? <EventNode event={item.event} hasIn={props.hasIn} hasOut={props.hasOut} />
                      : item.children.length > 0 || isAgentStep(item.step)
                        ? <FlowGroup item={item} notes={notes} {...props} />
                        : <FlowNode step={item.step} notes={notes.get(item.step.id) ?? []} {...props} />}
                  </li>
                );
              })}
            </ol>
          )}
      </div>
      {totalMs !== null && (
        <CardFooter className={styles.footer} action={<Caption1 className={styles.footerValue}>{formatStepDuration(unattributedMs(steps, totalMs))}</Caption1>}>
          <Caption1>Unattributed time</Caption1>
        </CardFooter>
      )}
    </>
  );
}
