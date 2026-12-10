import type { FeatureSetupConfig } from '../../../shared/types/featureSetup';
import { EVALUATION_FLOW_NAME, KIT_FLOW_NAME } from './model-assessment';

/** Dependencies shown on the Model Assessment Setup screen. */
export const MODEL_ASSESSMENT_SETUP: FeatureSetupConfig = {
  id: 'model-assessment',
  featureName: 'Model Assessment',
  flowNamePrefixes: ['Model Assessment |'],
  requiredFlows: [EVALUATION_FLOW_NAME, KIT_FLOW_NAME],
  connectionReferences: [
    {
      logicalName: 'cat_CopilotStudioAcceleratorDataverse',
      displayName: 'Copilot Studio Kit - Dataverse',
      connectorId: 'shared_commondataserviceforapps',
    },
    {
      logicalName: 'cat_CopilotStudioKitAutomatedTests',
      displayName: 'Copilot Agent Kit - Automated Tests',
      connectorId: 'shared_microsoftcopilotstudio',
    },
  ],
  info: {
    connectionReferences: 'Both assessment flows use the Dataverse connection. The Copilot Studio connection runs evaluations, and its user needs access to the agents you assess.',
    flows: 'Assessments start only while these flows are on. A run requested while a flow is off is not picked up later.',
  },
};
