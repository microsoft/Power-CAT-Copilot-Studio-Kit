/**
 * What the Response Analyzer Setup page manages: the ResponseAnalyzer solution's environment variables,
 * connection references and flows.
 */
import type { SetupScope } from "../../setup/contracts/types";
import { REQUIRED_CRS } from "../../setup/services/connectionReferenceService";
import { MAX_PROMPTS_LIMITS, RUN_COUNT_LIMITS } from "../models/types";
import { SETTINGS_ENV_VARS } from "../services/dataverse/schema";

export const RESPONSE_ANALYZER_SETUP_SCOPE: SetupScope = {
  id: "response-analyzer",
  solutionName: "Response Analyzer",
  environmentVariables: [SETTINGS_ENV_VARS.maxPrompts, SETTINGS_ENV_VARS.runCount],
  numberLimits: {
    [SETTINGS_ENV_VARS.maxPrompts]: MAX_PROMPTS_LIMITS,
    [SETTINGS_ENV_VARS.runCount]: RUN_COUNT_LIMITS,
  },
  // The Copilot Studio Kit's own references of the connectors the flows use (the same ones Advanced Testing uses),
  // plus the Kit's Agents reference for the Microsoft Copilot Harness workflow. The feature has no references of its own.
  connectionReferences: [
    ...REQUIRED_CRS,
    {
      logicalName: "cat_CopilotStudioAcceleratorAgent",
      displayName: "Agent Review Tool | Agents",
      connectorId: "/providers/Microsoft.PowerApps/apis/shared_agentnode",
    },
  ],
  flows: [
    "Response Analyzer | Execute Runs Standard Harness",
    "Response Analyzer | Execute Runs Copilot Harness",
    // Child flow of the standard harness runner (reads the agent times); it must be on for the runner to run.
    "Response Analyzer | Enrich Agent Time (Child)",
  ],
  // Same wording as the environment variable definitions in the ResponseAnalyzer solution.
  environmentVariableLabels: {
    [SETTINGS_ENV_VARS.maxPrompts]: {
      displayName: "Response Analyzer Max Prompts",
      description: "Most prompts a maker can select for one Response Analyzer run (1-20).",
    },
    [SETTINGS_ENV_VARS.runCount]: {
      displayName: "Response Analyzer Run Count",
      description: "Number of runs per Response Analyzer run: each selected prompt is sent to the agent once in every run (1-9). Read by the runner flows when a run starts.",
    },
  },
};
