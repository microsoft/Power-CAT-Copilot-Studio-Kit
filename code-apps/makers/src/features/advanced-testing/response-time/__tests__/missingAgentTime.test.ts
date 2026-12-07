import { describe, expect, it } from "vitest";
import type { BenchmarkPrompt, PromptRunResult } from "../models/types";
import { missingAgentTime, missingCallsPhrase } from "../utils/missingAgentTime";

const APP_INSIGHTS_FAILED = "Agent time not found: Application Insights query failed: check the agent configuration (Application Insights client id, secret and access)";
const call = (status: PromptRunResult["status"], agentMs: number | null, agentTimeStatus: PromptRunResult["agentTimeStatus"], error: string | null = null): PromptRunResult => ({
  runIndex: 0, status, agentMs, agentTimeStatus, agentTimeSource: null, error,
});
const prompt = (runs: PromptRunResult[]): BenchmarkPrompt => ({ index: 0, text: "Hi", source: "manual", runs });

describe("missingAgentTime", () => {
  it("counts calls that reached the agent without an agent time and gives the most common reason", () => {
    const result = missingAgentTime({ prompts: [
      prompt([call("success", null, "unavailable", APP_INSIGHTS_FAILED), call("success", 1200, "done"), call("failed", null, "unavailable", "HTTP 500")]),
      prompt([call("success", null, "unavailable", APP_INSIGHTS_FAILED), call("success", null, "unavailable", "Agent time not found: no telemetry yet"), call("success", null, "pending")]),
    ] });
    expect(result).toEqual({
      count: 3,
      reachedAgent: 5,
      totalCalls: 6,
      reason: "Application Insights query failed: check the agent configuration (Application Insights client id, secret and access)",
      appInsightsQueryFailed: true,
      appInsightsNoData: false,
    });
  });

  it("flags Application Insights without events, so the page asks to verify the agent's connection string", () => {
    const noEvents = "Agent time not found: Application Insights had no events for this conversation. ";
    const result = missingAgentTime({ prompts: [prompt([call("success", null, "unavailable", noEvents), call("success", null, "unavailable", noEvents)])] });
    expect(result).toMatchObject({ count: 2, reason: "Application Insights had no events for this conversation.", appInsightsQueryFailed: false, appInsightsNoData: true });
  });

  it("reports nothing when every call that reached the agent has an agent time or is still waiting", () => {
    expect(missingAgentTime({ prompts: [prompt([call("success", 900, "done"), call("success", null, "pending"), call("timeout", null, "unavailable")])] }))
      .toEqual({ count: 0, reachedAgent: 2, totalCalls: 3, reason: null, appInsightsQueryFailed: false, appInsightsNoData: false });
  });
});

describe("missingCallsPhrase", () => {
  it("names the calls without agent time: any or some of them, and only those that reached the agent when others didn't", () => {
    expect(missingCallsPhrase({ count: 90, reachedAgent: 90, totalCalls: 90 })).toBe("any of the 90 prompt calls");
    expect(missingCallsPhrase({ count: 3, reachedAgent: 90, totalCalls: 90 })).toBe("3 of the 90 prompt calls");
    // Some calls failed or weren't sent (a cancelled run): the count is of the calls that reached the agent.
    expect(missingCallsPhrase({ count: 85, reachedAgent: 85, totalCalls: 90 })).toBe("any of the 85 prompt calls that reached the agent");
    expect(missingCallsPhrase({ count: 1, reachedAgent: 1, totalCalls: 1 })).toBe("the prompt call");
  });
});
