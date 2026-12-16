/**
 * Calls the AI Builder skill safety prompt straight from the app through the Dataverse connector's
 * bound Predict action (organization 'current'). No flow, no table, and no hardcoded id: the prompt is found by name in the current
 * environment. Runs as the signed-in admin, so the admin needs AI Builder access and the environment
 * needs AI Builder credits.
 */
import { MicrosoftDataverseService } from '../../../../generated/services/MicrosoftDataverseService';
import type { GroundedSkillFinding } from '../art/contracts';
import { buildPromptInputs, parseAiReview } from '../aiReview';
import type { AiReviewResult } from '../aiReview';
import { SKILL_REVIEW_PROMPT_NAME } from '../aiReviewConfig';
import type { Skill } from '../types';

const ORG = 'current';
let promptIdPromise: Promise<string | undefined> | undefined;

function errorText(error: unknown, fallback: string): string {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && message ? message : fallback;
}

/** The prompt's msdyn_aimodelid in this environment, looked up once per session by its name. */
export function findSkillReviewPromptId(): Promise<string | undefined> {
  promptIdPromise ??= (async () => {
    const name = SKILL_REVIEW_PROMPT_NAME.replace(/'/g, "''");
    const result = await MicrosoftDataverseService.ListRecordsWithOrganization(
      ORG, 'msdyn_aimodels', undefined, undefined, undefined, undefined,
      'msdyn_aimodelid,msdyn_name', `msdyn_name eq '${name}'`, undefined, undefined, undefined, 1,
    );
    if (!result.success) {
      promptIdPromise = undefined; // allow a retry later
      throw new Error(errorText(result.error, 'Could not look up the AI review prompt.'));
    }
    const rows = (result.data as { value?: { msdyn_aimodelid?: string }[] } | undefined)?.value ?? [];
    return rows[0]?.msdyn_aimodelid || undefined;
  })();
  return promptIdPromise;
}

export async function runAiSkillReview(skill: Skill, scannerFindings: GroundedSkillFinding[]): Promise<AiReviewResult> {
  const promptId = await findSkillReviewPromptId();
  if (!promptId) {
    throw new Error(`The AI Builder prompt "${SKILL_REVIEW_PROMPT_NAME}" was not found in this environment.`);
  }

  // GPT prompts need the caller context ("source"); without it AI Builder answers
  // "Eligible GptDynamicPrompt direct routing failed closed: MissingDirectContext".
  const item = {
    version: '2.0',
    source: JSON.stringify({
      consumptionSource: 'PowerApps',
      partnerSource: 'AIBuilder',
      consumptionSourceVersion: '1.0',
    }),
    requestv2: {
      '@odata.type': '#Microsoft.Dynamics.CRM.expando',
      ...buildPromptInputs(skill, scannerFindings),
    },
  };
  // Bound action with organization 'current' (same as the lookup above): PredictV2 has no organization
  // parameter and fails with "Invalid organization URL 'null'" when the connection has no default environment.
  const result = await MicrosoftDataverseService.PerformBoundActionWithOrganization(
    ORG, 'msdyn_aimodels', 'Microsoft.Dynamics.CRM.Predict', promptId, item,
  );
  if (!result.success) throw new Error(errorText(result.error, 'The AI review request failed.'));

  const review = parseAiReview(skill, result.data);
  if (!review) throw new Error('The AI review returned an answer that could not be read.');
  return review;
}
