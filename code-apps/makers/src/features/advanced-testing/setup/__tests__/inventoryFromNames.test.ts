import { describe, expect, it, vi } from "vitest";

vi.mock("../../../../generated/services/MicrosoftDataverseService", () => ({ MicrosoftDataverseService: {} }));

const { inventoryFromNames } = await import("../services/workflowService");
type Row = Parameters<typeof inventoryFromNames>[0][number];

const row = (name: string, extra: Partial<Row> = {}): Row => ({
  id: name, name, uniqueName: null, category: 5, kind: "cloud-flow", statecode: 0, statuscode: 1, isActive: false,
  isManaged: false, solutionId: null, componentState: 0, ...extra,
});

describe("inventoryFromNames (Setup scopes with their own flows)", () => {
  const names = ["Flow A", "Flow B", "Flow C"];

  it("lists the named flows in the given order as one orchestrated bucket", () => {
    const inv = inventoryFromNames([row("Flow C"), row("Flow A"), row("Flow B")], names);
    expect(inv.bucket2.map((r) => r.name)).toEqual(names);
    expect([inv.bucket1, inv.bucket3, inv.bucket4, inv.bucket5, inv.independent, inv.unexpected, inv.duplicates]).toEqual([[], [], [], [], [], [], []]);
    expect(inv.missing).toEqual([]);
  });

  it("reports missing flows and ignores deleted or unrelated rows", () => {
    const inv = inventoryFromNames([row("Flow A"), row("Flow B", { componentState: 2 }), row("Other")], names);
    expect(inv.bucket2.map((r) => r.name)).toEqual(["Flow A"]);
    expect(inv.missing).toEqual([{ bucket: "bucket-2", names: ["Flow B", "Flow C"] }]);
  });

  it("finds a flow still deployed under its former name, in the named flow's position", () => {
    const inv = inventoryFromNames([row("Old C"), row("Flow A"), row("Old B")], names, { "Flow B": "Old B", "Flow C": "Old C" });
    expect(inv.bucket2.map((r) => r.name)).toEqual(["Flow A", "Old B", "Old C"]);
    expect(inv.missing).toEqual([]);
  });
});
