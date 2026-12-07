/**
 * Checks that an agent configuration's Application Insights details work: the top custom event is read with them, and
 * they're valid only when one comes back. The Kit custom APIs answer a failed call with text that starts with "Error:"
 * (the Microsoft Entra or Application Insights status and response) instead of failing the request.
 */
import { describeAppInsightsFailure } from "./appInsightsErrors";
import type { AppInsightsFailure } from "./appInsightsErrors";

export const APP_INSIGHTS_CHECK_KQL = "customEvents | take 1";

/**
 * Why the Application Insights details can't be used, for the user: `message` is what went wrong and what to do,
 * `title` a short title, `reason` the service's own one-sentence error (`details`: its full text, not shown in Test connection).
 */
export interface AppInsightsCheckFailure {
  message: string;
  title?: string;
  reason?: string;
  details?: string;
  /** True only when trying again unchanged might help (not for wrong details). */
  retryable?: boolean;
}

const fromDescription = (f: AppInsightsFailure): AppInsightsCheckFailure => ({ message: f.summary, title: f.title, reason: f.reason, details: f.details, retryable: f.retryable });

const isServiceError = (text: string) => /^\s*Error\b/i.test(text);

/** True when a Kit custom API answered with its failure text ("Error: Unauthorized - …") instead of a result. */
export const isServiceErrorResponse = (response: unknown): response is string => typeof response === "string" && isServiceError(response);

/** The access token from cat_GenerateAppInsightsAccessToken's response (the token, or JSON with access_token). */
export function readAccessToken(response: unknown, next: string): { token: string } | { failure: AppInsightsCheckFailure } {
  const text = typeof response === "string" ? response.trim() : "";
  if (text && !isServiceError(text)) {
    if (!text.startsWith("{")) return { token: text };
    try {
      const body = JSON.parse(text) as { access_token?: unknown };
      if (typeof body.access_token === "string" && body.access_token) return { token: body.access_token };
    } catch {
      // Not a token: reported below.
    }
  }
  // Every token failure means the tenant ID, client ID or secret is wrong.
  const failure = fromDescription(describeAppInsightsFailure(`Token generation failed: ${text}`, next));
  return { failure: { ...failure, details: failure.details?.replace(/^Token generation failed:\s*/, "") || undefined } };
}

/** Null when the check query's response (cat_AppInsightsResponse) has at least one event, otherwise why it failed. */
export function checkQueryFailure(response: unknown, next: string): AppInsightsCheckFailure | null {
  const text = typeof response === "string" ? response : JSON.stringify(response ?? "");
  if (isServiceError(text)) return fromDescription(describeAppInsightsFailure(text, next));
  let rows: unknown;
  try {
    rows = (JSON.parse(text) as { tables?: { rows?: unknown[] }[] })?.tables?.[0]?.rows;
  } catch {
    rows = undefined;
  }
  if (!Array.isArray(rows)) {
    return {
      title: "Unexpected response",
      message: `Application Insights' answer couldn't be read. Check the Application Insights details, then ${next}.`,
      details: text || undefined,
    };
  }
  if (rows.length === 0) {
    return {
      title: "No events found",
      message: `Application Insights returned no events for this Application ID. Check that it's the resource the agent logs to, then ${next}.`,
    };
  }
  return null;
}

/** A failure of the call itself (e.g. the configuration-based query's plug-in error), as a check failure. */
export function checkCallFailure(error: unknown, next: string): AppInsightsCheckFailure {
  // The service's own text is in the error's technical details (the message is already a plain-language summary).
  const raw = (error as { details?: string } | null)?.details ?? (error instanceof Error ? error.message : String(error));
  return fromDescription(describeAppInsightsFailure(raw, next));
}
