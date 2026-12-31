export type CaseStatus =
  | 'Open'
  | 'Submitted'
  | 'Approved'
  | 'Rejected'
  | 'Expired'
  | 'Closed'
  | 'Deleted'
  | 'Not sent'
  | 'Quarantined'
  | 'Unknown';

export type RiskLevel = 'No risk' | 'Low' | 'Medium' | 'High' | 'None' | 'Unknown';

/** Case actions that a Dataverse action hands to a compliance flow, which updates the case when it runs. */
export type CaseAction = 'send-intake' | 'quarantine' | 'unquarantine' | 'delete';

export type EnforcementAction = 'Quarantine' | 'Manual' | 'Delete' | 'Unknown';

export interface ComplianceCaseAgent {
  /** Agent Details row id, used for the in-app agent link. */
  detailsId?: string;
  agentId?: string;
  name?: string;
  environmentId?: string;
  environmentName?: string;
  createdBy?: string;
  createdByUpn?: string;
}

export interface ComplianceCase {
  id: string;
  caseNumber: string;
  agentName: string;
  agentId?: string;
  agent?: ComplianceCaseAgent;
  approvalId?: string;
  status: CaseStatus;
  riskLevel: RiskLevel;
  violations?: string;
  isActive: boolean;
  isOrphan: boolean;
  /** Column value maintained by the compliance flows. */
  storedDaysRemaining?: number;
  expiryDate?: string;
  createdOn?: string;
  lastSubmitDate?: string;
  intakeNoticeSent?: string;
  intakeCompleted: boolean;
  adminConfirmedNotice: boolean;
  ownerEmail?: string;
  businessJustification?: string;
  dataClassification?: string;
  expectedUsers?: number;
  outcome?: string;
  outcomeDate?: string;
  outcomeDecisionBy?: string;
  outcomeReason?: string;
}

export interface CaseViolation {
  id: string;
  ruleName: string;
  description?: string;
  mitigation?: string;
  category?: string;
  riskLevel: RiskLevel;
}

export interface CaseNote {
  id: string;
  subject?: string;
  text?: string;
  createdOn?: string;
  modifiedOn?: string;
}

export interface ComplianceCaseDetails {
  complianceCase: ComplianceCase;
  violations: CaseViolation[];
}

export type ThresholdOperator = 'Equals' | 'Not equals' | 'Contains';

export interface ThresholdRule {
  id: string;
  name: string;
  description?: string;
  category?: string;
  categoryValue?: number;
  riskLevel: RiskLevel;
  enabled: boolean;
  mitigation?: string;
  filterColumn?: string;
  filterOperator?: ThresholdOperator;
  value?: string;
  isActive: boolean;
}

/** Fields an admin sets when adding or editing a threshold rule. */
export interface ThresholdRuleInput {
  name: string;
  categoryValue: number | null;
  riskLevel: RiskLevel | null;
  description: string;
  mitigation: string;
  filterColumn: string;
  filterOperator: ThresholdOperator | null;
  value: string;
}

export interface EmailTemplate {
  id: string;
  title: string;
  subject?: string;
  body?: string;
}

export interface ActionPolicy {
  id: string;
  policyId?: string;
  riskLevel: RiskLevel;
  description?: string;
  slaDays: number | null;
  enforcementAction: EnforcementAction;
}

export type CaseDecision = 'approve' | 'reject';

export interface DecisionInput {
  caseId: string;
  caseNumber: string;
  decidedBy: string;
  comments?: string;
  approvalId?: string;
}

export interface DecisionResult {
  /** Set when the case decision succeeded but the linked approval could not be closed. */
  approvalWarning?: string;
}

export interface BulkDecisionResult {
  caseId: string;
  caseNumber: string;
  success: boolean;
  error?: string;
  approvalWarning?: string;
}
