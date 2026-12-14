import { describe, expect, it } from "vitest";
import { resolveStepName, RETURN_TO_MAIN_TASK_ID } from "../step-classification";
import { hasStepTiming, missingTimingLabel } from "../turn-timing";

describe("child agent hand-back step", () => {
  // Copilot Studio logs DynamicPlanStepTriggered for this tool but never DynamicPlanStepFinished.
  const handBack = { taskDialogId: RETURN_TO_MAIN_TASK_ID, triggeredAt: "2026-12-14T10:32:10.000Z" };

  it("has a readable name and no 'Unknown' duration", () => {
    expect(resolveStepName(handBack.taskDialogId)).toBe("Return to main agent");
    expect(hasStepTiming(handBack)).toBe(false);
    expect(missingTimingLabel(handBack.taskDialogId)).toBe("—");
  });

  it("still reports other steps without timing as Unknown", () => {
    expect(missingTimingLabel("crf88_agent.action.Office365Outlook-SendEmailV2")).toBe("Unknown");
  });
});
