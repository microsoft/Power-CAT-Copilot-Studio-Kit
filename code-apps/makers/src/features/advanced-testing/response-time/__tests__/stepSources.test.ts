import { describe, expect, it } from "vitest";
import type { RunStep } from "../models/types";
import { readableComponentName, sourceList, stepDisplayName, stepSchemaNames, unattributedMs } from "../utils/stepSources";

const step = (over: Partial<RunStep>): RunStep => ({
  id: "s", name: "Step", typeLabel: "Tool", kind: "tool", startMs: 0, durationMs: 1, depth: 0, finished: true, failed: false, ...over,
});

describe("where a step ran", () => {
  it("makes schema names readable when the display name isn't known", () => {
    expect(readableComponentName("ppa_interviewAgent.action.WorkIQUserMCP-WorkIQUserPreview")).toBe("Work IQ User Preview");
    expect(readableComponentName("ppa_interviewAgent.topic.Resume_JobRoleJobApplication_xg_NqdiI54nj20epihD")).toBe("Resume Job Role Job Application");
    expect(readableComponentName("cr5a2_hiring.topic.StoreHours")).toBe("Store Hours");
  });

  it("shows knowledge sources and cited sources by name, otherwise the step's detail or type", () => {
    const names = { "a.topic.Faq_ab_Zz12345678": "Store FAQ" };
    expect(sourceList(["a.topic.Faq_ab_Zz12345678", "a.topic.Hours"], names)).toBe("Store FAQ, Hours");
    expect(sourceList(["a.x.A", "a.x.B", "a.x.C", "a.x.D", "a.x.E"], {})).toBe("A, B, C +2 more");
  });

  it("names a step after its component when the display name is known", () => {
    const s = step({ name: "Store Hours", component: "a.topic.StoreHours", sources: ["a.topic.Faq"] });
    expect(stepDisplayName(s, { "a.topic.StoreHours": "Store opening hours" })).toBe("Store opening hours");
    expect(stepDisplayName(s, {})).toBe("Store Hours");
    expect(stepSchemaNames([s, step({ sources: ["a.topic.Faq"] })])).toEqual(["a.topic.StoreHours", "a.topic.Faq"]);
  });
});

describe("unattributedMs", () => {
  it("is the turn's time no top-level step covers, counting overlapping steps once and leaving out nested ones", () => {
    const steps = [
      step({ startMs: 1000, durationMs: 2000 }),
      step({ startMs: 2500, durationMs: 1000 }),
      step({ startMs: 1200, durationMs: 9000, depth: 1 }),
      // Moved before the prompt or past the reply (transcript times shifted onto Application Insights'): clipped.
      step({ startMs: -500, durationMs: 700 }),
      step({ startMs: 9000, durationMs: 5000 }),
    ];
    expect(unattributedMs(steps, 10_000)).toBe(800 + 5500);
    expect(unattributedMs([], 3000)).toBe(3000);
  });
});
