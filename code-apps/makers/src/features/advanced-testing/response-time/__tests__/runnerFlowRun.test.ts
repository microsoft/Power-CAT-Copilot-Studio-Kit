import { beforeEach, describe, expect, it, vi } from "vitest";

const { listRecords, baseUrl } = vi.hoisted(() => ({ listRecords: vi.fn(), baseUrl: vi.fn() }));
vi.mock("../services/dataverse/dataverseGateway", () => ({
  CURRENT_ORG: "current",
  listRecords: (...args: unknown[]) => listRecords(...args),
}));
vi.mock("../../../../generated/services/MicrosoftDataverseService", () => ({ MicrosoftDataverseService: {} }));
vi.mock("../../../../shared/services/copilotStudioUrl", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../shared/services/copilotStudioUrl")>()),
  getConfiguredPowerAutomateBaseUrl: () => baseUrl(),
}));

import { getPowerAutomateBaseUrlForEndpoint } from "../../../../shared/services/copilotStudioUrl";
import { loadRunnerFlowRun } from "../services/dataverse/runnerFlowRun";
import { flowRunUrl, matchRunnerRun, runNameFromLastError, runnerRunWindow } from "../utils/runnerFlowRun";
import type { AnalysisStart } from "../utils/runnerFlowRun";

const analysis = (id: string, startedOn: string, harness?: AnalysisStart["harness"]): AnalysisStart => ({ id, startedOn, harness });
const flowRun = (name: string, startTime: string) => ({ name, startTime });

describe("Runner flow run matching", () => {
  const a = analysis("a", "2026-05-01T10:00:00Z");

  it("takes the one run that started in the analysis's window", () => {
    const runs = [flowRun("earlier", "2026-05-01T09:59:00Z"), flowRun("run-a", "2026-05-01T10:00:20Z"), flowRun("later", "2026-05-01T10:10:01Z")];
    expect(matchRunnerRun(a, [], runs)).toBe("run-a");
  });

  it("gives no run when the window has none, or more runs than analyses", () => {
    expect(matchRunnerRun(a, [], [])).toBeNull();
    expect(matchRunnerRun(a, [], [flowRun("one", "2026-05-01T10:00:20Z"), flowRun("two", "2026-05-01T10:02:00Z")])).toBeNull();
  });

  it("matches analyses started close together to their runs in order, and only when each has a run", () => {
    const b = analysis("b", "2026-05-01T10:03:00Z");
    const separate = analysis("c", "2026-05-01T10:30:00Z");
    const runs = [flowRun("run-b", "2026-05-01T10:03:30Z"), flowRun("run-a", "2026-05-01T10:00:15Z"), flowRun("run-c", "2026-05-01T10:30:20Z")];
    expect(runnerRunWindow(a, [b, separate])).toEqual({ from: "2026-05-01T09:59:30.000Z", to: "2026-05-01T10:13:00.000Z" });
    expect(matchRunnerRun(a, [b, separate], runs)).toBe("run-a");
    expect(matchRunnerRun(b, [a, separate], runs)).toBe("run-b");
    expect(matchRunnerRun(a, [b], [runs[1]])).toBeNull();
    expect(matchRunnerRun(b, [a], [runs[1]])).toBeNull();
  });

  it("leaves out analyses of the other runner flow", () => {
    const copilot = analysis("g", "2026-05-01T10:01:00Z", "githubCopilot");
    expect(matchRunnerRun(a, [copilot], [flowRun("run-a", "2026-05-01T10:00:15Z")])).toBe("run-a");
    expect(matchRunnerRun(copilot, [a], [flowRun("run-g", "2026-05-01T10:01:10Z")])).toBe("run-g");
  });

  it("reads the run named at the end of a failed analysis's error", () => {
    expect(runNameFromLastError("Run 6 failed at Save_prompt_result: Forbidden. Flow run: 08584000000000000000000000000CU01")).toBe("08584000000000000000000000000CU01");
    expect(runNameFromLastError("The runs stopped unexpectedly: no details Flow run: 08584000000000000000000000000CU02")).toBe("08584000000000000000000000000CU02");
    expect(runNameFromLastError("Run 2 failed. Flow run: ")).toBeNull();
    expect(runNameFromLastError(null)).toBeNull();
  });
});

describe("Flow run links", () => {
  it("opens a run in the environment's flow in Power Automate", () => {
    expect(flowRunUrl("https://make.powerautomate.com/", "env-1", "flow-1", "run-1")).toBe("https://make.powerautomate.com/environments/env-1/flows/flow-1/runs/run-1");
  });

  it("uses the Power Automate portal of the configured cloud, Commercial otherwise", () => {
    expect(getPowerAutomateBaseUrlForEndpoint("GCC")).toBe("https://make.gov.powerautomate.us");
    expect(getPowerAutomateBaseUrlForEndpoint("GCC (High)")).toBe("https://make.high.powerautomate.us");
    expect(getPowerAutomateBaseUrlForEndpoint("gcc_high")).toBe("https://make.high.powerautomate.us");
    expect(getPowerAutomateBaseUrlForEndpoint("DoD")).toBe("https://make.powerautomate.appsplatform.us");
    expect(getPowerAutomateBaseUrlForEndpoint("Commercial")).toBe("https://make.powerautomate.com");
    expect(getPowerAutomateBaseUrlForEndpoint(undefined)).toBe("https://make.powerautomate.com");
    expect(getPowerAutomateBaseUrlForEndpoint("unknown")).toBe("https://make.powerautomate.com");
  });
});

describe("loadRunnerFlowRun", () => {
  const FLOW = "11111111-2222-3333-4444-555555555555";
  const OTHER_FLOW = "66666666-7777-8888-9999-000000000000";
  const HISTORY = `https://make.gov.powerautomate.us/environments/env-1/flows/${FLOW}/runs`;
  const copilot = analysis("g", "2026-05-01T10:00:00Z", "githubCopilot");
  const reads = (entitySet: string) => listRecords.mock.calls.filter((c) => c[1] === entitySet).map((c) => c[2] as { filter: string });
  const respond = (workflows: unknown[], flowRuns: unknown[] | Error) => listRecords.mockImplementation(async (_org: string, entitySet: string) => {
    if (entitySet === "workflows") return workflows;
    if (flowRuns instanceof Error) throw flowRuns;
    return flowRuns;
  });

  beforeEach(() => {
    listRecords.mockReset();
    baseUrl.mockResolvedValue("https://make.gov.powerautomate.us");
  });

  it("links to the analysis's run of its harness's runner flow", async () => {
    respond([{ workflowid: FLOW.toUpperCase(), statecode: 1 }], [{ name: "run-g", starttime: "2026-05-01T10:00:20Z" }]);
    await expect(loadRunnerFlowRun("env-1", copilot, [])).resolves.toEqual({ url: `${HISTORY}/run-g`, matched: true });
    expect(reads("workflows")[0].filter).toBe("type eq 1 and category eq 5 and name eq 'Response Analyzer | Execute Runs Copilot Harness'");
    expect(reads("flowruns")[0].filter).toBe(`workflowid eq '${FLOW}' and starttime ge 2026-05-01T09:59:30.000Z and starttime le 2026-05-01T10:10:00.000Z`);
  });

  it("uses the run named in a failed analysis's error without reading the run history", async () => {
    respond([{ workflowid: FLOW, statecode: 1 }], []);
    const failed = { ...analysis("s", "2026-05-01T10:00:00Z"), lastError: "Run 3 failed at Save_progress: Forbidden. Flow run: 08584000000000000000000000000CU03" };
    await expect(loadRunnerFlowRun("env-1", failed, [])).resolves.toEqual({ url: `${HISTORY}/08584000000000000000000000000CU03`, matched: true });
    expect(reads("workflows")[0].filter).toContain("name eq 'Response Analyzer | Execute Runs Standard Harness'");
    expect(reads("flowruns")).toHaveLength(0);
  });

  it("opens the flow's run history when the runs can't be read or told apart", async () => {
    respond([{ workflowid: FLOW, statecode: 1 }], new Error("No read access to Flow Run"));
    await expect(loadRunnerFlowRun("env-1", copilot, [])).resolves.toEqual({ url: HISTORY, matched: false });
    respond([{ workflowid: FLOW, statecode: 1 }], [{ name: "one", starttime: "2026-05-01T10:00:20Z" }, { name: "two", starttime: "2026-05-01T10:01:00Z" }]);
    await expect(loadRunnerFlowRun("env-1", copilot, [])).resolves.toEqual({ url: HISTORY, matched: false });
  });

  it("uses the runner flow that is turned on when several have its name, and gives no link without one", async () => {
    respond([{ workflowid: OTHER_FLOW, statecode: 0 }, { workflowid: FLOW, statecode: 1 }], []);
    await expect(loadRunnerFlowRun("env-1", copilot, [])).resolves.toEqual({ url: HISTORY, matched: false });
    respond([], []);
    await expect(loadRunnerFlowRun("env-1", copilot, [])).resolves.toBeNull();
    respond([{ workflowid: OTHER_FLOW, statecode: 1 }, { workflowid: FLOW, statecode: 1 }], []);
    await expect(loadRunnerFlowRun("env-1", copilot, [])).resolves.toBeNull();
  });
});
