/**
 * The first part of a service's error text, for an error's technical details. Kit custom APIs and plug-ins answer with
 * the whole .NET exception (type names, the quoted Microsoft Entra or Application Insights response, stack trace and
 * inner exceptions); only what failed and why is kept, e.g. "Token generation failed: Error: BadRequest - Bad Request.
 * AADSTS90002: Tenant '…' not found.".
 */
import { readableServiceText } from "./appInsightsErrors";

/** A JSON error body, a .NET exception, a stack trace or a quoted service response: text to shorten. */
const TRACE = /^\s*\{\s*\\?"error|Exception:|\r?\n\s*at\s|\\r\\n\s*at\s|---\s*End of inner exception|\bResponse:\s*(\\r\\n|\\n|\s)*[{[]/i;
/** Where the stack trace or the inner exceptions start. */
const STACK = /\r?\n\s*at\s|---\s*End of inner exception|--->\s*\(Inner Exception|\s+at\s+[A-Z]\w*(?:\.[\w<>`]+){2,}/;
/** Longest first part shown. */
const MAX_LENGTH = 300;

/** The message of a Dataverse or connector JSON error body ({"error":{"code","message"}}), when the text is one. */
function jsonErrorMessage(text: string): string | undefined {
  try {
    const body = JSON.parse(text) as { error?: { message?: unknown } | string; message?: unknown };
    const message = typeof body?.error === "object" && body.error ? body.error.message : body?.message;
    return typeof message === "string" ? message : undefined;
  } catch {
    return undefined;
  }
}

/** The first sentence of the response the exception quotes: Microsoft Entra's error_description, or its message. */
function quotedReason(response: string): string | undefined {
  const match = /"error_description"\s*:\s*"([^"]+)"/.exec(response) ?? /"message"\s*:\s*"([^"]+)"/.exec(response);
  return match?.[1].replace(/\s+/g, " ").split(/(?<=\.)\s/)[0]?.trim() || undefined;
}

/**
 * What failed and why, from a service's error text: a JSON error body's message, without the exception type names,
 * stack trace and inner exceptions, and with only the first sentence of the response it quotes. Other text is returned
 * as it is.
 */
export function shortServiceText(raw: string): string {
  if (!TRACE.test(raw)) return raw.trim();
  const message = jsonErrorMessage(raw.trim());
  let text = readableServiceText(message ?? raw);
  // Decoded already (not JSON any more): the body's wrapper around its message.
  if (message === undefined) {
    text = text.replace(/^\{\s*"error"\s*:\s*\{\s*(?:"code"\s*:\s*"[^"]*"\s*,\s*)?"message"\s*:\s*"/, "").replace(/"\s*\}\s*\}\s*$/, "");
  }
  const stack = text.search(STACK);
  if (stack >= 0) text = text.slice(0, stack);
  text = text
    .replace(/^\s*An error occurred in [\w.]+:\s*/i, "")
    .replace(/\b(?:[A-Za-z_]\w*\.)+[A-Za-z_]\w*Exception:\s*/g, "")
    .replace(/One or more errors occurred\.?\s*/gi, "")
    .replace(/\s*--->\s*/g, " ");
  const response = /\bResponse:/i.exec(text);
  if (response) {
    const reason = quotedReason(text.slice(response.index));
    const before = text.slice(0, response.index).replace(/[\s.:]+$/, "");
    text = reason ? `${before}. ${reason}` : before;
  }
  text = text.replace(/\s+/g, " ").trim();
  return text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH - 1).trimEnd()}…` : text;
}
