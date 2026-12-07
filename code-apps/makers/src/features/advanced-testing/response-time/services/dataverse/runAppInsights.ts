/**
 * Reads one run's execution flow for a run whose agent time comes from Application Insights: the conversation
 * transcript's cards (the same as Agent Debugger's) timed with Application Insights (withAppInsightsTimes). Application
 * Insights is read through the analysis's agent configuration (cat_ExecuteAppInsightsQueryWithConfig, which uses the
 * configuration's stored credentials), in this Kit.
 */
import type { AppInsightsStepsSource, RunSteps, RunStepsTarget } from "../../models/types";
import { isServiceErrorResponse } from "../../utils/appInsightsCheck";
import { describeAppInsightsFailure } from "../../utils/appInsightsErrors";
import { runStepsKql, withAppInsightsTimes } from "../../utils/appInsightsSteps";
import { CURRENT_ORG, DataverseError, performUnboundAction } from "./dataverseGateway";
import { rawErrorText } from "./dataverseErrors";
import { CONVERSATION_ID, GUID, loadRunSteps } from "./runTranscripts";

export async function loadAppInsightsRunSteps(target: RunStepsTarget, source: AppInsightsStepsSource): Promise<RunSteps> {
  // The run's saved details are incomplete (an old or edited row): nothing to read, and trying again can't help.
  const invalid = (what: string) => new DataverseError(`This run's steps can't be shown because its ${what} is missing or not valid.`, { retryable: false });
  if (!GUID.test(source.configId)) throw invalid("agent configuration");
  if (!CONVERSATION_ID.test(target.conversationId)) throw invalid("conversation");
  const sent = Date.parse(source.startedOn);
  if (!Number.isFinite(sent)) throw invalid("start time");
  // The transcript gives the cards; it's saved about 30 minutes after the conversation, and until then the steps
  // Application Insights logs are shown alone.
  const transcript = loadRunSteps(target).catch(() => null);
  let response: Record<string, unknown>;
  try {
    response = await performUnboundAction(CURRENT_ORG, "cat_ExecuteAppInsightsQueryWithConfig", {
      cat_CopilotConfigurationId: source.configId,
      cat_AppInsightsQuery: runStepsKql(target.conversationId, new Date(sent).toISOString()),
    });
  } catch (error) {
    throw appInsightsFailure(rawErrorText(error));
  }
  // The Kit custom API answers some failures as text ("Error: Unauthorized - …") instead of failing the call.
  if (isServiceErrorResponse(response.cat_AppInsightsResponse)) throw appInsightsFailure(response.cat_AppInsightsResponse);
  try {
    return withAppInsightsTimes(response.cat_AppInsightsResponse, await transcript);
  } catch (error) {
    throw appInsightsFailure(rawErrorText(error));
  }
}

/** The service's text is long plug-in exception output: a short message, with the text as technical details. */
function appInsightsFailure(raw: string): DataverseError {
  const { message, details, retryable } = describeAppInsightsFailure(raw);
  return new DataverseError(message, { details, retryable });
}
