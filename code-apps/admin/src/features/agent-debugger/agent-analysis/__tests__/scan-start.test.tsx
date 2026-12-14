// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ConversationDigest, SavedAnalysis } from "../models/AgentAnalysis";
import { reopenAgentScan, startAgentScan, useAgentScan } from "../hooks/useAgentAnalysis";

const server = vi.hoisted(() => ({
  started: false,
  finishStart: () => undefined as void,
  analysisHandler: null as (() => Promise<SavedAnalysis | null>) | null,
  loadAnalyzedCalls: [] as string[],
}));
vi.mock("../services/AgentAnalysisService", () => {
  const running = (): SavedAnalysis => ({
    id: "synthetic-analysis", botId: "synthetic-bot", run: null, from: "", to: "", conversations: 0, notAnalyzed: 0, conversationsInRange: 0, savedOn: "",
    status: "Running", pending: { run: "synthetic-run", from: "2026-01-01T00:00:00Z", to: "2026-01-08T00:00:00Z" },
    modifiedOn: new Date().toISOString(), by: "Sample analyst", mine: true,
  });
  return {
    agentAnalysisService: {
      // The row has the new run only once the start request has written it.
      analysis: async () => (server.analysisHandler ? server.analysisHandler() : server.started ? running() : null),
      startAnalysis: () => new Promise<SavedAnalysis>((resolve) => { server.finishStart = () => { server.started = true; resolve(running()); }; }),
      countAnalyzed: async () => 0,
      loadAnalyzed: async (_env: string, _agent: string, _a: SavedAnalysis, run: string) => {
        server.loadAnalyzedCalls.push(run);
        return [{ id: "d1", createdOn: "2026-01-08T00:00:00Z", digest: { id: "c1", start: "2026-01-07T00:00:00Z" } as ConversationDigest }];
      },
    },
    environmentProgress: { subscribe: () => () => undefined, get: () => ({ found: [], done: true }) },
  };
});

let host: HTMLDivElement;
let root: Root;

function Probe({ agent }: { agent: string | null }) {
  return <span data-status={useAgentScan("synthetic-env", agent).status} />;
}
const status = () => host.querySelector("span")?.getAttribute("data-status");
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  server.analysisHandler = null;
  server.loadAnalyzedCalls.length = 0;
  await act(async () => { root.unmount(); });
  host.remove();
});

it("follows a run started from the agents grid instead of showing the agent as not analyzed", async () => {
  await act(async () => { root.render(<Probe agent={null} />); });
  // Analyzing from the grid starts the run, then opens the agent, which reads its analysis while the start is still saving.
  startAgentScan("synthetic-env", "Sample agent", { since: "2026-01-01T00:00:00Z", until: "2026-01-08T00:00:00Z" });
  await act(async () => { root.render(<Probe agent="Sample agent" />); });
  await settle();
  expect(status()).toBe("running");
  await act(async () => { server.finishStart(); });
  await settle();
  expect(status()).toBe("running");
});

it("starts loading saved digests in parallel with the fresh analysis check when given a hint", async () => {
  const saved: SavedAnalysis = {
    id: "saved-analysis", botId: "bot-1", run: "run-42", from: "2026-01-01T00:00:00Z", to: "2026-01-08T00:00:00Z",
    conversations: 1, notAnalyzed: 0, conversationsInRange: 1, savedOn: "2026-01-08T00:00:00Z",
    status: "Succeeded", pending: null, modifiedOn: "2026-01-08T00:00:00Z", by: "Sample analyst", mine: true,
  };
  let resolveAnalysis!: (v: SavedAnalysis | null) => void;
  server.analysisHandler = () => new Promise<SavedAnalysis | null>((r) => { resolveAnalysis = r; });

  await act(async () => { root.render(<Probe agent={null} />); });
  reopenAgentScan("synthetic-env", "Prefetched agent", saved);
  await act(async () => { root.render(<Probe agent="Prefetched agent" />); });
  // Digest loading already started before service.analysis() resolved.
  expect(server.loadAnalyzedCalls).toEqual(["run-42"]);

  await act(async () => { resolveAnalysis(saved); });
  await settle();
  expect(status()).toBe("done");
  // Reused the prefetched promise instead of calling loadAnalyzed a second time.
  expect(server.loadAnalyzedCalls).toEqual(["run-42"]);
});
