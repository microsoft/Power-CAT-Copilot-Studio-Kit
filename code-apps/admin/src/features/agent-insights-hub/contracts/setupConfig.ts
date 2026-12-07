import type { FeatureSetupConfig } from "../../../shared/types/featureSetup";

/** Dependencies shown on the Agent Insights Hub Setup screen. */
export const AGENT_INSIGHTS_HUB_SETUP: FeatureSetupConfig = {
  id: "agent-insights-hub",
  featureName: "Agent Insights Hub",
  flowNamePrefixes: ["Agent Insights |"],
  requiredFlows: ["Agent Insights | Pull Agent Metrics (Child)"],
  connectionReferences: [
    {
      logicalName: "cat_CopilotStudioAcceleratorDataverse",
      displayName: "Copilot Studio Kit - Dataverse",
      connectorId: "shared_commondataserviceforapps",
    },
  ],
  environmentVariables: [
    {
      schemaName: "cat_PowerAutomateEndpoint",
      displayName: "Power Automate Region",
      options: ["Commercial", "GCC", "GCC(High)", "DoD"],
    },
  ],
  info: {
    flows: "Cloud flows that pull agent metrics during a sync. Turn them on before you run a sync.",
    environmentVariables: "The Power Automate region of this environment. The sync flows and the portal links on this screen use it.",
  },
};
