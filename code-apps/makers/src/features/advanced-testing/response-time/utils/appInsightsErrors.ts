/**
 * Plain-language messages for failures of the Kit custom API that queries Application Insights
 * (cat_ExecuteAppInsightsQueryWithConfig). Its errors are plug-in exception text with the Microsoft Entra or Application
 * Insights response JSON-escaped inside, often 1,000+ characters without spaces; the raw text is kept as technical details.
 */

/** Decodes the JSON escapes in the service's text (\u0022 → ", \r\n → line break) so the details are readable. */
export function readableServiceText(text: string): string {
  return text
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\r\\n|\\n/g, "\n")
    .replace(/\\"/g, "\"")
    .trim();
}

/** The response's error_description (Microsoft Entra or Application Insights), first sentence only, without its AADSTS code. */
function errorDescription(text: string): string | undefined {
  const match = /"error_description"\s*:\s*"([^"]+)"/.exec(text) ?? /"message"\s*:\s*"([^"]+)"/.exec(text);
  const first = match?.[1].replace(/\s+/g, " ").split(/(?<=\.)\s|\r?\n|\\r\\n/)[0]?.replace(/^AADSTS\d+:\s*/, "").trim();
  return first ? (first.length > 160 ? `${first.slice(0, 157)}…` : first) : undefined;
}

/** One Application Insights failure for the user: a short title, what went wrong and how to fix it, and the service's own reason. */
export interface AppInsightsFailure {
  /** Short title, e.g. "Sign-in failed". */
  title: string;
  /** What went wrong and what to do, in plain language (without the service's reason). */
  summary: string;
  /** The service's own one-sentence reason (Microsoft Entra or Application Insights), if it gave one. */
  reason?: string;
  /** `summary` plus "Error: <reason>", for places that show one line of text. */
  message: string;
  /** The decoded service text (technical details). */
  details: string;
  /** False for wrong details (credentials, access, application id): trying again can't help until they're fixed. */
  retryable: boolean;
}

/**
 * A short, plain-language description of an Application Insights failure. `next` is what to do once it's corrected
 * (e.g. "open this run again", "test the connection again").
 */
export function describeAppInsightsFailure(raw: string, next = "open this run again"): AppInsightsFailure {
  const details = readableServiceText(raw);
  const reason = errorDescription(details);
  const failure = (title: string, summary: string, retryable: boolean): AppInsightsFailure => ({
    title, summary, reason, message: reason ? `${summary} Error: ${reason}` : summary, details, retryable,
  });
  if (/token generation failed|AADSTS|invalid_client|invalid_request|unauthorized_client|invalid_grant/i.test(details)) {
    return failure("Sign-in failed",
      `No access token was issued with the Application Insights tenant ID, client ID and secret. Check that they're the app registration's values (the tenant ID is the Microsoft Entra tenant, not the environment ID), then ${next}.`,
      false);
  }
  if (/\b403\b|Forbidden|InsufficientAccess|AuthorizationFailed/i.test(details)) {
    return failure("No access to Application Insights",
      `The app registration can't read the Application Insights resource. Give it the Reader (or Monitoring Reader) role on the resource, then ${next}.`,
      false);
  }
  if (/\b404\b|PathNotFoundError|ApplicationNotFound|not found/i.test(details)) {
    return failure("Application ID not found",
      `No Application Insights resource has this Application ID. Copy it from the resource's API Access page in the Azure portal, then ${next}.`,
      false);
  }
  return failure("Application Insights couldn't be reached",
    "The request to Application Insights failed. Try again; if it keeps failing, check the Application Insights details in the agent configuration.",
    true);
}
