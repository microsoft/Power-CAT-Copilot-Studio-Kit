/**
 * Prompt calls that reached the agent but whose agent time couldn't be read (status "Not available"), and the most
 * common reason the Enrich Agent Time flow saved for them, so the results page can say why there are no statistics.
 */
import type { Benchmark } from "../models/types";

const REASON_PREFIX = /^\s*Agent time not found:\s*/i;

export interface MissingAgentTime {
  /** Calls that reached the agent but have no agent time (shown as n/a). */
  count: number;
  /** All calls that reached the agent (status success). */
  reachedAgent: number;
  /** All prompt calls of the run (prompts × runs), including failed calls and calls not sent. */
  totalCalls: number;
  /** The most common saved reason, without the "Agent time not found:" prefix; null when none was saved. */
  reason: string | null;
  /** The reason is a failed Application Insights query (credentials or access of the agent configuration). */
  appInsightsQueryFailed: boolean;
  /**
   * The query worked but Application Insights had no events for the conversations: the agent likely sends its telemetry
   * elsewhere (its Application Insights connection string isn't the agent configuration's resource), or none at all.
   */
  appInsightsNoData: boolean;
}

export function missingAgentTime(benchmark: Pick<Benchmark, "prompts">): MissingAgentTime {
  const reasons = new Map<string, number>();
  let count = 0;
  let reachedAgent = 0;
  let totalCalls = 0;
  for (const prompt of benchmark.prompts) {
    totalCalls += prompt.runs.length;
    for (const run of prompt.runs) {
      if (run.status !== "success") continue;
      reachedAgent += 1;
      if (run.agentMs !== null || run.agentTimeStatus !== "unavailable") continue;
      count += 1;
      const reason = (run.error ?? "").replace(REASON_PREFIX, "").trim();
      if (reason) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    }
  }
  const reason = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return {
    count, reachedAgent, totalCalls, reason,
    appInsightsQueryFailed: Boolean(reason && /Application Insights query failed/i.test(reason)),
    appInsightsNoData: Boolean(reason && /Application Insights had no events/i.test(reason)),
  };
}

/**
 * The calls without agent time, as the results page names them: "any of the 90 prompt calls" when none has one, "3 of the
 * 90 prompt calls" otherwise, with "that reached the agent" when other calls didn't (they failed or weren't sent).
 */
export function missingCallsPhrase({ count, reachedAgent, totalCalls }: Pick<MissingAgentTime, "count" | "reachedAgent" | "totalCalls">): string {
  const calls = reachedAgent === 1 ? "the prompt call" : `${count === reachedAgent ? "any" : count} of the ${reachedAgent} prompt calls`;
  return reachedAgent < totalCalls ? `${calls} that reached the agent` : calls;
}
