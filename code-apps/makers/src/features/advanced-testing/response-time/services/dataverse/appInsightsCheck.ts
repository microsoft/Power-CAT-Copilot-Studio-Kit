/**
 * Checks Application Insights details before they're used (Save in the agent configuration panel, Start run with
 * Application Insights): the top custom event is read, and the details are valid only when one comes back.
 *  - Typed credentials: an access token is generated with them (cat_GenerateAppInsightsAccessToken) and the query run
 *    with it (cat_ExecuteAppInsightsQuery), in the Kit environment this app runs in. The short-lived token passes
 *    through the browser, where the secret was just typed.
 *  - A saved configuration: the query runs with its stored credentials on the server
 *    (cat_ExecuteAppInsightsQueryWithConfig), in this Kit (agent configurations always live in the app's own org).
 */
import type { AppInsightsCheckFailure } from "../../utils/appInsightsCheck";
import { APP_INSIGHTS_CHECK_KQL, checkCallFailure, checkQueryFailure, readAccessToken } from "../../utils/appInsightsCheck";
import { CURRENT_ORG, DataverseError, performUnboundAction } from "./dataverseGateway";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Application Insights details didn't return an event: they can't be saved or used. */
export class AppInsightsCheckError extends DataverseError {
  /** Short title, e.g. "Sign-in failed". */
  readonly title?: string;
  /** The service's own one-sentence error, shown on its own line. */
  readonly serviceReason?: string;
  constructor(failure: AppInsightsCheckFailure) {
    super(failure.message, { details: failure.details, retryable: failure.retryable ?? false });
    this.name = "AppInsightsCheckError";
    this.title = failure.title;
    this.serviceReason = failure.reason;
  }
}

async function call(org: string, action: string, params: Record<string, unknown>, next: string): Promise<unknown> {
  try {
    return (await performUnboundAction(org, action, params)).cat_AppInsightsResponse;
  } catch (error) {
    throw new AppInsightsCheckError(checkCallFailure(error, next));
  }
}

function assertEvents(response: unknown, next: string): void {
  const failure = checkQueryFailure(response, next);
  if (failure) throw new AppInsightsCheckError(failure);
}

/** Throws AppInsightsCheckError unless the typed credentials read an event from the Application Insights resource. */
export async function checkAppInsightsCredentials(
  credentials: { tenantId: string; clientId: string; secret: string; applicationId: string },
  next: string,
): Promise<void> {
  const tokenResponse = await call(CURRENT_ORG, "cat_GenerateAppInsightsAccessToken", {
    cat_AppInsightsTenantId: credentials.tenantId.trim(),
    cat_AppInsightsClientId: credentials.clientId.trim(),
    cat_AppInsightsClientSecret: credentials.secret,
  }, next);
  const token = readAccessToken(tokenResponse, next);
  if ("failure" in token) throw new AppInsightsCheckError(token.failure);
  assertEvents(await call(CURRENT_ORG, "cat_ExecuteAppInsightsQuery", {
    cat_AppInsightsAccessToken: token.token,
    cat_AppInsightsApplicationId: credentials.applicationId.trim(),
    cat_AppInsightsQuery: APP_INSIGHTS_CHECK_KQL,
  }, next), next);
}

/** Throws AppInsightsCheckError unless the saved agent configuration (in this Kit) reads an event. */
export async function checkAppInsightsConfiguration(configId: string, next: string): Promise<void> {
  if (!GUID.test(configId)) {
    throw new AppInsightsCheckError({ message: "The agent configuration couldn't be found. Select Update agent configuration to check it, then try again." });
  }
  assertEvents(await call(CURRENT_ORG, "cat_ExecuteAppInsightsQueryWithConfig", {
    cat_CopilotConfigurationId: configId,
    cat_AppInsightsQuery: APP_INSIGHTS_CHECK_KQL,
  }, next), next);
}
