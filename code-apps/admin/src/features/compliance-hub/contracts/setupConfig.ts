import type { FeatureSetupConfig, KnownEnvironmentVariable } from '../../../shared/types/featureSetup';

export const CASE_SETTING_VARIABLES = {
  reviewSla: { schemaName: 'cat_CaseReviewSLA', displayName: 'Review SLA (business days)' },
  createCaseForAllAgents: { schemaName: 'cat_CreateCaseForAllAgents', displayName: 'Create a case for all agents' },
  adminApprovalBeforeNotice: { schemaName: 'cat_AdminApprovalBeforeMakerNotification', displayName: 'Admin approval before intake notice' },
  adminGroup: { schemaName: 'cat_GovernanceAdminAlias', displayName: 'Admin group object ID' },
  makersGroup: { schemaName: 'cat_AgentMakerTeamID', displayName: 'Makers group object ID' },
  emailNotifications: { schemaName: 'cat_SendCaseAlertsToMakerViaEmail', displayName: 'Email notifications' },
  teamsNotifications: { schemaName: 'cat_SendCaseAlertsToMakerViaTeams', displayName: 'Teams notifications' },
  digestFrequency: { schemaName: 'cat_CaseSummaryEmailFrequency', displayName: 'Digest frequency', options: ['None', 'DAILY', 'WEEKLY'] },
} as const satisfies Record<string, KnownEnvironmentVariable>;

export type CaseSettingKey = keyof typeof CASE_SETTING_VARIABLES;

/** Other environment variables that the compliance flows read. */
const FLOW_VARIABLES: readonly KnownEnvironmentVariable[] = [
  { schemaName: 'cat_RequireCaseForNoRisk', displayName: 'Require a case for agents with no risk' },
  { schemaName: 'cat_ComplianceDocumentationLink', displayName: 'Compliance documentation link' },
  { schemaName: 'cat_ComplianceSupportContactAlias', displayName: 'Compliance support contact alias' },
  { schemaName: 'cat_InstanceUrl', displayName: 'Instance URL' },
  { schemaName: 'cat_AppID', displayName: 'App ID' },
  { schemaName: 'cat_PowerAutomateEndpoint', displayName: 'Power Automate region', options: ['Commercial', 'GCC', 'GCC(High)', 'DoD'] },
];

/** Dependencies shown on the Compliance Hub Setup screen. */
export const COMPLIANCE_HUB_SETUP: FeatureSetupConfig = {
  id: 'compliance-hub',
  featureName: 'Compliance Hub',
  flowNamePrefixes: ['Agent Compliance |'],
  requiredFlows: [
    'Agent Compliance | Approve Case (Child)',
    'Agent Compliance | Compliance Scan',
    'Agent Compliance | Initialize Data',
    'Agent Compliance | Reject Case (Child)',
  ],
  connectionReferences: [
    {
      logicalName: 'cat_CopilotStudioAcceleratorDataverse',
      displayName: 'Copilot Studio Kit - Dataverse',
      connectorId: 'shared_commondataserviceforapps',
    },
    {
      logicalName: 'cat_CopilotStudioAcceleratorPowerPlatformforAdmins',
      displayName: 'Power Platform for Admins',
      connectorId: 'shared_powerplatformforadmins',
    },
    {
      logicalName: 'cat_sharedpowerplatformadminv2_ac233',
      displayName: 'Power Platform Admin V2',
      connectorId: 'shared_powerplatformadminv2',
    },
    { logicalName: 'cat_sharedapprovals_9d76b', displayName: 'Approvals', connectorId: 'shared_approvals' },
    { logicalName: 'cat_CopilotStudioKitOutlook', displayName: 'Office 365 Outlook', connectorId: 'shared_office365' },
    { logicalName: 'cat_sharedoffice365users_ceff6', displayName: 'Office 365 Users', connectorId: 'shared_office365users' },
    { logicalName: 'cat_sharedoffice365groups_a8194', displayName: 'Office 365 Groups', connectorId: 'shared_office365groups' },
    { logicalName: 'cat_sharedteams_1ef7e', displayName: 'Microsoft Teams', connectorId: 'shared_teams' },
  ],
  environmentVariables: [...Object.values(CASE_SETTING_VARIABLES), ...FLOW_VARIABLES],
  info: {
    connectionReferences:
      'Connections that the compliance flows use to read agents, send approvals and notify makers by email and in Microsoft Teams.',
    flows: 'Cloud flows that scan agents, manage compliance cases and notify makers. Turn them on before you run a compliance scan.',
    environmentVariables: 'Values that the compliance flows read. You can also change the case settings on the Compliance Hub Settings screen.',
  },
};
