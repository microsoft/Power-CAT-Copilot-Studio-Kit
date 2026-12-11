/**
 * Model Retirements — settings that are not stored in Dataverse yet (MVP).
 * Values match the design prototype; move them to environment variables when Settings ships.
 */

/** Active impacts with a migration date within this many days are "Urgent". */
export const URGENT_DAYS = 7;

/**
 * Model Assessment deep link (Kit app, /advanced-testing/model-assessment). The owner link appends
 * `&environmentId=<envId>&agentId=<agentGuid>`, the two values the page reads to preselect the agent.
 * Leave empty to disable "Open in Model Assessment" (the panel still shows the values).
 *
 * TODO before release: this points at one tenant's Kit install (environment, app and tenant IDs).
 * Move it to an environment variable / Settings so each customer's install uses its own app.
 */
export const MODEL_ASSESSMENT_URL =
  'https://apps.powerapps.com/play/e/9580e99a-8025-e4d3-bee1-adc49e515415/app/8f15cb78-829b-4f53-84c2-761468533a6b'
  + '?tenantId=67c96cd6-4a95-46ee-ac9b-8ee13ae256c4&deeplink=%2Fadvanced-testing%2Fmodel-assessment';

/** Official guidance for owners without Kit access. */
export const MODEL_LIFECYCLE_GUIDANCE_URL =
  'https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/plan-agent-model-lifecycle';
export const SELECT_AGENT_MODEL_URL =
  'https://learn.microsoft.com/en-us/microsoft-copilot-studio/authoring-select-agent-model';

/** Owner email template. {{owner}} and {{agent}} are replaced. */
export const OWNER_EMAIL_TEMPLATE =
  'Hello {{owner}},\n\nA model used by your agent is retiring. Please review the impact below, then test the planned '
  + 'replacement in Model Assessment with representative conversations before you publish the change.';
export const EMAIL_TEMPLATE_VERSION = 'v1';

/** Agent models that are never flagged as retiring. */
export const EXCLUDED_AGENT_MODELS = ['default', 'microsoft365copilot'];
