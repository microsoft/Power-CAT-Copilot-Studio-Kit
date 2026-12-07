/**
 * Errors of the feature's Dataverse and connector calls, in plain language for the people using the app: what couldn't
 * be done, why, and what to do. The service's own text is kept as technical details. No connector imports, so tests
 * that replace the gateway still get the real messages.
 */

export class DataverseError extends Error {
  /** False when trying again can't help (e.g. the request itself is invalid). */
  readonly retryable: boolean;
  /** The service's own error text, when the message is a plain-language summary of it (shown as technical details). */
  readonly details?: string;
  /** The plain-language reason only (e.g. "You may not have access…"), to reword the message for its context. */
  readonly reason?: string;
  constructor(message: string, options: { retryable?: boolean; details?: string; reason?: string } = {}) {
    super(message);
    this.name = "DataverseError";
    this.retryable = options.retryable ?? true;
    this.details = options.details;
    this.reason = options.reason;
  }
}

/** The plain-language reason for a service's error text, and whether trying again can help. */
export function describeServiceFailure(raw: string): { reason: string; retryable: boolean } {
  if (/\b(401|403)\b|Forbidden|Unauthori[sz]ed|privilege|prv[A-Z]\w+|AccessDenied|does not have permission|not have (the )?(required )?(access|permission)|principal user/i.test(raw)) {
    return { reason: "You may not have permission for this in this environment. Ask your administrator to give you access, then try again.", retryable: false };
  }
  if (/With I[dD] = .*Does Not Exist|record (was )?not found|0x80040217/i.test(raw)) {
    return { reason: "It may already have been deleted. Refresh the page.", retryable: false };
  }
  if (/Resource not found for the segment|Could not find a property named|0x80060888|0x80041103|\b404\b|Not ?Found/i.test(raw)) {
    return { reason: "This data isn't available in this environment: the Copilot Studio Kit may not be installed there, or may need to be updated.", retryable: false };
  }
  if (/\b429\b|Too ?Many ?Requests|throttl|rate limit/i.test(raw)) {
    return { reason: "The service is busy. Wait a minute, then try again.", retryable: true };
  }
  if (/Failed to fetch|NetworkError|network|timed? ?out|timeout|\b50[0234]\b|Service Unavailable|Bad Gateway|ECONN|offline/i.test(raw)) {
    return { reason: "The service couldn't be reached. Check your connection, then try again.", retryable: true };
  }
  if (/duplicate|0x80040237/i.test(raw)) {
    return { reason: "A record with the same details already exists.", retryable: false };
  }
  return { reason: "Try again. If it keeps failing, share the technical details with your administrator.", retryable: true };
}

/** The service's own error text of a caught error (its technical details, else its message). */
export function rawErrorText(error: unknown): string {
  const details = (error as { details?: unknown } | null)?.details;
  if (typeof details === "string" && details) return details;
  return error instanceof Error ? error.message : String(error ?? "");
}

/**
 * The error reworded for its context: "`subject` couldn't be loaded. <reason>" (e.g. "The agents in Dev couldn't be
 * loaded."), keeping its technical details and whether Retry can help.
 */
export function inContext(error: unknown, subject: string): DataverseError {
  const own = error as { reason?: unknown; retryable?: unknown } | null;
  const described = describeServiceFailure(rawErrorText(error));
  const reason = typeof own?.reason === "string" && own.reason ? own.reason : described.reason;
  const retryable = typeof own?.retryable === "boolean" ? own.retryable : described.retryable;
  return new DataverseError(`${subject} ${reason}`, { details: rawErrorText(error) || undefined, retryable, reason });
}
