// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  listRecords: vi.fn(),
  getEnvironments: vi.fn(),
}));

vi.mock("@microsoft/cmr-apps/app", () => ({ getContext: async () => ({ app: { environmentId: "env-current" } }) }));
vi.mock("../../services/dataverse-client", () => ({ getOrganizations: async () => ({ success: true, data: { value: [] } }) }));
vi.mock("../../../../data/services/MicrosoftDataverseService", () => ({
  MicrosoftDataverseService: { ListRecordsWithOrganization: calls.listRecords },
}));
vi.mock("../../../../data/services/PowerAppsforMakersService", () => ({
  PowerAppsforMakersService: { Get_Environments: calls.getEnvironments },
}));
vi.mock("../services/AnalysisStore", () => ({}));
vi.mock("../../services/live-agent-service", () => ({ rememberLiveAgents: () => undefined }));

const env = (id: string, name: string) => ({
  name: id,
  properties: { displayName: name, linkedEnvironmentMetadata: { instanceUrl: `https://${id}.example.crm.dynamics.com/` } },
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
  });
  calls.getEnvironments.mockResolvedValue({
    success: true,
    data: { value: [env("env-current", "Current"), env("env-slow", "Slow"), env("env-denied", "Denied"), env("env-broken", "Broken")] },
  });
  calls.listRecords.mockImplementation((url: string) => {
    if (url.includes("env-slow")) return new Promise((r) => setTimeout(() => r({ success: true, data: { value: [] } }), 10_000));
    if (url.includes("env-denied")) return Promise.resolve({ success: false, error: { message: "403 Forbidden" } });
    if (url.includes("env-broken")) return Promise.resolve({ success: false, error: { message: "Network error" } });
    return Promise.resolve({ success: true, data: { value: [] } });
  });
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("keeps environments that answer slowly, hides refusals, and rechecks environments that failed", async () => {
  const { agentAnalysisService, environmentProgress } = await import("../services/AgentAnalysisService");

  const first = agentAnalysisService.listEnvironments();
  await vi.advanceTimersByTimeAsync(0);
  expect((await first).map((e) => e.name)).toEqual(["Current"]);

  agentAnalysisService.checkAllEnvironments?.();
  await vi.advanceTimersByTimeAsync(11_000);

  expect(environmentProgress.get().done).toBe(true);
  expect(environmentProgress.get().found.map((e) => e.name)).toEqual(["Current", "Slow"]);
  // "Broken" didn't give a real answer, so the saved list is partial and the next visit checks again.
  expect(JSON.parse(localStorage.getItem("agentAnalysis.readableEnvironments") ?? "{}")).toEqual({ ids: ["env-current", "env-slow"], at: 0 });
});
