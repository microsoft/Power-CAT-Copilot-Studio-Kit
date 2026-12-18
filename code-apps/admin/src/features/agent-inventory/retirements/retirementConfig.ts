/**
 * Model Retirements — settings that are not stored in Dataverse yet (MVP).
 * Values match the design prototype; move them to environment variables when Settings ships.
 */

/** Active impacts with a migration date within this many days are "Urgent". */
export const URGENT_DAYS = 7;

/** Usage history lookback, matching the retirement scan's 180-day snapshot. */
export const USAGE_LOOKBACK_DAYS = 180;

/**
 * Model Assessment deep link. Nothing environment-specific is stored here: at runtime the app finds the
 * Kit app that hosts Model Assessment in the current environment (by display name), takes its play URL
 * (environment id, app id and tenant id come from that URL and the signed-in context), and adds
 * `deeplink=<route>&environmentId=<agent env>&agentId=<agent bot id>`.
 * If no matching app is found, "Test in Model Assessment" is disabled and the panel still shows the values.
 */
export const MODEL_ASSESSMENT_APP_NAMES = [
  'Copilot Agent Kit for Makers',
  'Copilot Studio Kit for Makers',
  'Copilot Studio Kit Makers',
  'Copilot Studio Kit',
  'Copilot Agent Kit',
];

/** In-app route of Model Assessment, passed as the `deeplink` query parameter. */
export const MODEL_ASSESSMENT_ROUTE = '/advanced-testing/model-assessment';

/** Official guidance for owners without Kit access. */
export const MODEL_LIFECYCLE_GUIDANCE_URL =
  'https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/plan-agent-model-lifecycle';
export const SELECT_AGENT_MODEL_URL =
  'https://learn.microsoft.com/en-us/microsoft-copilot-studio/authoring-select-agent-model';

/** Owner email template. {{impacts}} retains the generated details and assessment links. */
export const OWNER_EMAIL_TEMPLATE =
  'Hello {{owner}},\n\nA model used by your agent is retiring. Please review the impact below, then test the planned '
  + 'replacement in Model Assessment with representative conversations before you publish the change.\n\n{{impacts}}';
export const EMAIL_TEMPLATE_VERSION = 'v1';

/** Agent models that are never flagged as retiring. */
export const EXCLUDED_AGENT_MODELS = ['default', 'microsoft365copilot'];