/**
 * Colour of each step type in the execution flow. Same data-visualisation slots as Agent Debugger
 * (CopilotStudioKitAdmin/src/features/agent-debugger/theme/component-colors.ts), so a step type looks the same in both
 * tools; the step's type is always written next to it, so colour is never the only cue.
 */
import type { RunStep } from "../models/types";

const SLOT = {
  data1: "#637CEF", data2: "#E3008C", data3: "#2AA0A4", data4: "#9373C0", data5: "#13A10E", data6: "#3A96DD", data7: "#CA5010",
  data8: "#57811B", data9: "#B146C2", data10: "#AE8C00", data11: "#004E8C", data12: "#C239B3", data16: "#8764B8",
  data13: "#986F0B", data14: "#D13438", data15: "#00B7C3", data18: "#8E562E", data19: "#005B70",
} as const;

const BY_TYPE: Record<string, string> = {
  Topic: SLOT.data1,
  Knowledge: SLOT.data5,
  Tool: SLOT.data6,
  "Connected agent": SLOT.data3,
  "Child agent": SLOT.data4,
  "Custom Prompt": SLOT.data9,
  Flow: "#8A8886",
  "Connector Action": SLOT.data8,
  Skill: SLOT.data10,
  "MCP server": SLOT.data11,
  "MCP tool": SLOT.data19,
  Code: SLOT.data2,
  "Deep reasoning": SLOT.data12,
  Reasoning: SLOT.data16,
  "Intent Recognition": SLOT.data15,
  "Variable assignment": SLOT.data18,
  "Condition branch": SLOT.data7,
  Error: SLOT.data14,
};

/** Agent Debugger's colour for the step's type (tool-server setup = MCP server, reasoning = chain of thought). */
export function stepColor(step: Pick<RunStep, "kind" | "typeLabel">): string {
  if (step.kind === "setup") return SLOT.data11;
  if (step.typeLabel.startsWith("Scope:")) return SLOT.data13;
  return BY_TYPE[step.typeLabel] ?? SLOT.data1;
}
