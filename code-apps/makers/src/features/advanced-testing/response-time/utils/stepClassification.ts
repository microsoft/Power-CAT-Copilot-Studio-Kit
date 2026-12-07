/**
 * Step type and name rules for Run details / Compare runs. Adapted from Agent Debugger
 * (CopilotStudioKitAdmin/src/features/agent-debugger/utils/step-classification.ts: guessStepSubtitle, resolveStepName,
 * execTimeToMs) so both tools label steps the same way; trimmed to what a transcript alone provides (no botcomponent
 * lookups). Keep the two in step when the orchestrator adds step types.
 */
import type { RunStepKind } from "../models/types";

export interface StepClass {
  typeLabel: string;
  kind: RunStepKind;
}

const isConnectedAgent = (id: string) => id.includes("InvokeConnectedAgentTaskAction");
const isCustomPrompt = (id: string) => id.includes("InvokeAIBuilderModelTaskAction") || /^customprompt/i.test(id.split(".action.").pop() ?? "");

/** Connector actions are named "<prefix>.action.<Connector>-<Operation>"; flows have no dash. */
const isFlowAction = (id: string) => {
  const segment = id.includes(".action.") ? id.split(".action.").pop() ?? "" : "";
  return Boolean(segment) && !isConnectedAgent(id) && !/^[A-Za-z0-9]+-/.test(segment);
};

/** Step type from DynamicPlanStepTriggered's `type` when known, otherwise from the task dialog id. */
export function classifyStep(taskDialogId: string, stepType?: string): StepClass {
  const id = String(taskDialogId ?? "").trim();
  if (id === "P:CodeTool") return { typeLabel: "Code", kind: "tool" };
  if (id === "P:ReasonerTool") return { typeLabel: "Deep reasoning", kind: "reasoning" };

  const type = (stepType ?? "").trim();
  if (type && type !== "Unknown") {
    if (type === "Action" && isConnectedAgent(id)) return { typeLabel: "Connected agent", kind: "connectedAgent" };
    if (type === "Action" && isCustomPrompt(id)) return { typeLabel: "Custom Prompt", kind: "action" };
    if (type === "Action" && isFlowAction(id)) return { typeLabel: "Flow", kind: "action" };
    if (type === "Action") return { typeLabel: "Connector Action", kind: "action" };
    if (type === "KnowledgeSource") return { typeLabel: "Knowledge", kind: "knowledge" };
    if (type === "CustomTopic") return { typeLabel: "Topic", kind: "topic" };
    if (type === "LlmSkill") return { typeLabel: "Tool", kind: "tool" };
    if (type === "Agent") return { typeLabel: "Child agent", kind: "childAgent" };
    return { typeLabel: type, kind: "other" };
  }

  if (id.startsWith("MCP:")) return { typeLabel: "MCP tool", kind: "tool" };
  if (id.startsWith("P:UniversalSearchTool")) return { typeLabel: "Knowledge", kind: "knowledge" };
  if (id.startsWith("P:")) return { typeLabel: "Tool", kind: "tool" };
  if (isConnectedAgent(id)) return { typeLabel: "Connected agent", kind: "connectedAgent" };
  if (id.includes(".agent.")) return { typeLabel: "Child agent", kind: "childAgent" };
  if (id.includes(".topic.")) return { typeLabel: "Topic", kind: "topic" };
  if (isCustomPrompt(id)) return { typeLabel: "Custom Prompt", kind: "action" };
  if (isFlowAction(id)) return { typeLabel: "Flow", kind: "action" };
  if (id.includes(".action.")) return { typeLabel: "Connector Action", kind: "action" };
  return { typeLabel: "Step", kind: "other" };
}

/** "cr5a2_interviewAgent" / "InterviewAgent" / "CaptureContextTool" → "Interview agent" / "Capture context". */
export function humanizeName(raw: string): string {
  const leaf = raw.replace(/^[a-z0-9]+_(?=[A-Za-z])/, "");
  const words = leaf
    .replace(/Tool$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return raw;
  return words.map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : /^[A-Z0-9]+$/.test(w) ? w : w.toLowerCase())).join(" ");
}

/**
 * Name of a plan step from its task dialog id, as Agent Debugger's resolveStepName when the component's display name
 * isn't known (the display name, read from botcomponents, replaces it in the UI).
 */
export function stepName(taskDialogId: string): string {
  const id = String(taskDialogId ?? "").trim();
  if (id === "P:CodeTool") return "Code";
  if (id === "P:ReasonerTool") return "Reason with advanced model";
  if (id === "CAPIException") return "Content Filtered";
  if (id.startsWith("P:UniversalSearchTool")) return "Search Sources";
  if (id.startsWith("MCP:")) return id.split(":").pop() || id;
  const leaf = id.split(".").pop() ?? id;
  return leaf.replace(/-/g, " — ");
}

/** "hh:mm:ss.fffffff" → milliseconds (0 when missing or malformed). */
export function execTimeToMs(executionTime?: unknown): number {
  if (typeof executionTime !== "string" || !executionTime) return 0;
  const parts = executionTime.trim().split(":").map(Number);
  if (parts.length < 2 || parts.some((p) => !Number.isFinite(p))) return 0;
  const [h, m, s] = parts.length >= 3 ? parts.slice(-3) : [0, ...parts];
  return Math.round((h * 3600 + m * 60 + s) * 1000);
}
