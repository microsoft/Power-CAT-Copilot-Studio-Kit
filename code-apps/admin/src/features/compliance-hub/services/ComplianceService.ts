/**
 * Compliance Hub — Dataverse and cloud flow access for compliance cases, rules and policies.
 */

import type { IOperationResult } from '@microsoft/power-apps/data';
import { MicrosoftDataverseService } from '../../../generated/services/MicrosoftDataverseService';
import { AgentCompliance_ApproveCaseService } from '../../../generated/services/AgentCompliance_ApproveCaseService';
import { AgentCompliance_RejectCaseService } from '../../../generated/services/AgentCompliance_RejectCaseService';
import { AgentCompliance_InitializeDataService } from '../../../generated/services/AgentCompliance_InitializeDataService';
import { extractSkiptokenFromNextLink } from '../../conversation-analyzer/utils/dataversePagination';
import { paginatedFetchAll } from '../../../shared/services/paginatedFetchAll';
import type {
  ActionPolicy,
  CaseDecision,
  CaseNote,
  ComplianceCase,
  ComplianceCaseDetails,
  DecisionInput,
  DecisionResult,
  EmailTemplate,
  EnforcementAction,
  RiskLevel,
  ThresholdRule,
  ThresholdRuleInput,
} from '../contracts/types';
import {
  ENFORCEMENT_VALUE,
  RISK_VALUE,
  errorText,
  mapCase,
  mapNote,
  mapPolicy,
  mapThreshold,
  mapViolation,
  subjectPlainText,
  templateContent,
  templateBodyPayload,
  templateSubjectPayload,
  text,
  thresholdPayload,
} from './complianceLogic';

type Row = Record<string, unknown>;

const ORG = 'current';
const CASES = 'cat_compliancecases';
const FORMATTED_VALUES = 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"';
export const COMPLIANCE_SCAN_FLOW = 'Agent Compliance | Compliance Scan';
/** The compliance flows send the email templates whose title contains this text. */
export const EMAIL_TEMPLATE_PREFIX = 'AgentCompliance_';
const RUNNING_STATUS = 2;
const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Dataverse returns error code 0x80040217 when a record with the requested ID doesn't exist. */
const RECORD_NOT_FOUND = /0x80040217|With Id = [^"]* Does Not Exist/i;

/** Thrown when the case ID in the URL doesn't match a compliance case. Retrying won't help. */
export class CaseNotFoundError extends Error {
  constructor() {
    super('The compliance case was not found.');
    this.name = 'CaseNotFoundError';
  }
}

const CASE_SELECT = [
  'cat_compliancecaseid', 'cat_caseid', 'cat_agentdisplayname', 'cat_agentid', '_cat_agent_value', '_cat_approval_value',
  'cat_statusreason', 'cat_risklevel', 'cat_violations', 'statecode', 'cat_isorphan', 'cat_daysremaining',
  'cat_expirydate', 'createdon', 'cat_lastsubmitdate', 'cat_intakenoticesent', 'cat_intakecompleted',
  'cat_hasadminconfirmedtosendnotice', 'cat_owneremail', 'cat_outcome', 'cat_outcomedate', 'cat_outcomedecisionby',
].join(',');

const CASE_DETAIL_SELECT = [
  CASE_SELECT, 'cat_businessjustification', 'cat_dataclassification', 'cat_expectednumberofusers', 'cat_outcomereason',
].join(',');

const AGENT_SELECT = [
  'cat_agentdetailsid', 'cat_agentid', 'cat_name', 'cat_environmentid', 'cat_environmentname',
  'cat_agentcreatedby', 'cat_agentcreatedbyupn',
].join(',');

const AGENT_EXPAND = `cat_Agent($select=${AGENT_SELECT})`;
const VIOLATION_EXPAND =
  'cat_ThresholdViolations($select=cat_thresholdconfigid,cat_configid,cat_description,cat_mitigation,cat_category,cat_risklevel)';

// Approval tables used to close the Power Automate approval linked to a case.
const APPROVAL_STAGE_COMPLETE = 192351000;
const APPROVAL_STATUS_COMPLETED = 192350004;
const APPROVAL_STATE_INACTIVE = 1;
const RESPONSE_STAGE_BASIC = 192350001;
const RESPONSE_STATUS_REVIEWING = 192350000;

interface ListOptions {
  select?: string;
  filter?: string;
  orderBy?: string;
  expand?: string;
  top?: number;
  prefer?: string;
}

function operationError(result: IOperationResult<unknown>): string | undefined {
  return result.error instanceof Error ? result.error.message : text((result.error as Row | undefined)?.message);
}

function ensureSuccess<T>(result: IOperationResult<T>, action: string): T | undefined {
  if (!result.success) {
    const message = operationError(result);
    throw new Error(message ? `Unable to ${action}. ${message}` : `Unable to ${action}.`);
  }
  return result.data;
}

async function listPage(entity: string, options: ListOptions, skipToken?: string): Promise<IOperationResult<Row[]>> {
  const result = await MicrosoftDataverseService.ListRecordsWithOrganization(
    ORG,
    entity,
    options.prefer,
    undefined,
    undefined,
    undefined,
    options.select,
    options.filter,
    options.orderBy,
    options.expand,
    undefined,
    options.top,
    skipToken,
  );
  const data = ensureSuccess(result, `load ${entity}`);
  const rows = Array.isArray(data?.value) ? (data.value as unknown[]).filter((row): row is Row => !!row && typeof row === 'object') : [];
  const nextLink = text(data?.['@odata.nextLink']);
  return { success: true, data: rows, skipToken: result.skipToken ?? extractSkiptokenFromNextLink(nextLink) };
}

function listAll(entity: string, options: ListOptions): Promise<Row[]> {
  return paginatedFetchAll<Row>((page) => listPage(entity, options, page?.skipToken), {});
}

async function listTop(entity: string, options: ListOptions): Promise<Row[]> {
  return (await listPage(entity, options)).data ?? [];
}

async function updateRow(entity: string, id: string, item: Row, action: string): Promise<void> {
  ensureSuccess(
    await MicrosoftDataverseService.UpdateRecordWithOrganization('return=minimal', 'application/json', ORG, entity, id, item),
    action,
  );
}

async function boundCaseAction(caseId: string, action: string, description: string): Promise<void> {
  ensureSuccess(
    await MicrosoftDataverseService.PerformBoundActionWithOrganization(ORG, CASES, `Microsoft.Dynamics.CRM.${action}`, caseId),
    description,
  );
}

function odataString(value: string): string {
  return value.replace(/'/g, "''");
}

/**
 * Records the admin's response on the linked approval and closes it, as the original page did,
 * so the approval no longer shows as pending in Power Automate.
 */
async function completeApproval(approvalId: string, caseNumber: string, decision: CaseDecision): Promise<void> {
  const approval = ensureSuccess(
    await MicrosoftDataverseService.GetItemWithOrganization('', 'application/json', ORG, 'msdyn_flow_approvals', approvalId, undefined, undefined, 'statecode'),
    'read the approval',
  );
  if (approval?.statecode !== 0) return;
  const response = decision === 'approve' ? 'Approve' : 'Reject';
  ensureSuccess(
    await MicrosoftDataverseService.CreateRecordWithOrganization('return=minimal', 'application/json', ORG, 'msdyn_flow_approvalresponses', {
      'msdyn_flow_approvalresponse_approval@odata.bind': `/msdyn_flow_approvals(${approvalId})`,
      msdyn_flow_approvalresponse_approvalstagekey: `${approvalId}_BASIC`,
      msdyn_flow_approvalresponse_name: `Approval for ${caseNumber}`,
      msdyn_flow_approvalresponse_response: response,
      msdyn_flow_approvalresponse_stage: RESPONSE_STAGE_BASIC,
      statuscode: RESPONSE_STATUS_REVIEWING,
    }),
    'record the approval response',
  );
  await updateRow('msdyn_flow_approvals', approvalId, {
    msdyn_flow_approval_stage: APPROVAL_STAGE_COMPLETE,
    statuscode: APPROVAL_STATUS_COMPLETED,
    statecode: APPROVAL_STATE_INACTIVE,
    msdyn_flow_approval_completedon: new Date().toISOString(),
    msdyn_flow_approval_result: response,
  }, 'close the approval');
}

export class ComplianceService {
  static async listCases(): Promise<ComplianceCase[]> {
    const rows = await listAll(CASES, { select: CASE_SELECT, expand: AGENT_EXPAND, orderBy: 'createdon desc' });
    return rows.map(mapCase).filter((item) => item.id);
  }

  static async getCase(caseId: string): Promise<ComplianceCaseDetails> {
    if (!GUID_PATTERN.test(caseId)) throw new CaseNotFoundError();
    const result = await MicrosoftDataverseService.GetItemWithOrganization(
      FORMATTED_VALUES,
      'application/json',
      ORG,
      CASES,
      caseId,
      undefined,
      undefined,
      CASE_DETAIL_SELECT,
      `${AGENT_EXPAND},${VIOLATION_EXPAND}`,
    );
    if (!result.success && RECORD_NOT_FOUND.test(operationError(result) ?? '')) throw new CaseNotFoundError();
    const row = ensureSuccess(result, 'load the compliance case');
    if (!row) throw new CaseNotFoundError();
    const complianceCase = mapCase(row);
    // Older cases may only carry the agent id, so fall back to Agent Details by agent id.
    if (!complianceCase.agent && complianceCase.agentId) {
      const [agent] = await listTop('cat_agentdetailses', {
        select: AGENT_SELECT,
        filter: `cat_agentid eq '${odataString(complianceCase.agentId)}'`,
        top: 1,
      });
      if (agent) complianceCase.agent = mapCase({ cat_Agent: agent }).agent;
    }
    const violations = Array.isArray(row.cat_ThresholdViolations)
      ? (row.cat_ThresholdViolations as Row[]).map(mapViolation)
      : [];
    return { complianceCase, violations };
  }

  static async listNotes(caseId: string): Promise<CaseNote[]> {
    const rows = await listTop('annotations', {
      select: 'annotationid,subject,notetext,createdon,modifiedon',
      filter: `_objectid_value eq ${caseId}`,
      orderBy: 'createdon desc',
      top: 100,
    });
    return rows.map(mapNote);
  }

  /** Total agents from the Agent Inventory fact table, or null when not loaded yet. */
  static async getTotalAgents(): Promise<number | null> {
    const [row] = await listTop('cat_agentfactrowcountses', {
      select: 'cat_countvalue',
      filter: "cat_filterlabel eq 'Total agents'",
      top: 1,
    });
    const value = row?.cat_countvalue;
    return typeof value === 'number' ? value : null;
  }

  static async isScanRunning(): Promise<boolean> {
    const [row] = await listTop('cat_copilotstudiokitlogses', {
      select: 'cat_executionstatuscode,createdon',
      filter: `cat_cloudflowname eq '${odataString(COMPLIANCE_SCAN_FLOW)}'`,
      orderBy: 'createdon desc',
      top: 1,
    });
    return row?.cat_executionstatuscode === RUNNING_STATUS;
  }

  static async startScan(): Promise<void> {
    ensureSuccess(
      await MicrosoftDataverseService.PerformUnboundActionWithOrganization(ORG, 'cat_ComplianceScan', {
        cat_ComplianceScanLogCloudFlowName: COMPLIANCE_SCAN_FLOW,
      }),
      'start the compliance scan',
    );
  }

  static async decide(decision: CaseDecision, input: DecisionInput): Promise<DecisionResult> {
    let approvalWarning: string | undefined;
    if (input.approvalId) {
      try {
        await completeApproval(input.approvalId, input.caseNumber, decision);
      } catch (error) {
        approvalWarning = `The linked approval couldn't be closed. ${errorText(error)}`;
      }
    }
    const flowInput = { text: input.caseId, text_1: input.decidedBy, text_2: input.comments ?? '' };
    const result = decision === 'approve'
      ? await AgentCompliance_ApproveCaseService.Run(flowInput)
      : await AgentCompliance_RejectCaseService.Run(flowInput);
    ensureSuccess(result, decision === 'approve' ? 'approve the case' : 'reject the case');
    return { approvalWarning };
  }

  static async sendIntakeNotice(caseId: string): Promise<void> {
    await updateRow(CASES, caseId, { cat_hasadminconfirmedtosendnotice: true }, 'confirm the intake notice');
    await boundCaseAction(caseId, 'cat_SendIntakeNotice', 'send the intake notice');
  }

  static quarantine(caseId: string): Promise<void> {
    return boundCaseAction(caseId, 'cat_SetCaseQuarantined', 'quarantine the agent');
  }

  static unquarantine(caseId: string): Promise<void> {
    return boundCaseAction(caseId, 'cat_SetCaseUnquarantined', 'unquarantine the agent');
  }

  static deleteAgent(caseId: string): Promise<void> {
    return boundCaseAction(caseId, 'cat_DeleteCase', 'start the agent deletion');
  }

  static async listThresholds(): Promise<ThresholdRule[]> {
    const rows = await listAll('cat_thresholdconfigs', {
      select: [
        'cat_thresholdconfigid', 'cat_configid', 'cat_description', 'cat_category', 'cat_risklevel', 'cat_enabled',
        'cat_mitigation', 'cat_filtercolumn', 'cat_filteroperator', 'cat_defaultvalue', 'statecode',
      ].join(','),
      orderBy: 'cat_configid asc',
      prefer: FORMATTED_VALUES,
    });
    return rows.map(mapThreshold);
  }

  /** Adds a threshold rule. Like the model-driven form, the rule starts turned off until an admin enables it. */
  static async createThreshold(input: ThresholdRuleInput): Promise<void> {
    ensureSuccess(
      await MicrosoftDataverseService.CreateRecordWithOrganization(
        'return=minimal', 'application/json', ORG, 'cat_thresholdconfigs', thresholdPayload(input),
      ),
      'add the threshold rule',
    );
  }

  static async editThreshold(id: string, input: ThresholdRuleInput): Promise<void> {
    await updateRow('cat_thresholdconfigs', id, thresholdPayload(input), 'update the threshold rule');
  }

  /** Email templates that the compliance flows send. */
  static async listEmailTemplates(): Promise<EmailTemplate[]> {
    const rows = await listAll('templates', {
      select: 'templateid,title,subject,body',
      filter: `contains(title,'${odataString(EMAIL_TEMPLATE_PREFIX)}')`,
      orderBy: 'title asc',
    });
    return rows.map((row) => ({
      id: String(row.templateid ?? ''),
      title: text(row.title) ?? 'Untitled template',
      subject: subjectPlainText(templateContent(text(row.subject))),
      body: templateContent(text(row.body)),
    }));
  }

  /**
   * Saves the changed parts of a template. The subject is saved as plain text; placeholders such as {{AgentName}}
   * are kept for the flows to fill in.
   */
  static async updateTemplate(id: string, changes: { subject?: string; body?: string }): Promise<void> {
    const item: Row = {
      ...(changes.subject !== undefined ? templateSubjectPayload(changes.subject) : {}),
      ...(changes.body !== undefined ? templateBodyPayload(changes.body) : {}),
    };
    if (Object.keys(item).length === 0) return;
    await updateRow('templates', id, item, 'save the email template');
  }

  static async updateThreshold(id: string, changes: { riskLevel?: RiskLevel; enabled?: boolean }): Promise<void> {
    const item: Row = {};
    if (changes.riskLevel !== undefined) {
      const value = RISK_VALUE[changes.riskLevel];
      if (value === undefined) throw new Error(`Risk level ${changes.riskLevel} can't be assigned to a rule.`);
      item.cat_risklevel = value;
    }
    if (changes.enabled !== undefined) item.cat_enabled = changes.enabled;
    await updateRow('cat_thresholdconfigs', id, item, 'update the threshold rule');
  }

  static async listPolicies(): Promise<ActionPolicy[]> {
    const rows = await listAll('cat_actionpolicies', {
      select: 'cat_actionpolicyid,cat_policyid,cat_risklevel,cat_description,cat_sladays,cat_enforcementaction',
      orderBy: 'cat_risklevel asc',
    });
    return rows.map(mapPolicy);
  }

  static async updatePolicy(id: string, changes: { slaDays?: number; enforcementAction?: EnforcementAction }): Promise<void> {
    const item: Row = {};
    if (changes.slaDays !== undefined) item.cat_sladays = changes.slaDays;
    if (changes.enforcementAction !== undefined) {
      if (changes.enforcementAction === 'Unknown') throw new Error('Select an enforcement action.');
      item.cat_enforcementaction = ENFORCEMENT_VALUE[changes.enforcementAction];
    }
    await updateRow('cat_actionpolicies', id, item, 'update the action policy');
  }

  /** Seeds the default threshold rules and action policies. */
  static async initializeData(): Promise<void> {
    ensureSuccess(await AgentCompliance_InitializeDataService.Run({}), 'initialize the compliance rules');
  }
}
