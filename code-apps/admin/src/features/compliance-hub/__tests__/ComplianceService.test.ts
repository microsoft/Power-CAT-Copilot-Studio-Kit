import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../generated/services/MicrosoftDataverseService', () => ({
  MicrosoftDataverseService: {
    ListRecordsWithOrganization: vi.fn(),
    GetItemWithOrganization: vi.fn(),
    CreateRecordWithOrganization: vi.fn(),
    UpdateRecordWithOrganization: vi.fn(),
    PerformBoundActionWithOrganization: vi.fn(),
    PerformUnboundActionWithOrganization: vi.fn(),
  },
}));
vi.mock('../../../generated/services/AgentCompliance_ApproveCaseService', () => ({
  AgentCompliance_ApproveCaseService: { Run: vi.fn() },
}));
vi.mock('../../../generated/services/AgentCompliance_RejectCaseService', () => ({
  AgentCompliance_RejectCaseService: { Run: vi.fn() },
}));
vi.mock('../../../generated/services/AgentCompliance_InitializeDataService', () => ({
  AgentCompliance_InitializeDataService: { Run: vi.fn() },
}));

import { MicrosoftDataverseService } from '../../../generated/services/MicrosoftDataverseService';
import { AgentCompliance_ApproveCaseService } from '../../../generated/services/AgentCompliance_ApproveCaseService';
import { AgentCompliance_RejectCaseService } from '../../../generated/services/AgentCompliance_RejectCaseService';
import { CaseNotFoundError, ComplianceService } from '../services/ComplianceService';

const list = vi.mocked(MicrosoftDataverseService.ListRecordsWithOrganization);
const getItem = vi.mocked(MicrosoftDataverseService.GetItemWithOrganization);
const create = vi.mocked(MicrosoftDataverseService.CreateRecordWithOrganization);
const update = vi.mocked(MicrosoftDataverseService.UpdateRecordWithOrganization);
const bound = vi.mocked(MicrosoftDataverseService.PerformBoundActionWithOrganization);
const approve = vi.mocked(AgentCompliance_ApproveCaseService.Run);
const reject = vi.mocked(AgentCompliance_RejectCaseService.Run);

const ok = { success: true } as never;

beforeEach(() => {
  vi.resetAllMocks();
});

describe('ComplianceService cases', () => {
  it('reads every page of cases with the agent expanded', async () => {
    list.mockResolvedValueOnce({
      success: true,
      data: {
        value: [{ cat_compliancecaseid: 'first', cat_statusreason: 335350000 }],
        '@odata.nextLink': 'https://example.test/api/data/v9.2/cat_compliancecases?$skiptoken=page%2B2',
      },
    } as never).mockResolvedValueOnce({
      success: true,
      data: { value: [{ cat_compliancecaseid: 'second' }, { cat_caseid: 'no id' }] },
    } as never);

    const cases = await ComplianceService.listCases();

    expect(cases.map((item) => item.id)).toEqual(['first', 'second']);
    expect(list.mock.calls[0]?.slice(0, 2)).toEqual(['current', 'cat_compliancecases']);
    expect(list.mock.calls[0]?.[8]).toBe('createdon desc');
    expect(list.mock.calls[0]?.[9]).toContain('cat_Agent($select=');
    expect(list.mock.calls[1]?.[12]).toBe('page+2');
  });

  it('runs the enforcement actions bound to the case', async () => {
    bound.mockResolvedValue(ok);
    update.mockResolvedValue(ok);

    await ComplianceService.quarantine('case-1');
    await ComplianceService.unquarantine('case-1');
    await ComplianceService.deleteAgent('case-1');
    await ComplianceService.sendIntakeNotice('case-1');

    expect(bound.mock.calls.map((call) => call[2])).toEqual([
      'Microsoft.Dynamics.CRM.cat_SetCaseQuarantined',
      'Microsoft.Dynamics.CRM.cat_SetCaseUnquarantined',
      'Microsoft.Dynamics.CRM.cat_DeleteCase',
      'Microsoft.Dynamics.CRM.cat_SendIntakeNotice',
    ]);
    expect(update.mock.calls[0]?.slice(3)).toEqual(['cat_compliancecases', 'case-1', { cat_hasadminconfirmedtosendnotice: true }]);
  });

  it('reports a failed bound action with the connector message', async () => {
    bound.mockResolvedValue({ success: false, error: new Error('Agent not found') } as never);

    await expect(ComplianceService.quarantine('case-1')).rejects.toThrow('Unable to quarantine the agent. Agent not found');
  });

  it('reports a case ID that is not a GUID or does not exist as not found', async () => {
    getItem.mockResolvedValue({
      success: false,
      error: new Error('{"error":{"code":"0x80040217","message":"Entity \'cat_compliancecase\' With Id = 00000000-0000-0000-0000-000000000001 Does Not Exist"}}'),
    } as never);

    await expect(ComplianceService.getCase('not-a-guid')).rejects.toBeInstanceOf(CaseNotFoundError);
    expect(getItem).not.toHaveBeenCalled();
    await expect(ComplianceService.getCase('00000000-0000-0000-0000-000000000001')).rejects.toThrow('The compliance case was not found.');
  });

  it('keeps other load errors so the user can retry', async () => {
    getItem.mockResolvedValue({ success: false, error: new Error('Network error') } as never);

    await expect(ComplianceService.getCase('00000000-0000-0000-0000-000000000001')).rejects.toThrow('Unable to load the compliance case. Network error');
  });
});

describe('ComplianceService decisions', () => {
  const input = { caseId: 'case-1', caseNumber: 'CASE-1', decidedBy: 'admin@contoso.com', comments: 'Looks good', approvalId: 'approval-1' };

  it('closes an open approval and runs the approve flow with the case, admin and comments', async () => {
    getItem.mockResolvedValue({ success: true, data: { statecode: 0 } } as never);
    create.mockResolvedValue(ok);
    update.mockResolvedValue(ok);
    approve.mockResolvedValue(ok);

    expect(await ComplianceService.decide('approve', input)).toEqual({ approvalWarning: undefined });

    expect(create.mock.calls[0]?.[4]).toMatchObject({ msdyn_flow_approvalresponse_response: 'Approve' });
    expect(update.mock.calls[0]?.slice(3, 5)).toEqual(['msdyn_flow_approvals', 'approval-1']);
    expect(approve).toHaveBeenCalledWith({ text: 'case-1', text_1: 'admin@contoso.com', text_2: 'Looks good' });
    expect(reject).not.toHaveBeenCalled();
  });

  it('leaves a completed approval alone', async () => {
    getItem.mockResolvedValue({ success: true, data: { statecode: 1 } } as never);
    reject.mockResolvedValue(ok);

    await ComplianceService.decide('reject', { ...input, comments: undefined });

    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(reject).toHaveBeenCalledWith({ text: 'case-1', text_1: 'admin@contoso.com', text_2: '' });
  });

  it('still decides the case when the approval cannot be closed', async () => {
    getItem.mockResolvedValue({ success: false, error: new Error('No access') } as never);
    approve.mockResolvedValue(ok);

    const result = await ComplianceService.decide('approve', input);

    expect(result.approvalWarning).toBe("The linked approval couldn't be closed. Unable to read the approval. No access");
    expect(approve).toHaveBeenCalledOnce();
  });

  it('fails when the decision flow fails', async () => {
    approve.mockResolvedValue({ success: false, error: new Error('Flow is turned off') } as never);

    await expect(ComplianceService.decide('approve', { ...input, approvalId: undefined }))
      .rejects.toThrow('Unable to approve the case. Flow is turned off');
  });
});

describe('ComplianceService rules and policies', () => {
  it('saves threshold risk levels and enabled state as Dataverse values', async () => {
    update.mockResolvedValue(ok);

    await ComplianceService.updateThreshold('rule-1', { riskLevel: 'High', enabled: false });

    expect(update.mock.calls[0]?.slice(3)).toEqual(['cat_thresholdconfigs', 'rule-1', { cat_risklevel: 3, cat_enabled: false }]);
    await expect(ComplianceService.updateThreshold('rule-1', { riskLevel: 'None' })).rejects.toThrow("can't be assigned");
  });

  it('saves policy SLA days and enforcement action', async () => {
    update.mockResolvedValue(ok);

    await ComplianceService.updatePolicy('policy-1', { slaDays: 14, enforcementAction: 'Delete' });

    expect(update.mock.calls[0]?.slice(3)).toEqual(['cat_actionpolicies', 'policy-1', { cat_sladays: 14, cat_enforcementaction: 335350002 }]);
    await expect(ComplianceService.updatePolicy('policy-1', { enforcementAction: 'Unknown' })).rejects.toThrow('Select an enforcement action.');
  });

  const rule = {
    name: ' No authentication ',
    categoryValue: 335350000,
    riskLevel: 'High' as const,
    description: '',
    mitigation: 'Turn on authentication.',
    filterColumn: 'cat_enduserauthenticationtype',
    filterOperator: 'Not equals' as const,
    value: 'None',
  };
  const rulePayload = {
    cat_configid: 'No authentication',
    cat_category: 335350000,
    cat_risklevel: 3,
    cat_description: null,
    cat_mitigation: 'Turn on authentication.',
    cat_filtercolumn: 'cat_enduserauthenticationtype',
    cat_filteroperator: 335350001,
    cat_defaultvalue: 'None',
  };

  it('adds a threshold rule without turning it on, and edits a rule with the same columns', async () => {
    create.mockResolvedValue(ok);
    update.mockResolvedValue(ok);

    await ComplianceService.createThreshold(rule);
    await ComplianceService.editThreshold('rule-1', rule);

    expect(create.mock.calls[0]?.slice(3)).toEqual(['cat_thresholdconfigs', rulePayload]);
    expect(update.mock.calls[0]?.slice(3)).toEqual(['cat_thresholdconfigs', 'rule-1', rulePayload]);
  });

  it('does not save a threshold rule that the scan cannot evaluate', async () => {
    await expect(ComplianceService.createThreshold({ ...rule, filterOperator: null })).rejects.toThrow('Select an operator.');
    await expect(ComplianceService.editThreshold('rule-1', { ...rule, value: ' ' })).rejects.toThrow('Enter the value to compare with.');
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('lists the compliance email templates with the subject and body taken out of the XSL wrapper', async () => {
    const xsl = (content: string) => `<?xml version="1.0" ?><xsl:stylesheet><xsl:template match="/data"><![CDATA[${content}]]></xsl:template></xsl:stylesheet>`;
    const editorSubject = '<div data-wrapper="true" dir="ltr" style="" segoe="" ui";="" font-size:="" 14pt;"=""><p style="margin: 0;">Welcome to governance for &quot;{{AgentName}}&quot; &amp; more</p></div>';
    list.mockResolvedValue({
      success: true,
      data: {
        value: [
          { templateid: 't-1', title: 'AgentCompliance_WelcomeEmail', subject: xsl(editorSubject), body: xsl('<p>Hello</p>') },
          { templateid: 't-2', title: 'AgentCompliance_Quarantine', subject: xsl('Agent {{AgentName}} < 3 days'), body: xsl('<p>Hi</p>') },
        ],
      },
    } as never);

    expect(await ComplianceService.listEmailTemplates()).toEqual([
      { id: 't-1', title: 'AgentCompliance_WelcomeEmail', subject: 'Welcome to governance for "{{AgentName}}" & more', body: '<p>Hello</p>' },
      { id: 't-2', title: 'AgentCompliance_Quarantine', subject: 'Agent {{AgentName}} < 3 days', body: '<p>Hi</p>' },
    ]);
    expect(list.mock.calls[0]?.[1]).toBe('templates');
    expect(list.mock.calls[0]).toContain("contains(title,'AgentCompliance_')");
  });

  it('saves an email subject as plain text in every subject column of the template', async () => {
    update.mockResolvedValue(ok);

    await ComplianceService.updateTemplate('t-1', { subject: '  Review <{{AgentName}}> ]]> now ' });

    expect(update.mock.calls[0]?.slice(3)).toEqual(['templates', 't-1', {
      subject: '<?xml version="1.0" ?><xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:output method="text" indent="no"/><xsl:template match="/data"><![CDATA[Review <{{AgentName}}> ]]]]><![CDATA[> now]]></xsl:template></xsl:stylesheet>',
      subjectpresentationxml: '<template><text><![CDATA[Review <{{AgentName}}> ]]]]><![CDATA[> now]]></text></template>',
      subjectsafehtml: 'Review &lt;{{AgentName}}&gt; ]]&gt; now',
    }]);
  });

  it('saves the subject and the message of a template in one update', async () => {
    update.mockResolvedValue(ok);
    const html = '<p>Hello {{UserFullName}}</p>';

    await ComplianceService.updateTemplate('t-1', { subject: 'Welcome', body: html });

    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0]?.[5]).toMatchObject({
      subjectsafehtml: 'Welcome',
      body: `<?xml version="1.0" ?><xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:output method="text" indent="no"/><xsl:template match="/data"><![CDATA[${html}]]></xsl:template></xsl:stylesheet>`,
      presentationxml: `<template><text><![CDATA[${html}]]></text></template>`,
      safehtml: html,
    });
  });

  it('does not save an empty subject or message, or a template without changes', async () => {
    await expect(ComplianceService.updateTemplate('t-1', { subject: '   ' })).rejects.toThrow('Enter a subject.');
    await expect(ComplianceService.updateTemplate('t-1', { body: '<p> </p>' })).rejects.toThrow('Enter the message.');
    await ComplianceService.updateTemplate('t-1', {});
    expect(update).not.toHaveBeenCalled();
  });
});
