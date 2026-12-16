import type { FeatureSetupConfig } from '../../../shared/types/featureSetup';

/** Dependencies shown on the Agent Change Tracker Setup screen. */
export const AGENT_CHANGE_TRACKER_SETUP: FeatureSetupConfig = {
  id: 'agent-change-tracker',
  featureName: 'Agent Change Tracker',
  flowNamePrefixes: ['Agent Change Tracker |'],
  connectionReferences: [
    {
      logicalName: 'cat_CopilotStudioAcceleratorDataverse',
      displayName: 'Copilot Studio Kit - Dataverse',
      connectorId: 'shared_commondataserviceforapps',
    },
  ],
  environmentVariables: [
    {
      schemaName: 'cat_AgentChangeTrackerBaseEnvironmentURL',
      displayName: 'Agent Change Tracker Base Environment URL',
    },
  ],
  info: {
    flows: 'Cloud flows that capture agent saves and process the change history. Turn them on to keep tracking up to date.',
    environmentVariables: 'The environment URL the change tracking flows use to read agent components.',
  },
};
