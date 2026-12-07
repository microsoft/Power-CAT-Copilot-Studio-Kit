import { afterEach, describe, expect, it, vi } from "vitest";
import { runsLabel } from "../models/types";
import { preselect } from "../utils/promptList";
import { rankRecentPrompts } from "../utils/recentPrompts";

vi.mock("../services/dataverse/dataverseGateway", () => ({ CURRENT_ORG: "current", listRecords: vi.fn() }));

const { listRecords } = await import("../services/dataverse/dataverseGateway");
const { loadSettings, parseSetting } = await import("../services/dataverse/settings");
const listMock = vi.mocked(listRecords);

const DEF_PROMPTS = "11111111-0000-4000-8000-000000000001";
const DEF_RUNS = "11111111-0000-4000-8000-000000000002";
const definitions = [
  { environmentvariabledefinitionid: DEF_PROMPTS, schemaname: "cat_ResponseAnalyzerMaxPrompts", defaultvalue: "15" },
  { environmentvariabledefinitionid: DEF_RUNS, schemaname: "cat_ResponseAnalyzerRunCount", defaultvalue: "9" },
];

/** Definitions on the first call, value rows (current values) on the second. */
function mockRows(values: { environmentvariablevalueid: string; value: string; _environmentvariabledefinitionid_value: string }[]) {
  listMock.mockImplementation(async (_org: string, table: string) => (table === "environmentvariabledefinitions" ? definitions : values) as never);
}

describe("Response Analyzer settings", () => {
  afterEach(() => { listMock.mockReset(); });

  it("parses whole numbers within the limits and falls back to the defaults", () => {
    expect(parseSetting("runCount", "5")).toBe(5);
    expect(parseSetting("runCount", "1")).toBe(1);
    expect(parseSetting("runCount", "0")).toBe(1);
    expect(parseSetting("runCount", "16")).toBe(9);
    expect(parseSetting("runCount", "99")).toBe(9);
    expect(parseSetting("runCount", "abc")).toBe(9);
    expect(parseSetting("runCount", "")).toBe(9);
    expect(parseSetting("maxPrompts", "19.6")).toBe(20);
    expect(parseSetting("maxPrompts", "21")).toBe(20);
    expect(parseSetting("maxPrompts", null)).toBe(15);
  });

  it("uses the current values, else the definitions' default values", async () => {
    mockRows([{ environmentvariablevalueid: "v1", value: "6", _environmentvariabledefinitionid_value: DEF_RUNS }]);
    await expect(loadSettings()).resolves.toEqual({ maxPrompts: 15, runCount: 6 });
  });

  it("uses the defaults when the environment variables aren't installed or can't be read, and says so when they can't be read", async () => {
    listMock.mockResolvedValue([] as never);
    await expect(loadSettings()).resolves.toEqual({ maxPrompts: 15, runCount: 9 });
    listMock.mockRejectedValue(new Error("403"));
    await expect(loadSettings()).resolves.toEqual({
      maxPrompts: 15, runCount: 9,
      readError: "The Response Analyzer settings couldn't be loaded, so the defaults are used: up to 15 prompts and 9 runs.",
    });
  });
});

describe("limits from the settings", () => {
  it("labels the runs (all of them count)", () => {
    expect(runsLabel(9)).toBe("Run000–Run008");
    expect(runsLabel(12)).toBe("Run000–Run011");
    expect(runsLabel(3)).toBe("Run000–Run002");
  });

  it("pre-selects and ranks up to the Prompts per test setting", () => {
    const conversations = Array.from({ length: 30 }, (_, i) => [`question ${i}`, "thanks"]);
    const ranked = rankRecentPrompts(conversations, 25);
    expect(ranked).toHaveLength(25);
    expect(preselect(ranked, 20).size).toBe(20);
    expect(preselect(ranked).size).toBe(15);
  });
});
