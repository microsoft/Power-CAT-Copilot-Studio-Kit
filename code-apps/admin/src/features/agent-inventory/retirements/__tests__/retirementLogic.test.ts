import { describe, expect, it } from 'vitest';
import {
  assessmentLink,
  buildAssessmentBase,
  buildOwnerEmail,
  buildOwnerEmailHtml,
  buildCatalogRows,
  buildImpactRows,
  cleanAgentState,
  daysUntil,
  environmentLabel,
  formatCredits,
  isScanRunning,
  latestScan,
  notificationsForImpact,
  notifyBlockReason,
  pickAssessmentApp,
  planNotifications,
  summarize,
  timingLabel,
  timingOf,
  toDateOnly,
} from '../services/retirementLogic';
import type {
  RetirementAgentInfo,
  RetirementCatalogEntry,
  RetirementImpact,
  RetirementScan,
  RetirementNotification,
} from '../contracts/types';

const AS_OF = new Date(2026, 11, 2); // 2 Dec 2026, local time

function entry(overrides: Partial<RetirementCatalogEntry>): RetirementCatalogEntry {
  return {
    id: 'R1',
    name: 'GPT-5 Auto · Standard · MC1506318',
    retiringModel: 'GPT-5 Auto',
    modelType: 'Agent model',
    harness: 'Standard',
    replacementModel: 'GPT Chat Latest',
    migrationDate: '2026-12-09',
    status: 'Confirmed',
    confirmedByAi: true,
    manualCheckRequired: false,
    catalogVersion: 1,
    changeCount: 0,
    sourceId: 'MC1506318',
    ...overrides,
  };
}

function impact(overrides: Partial<RetirementImpact>): RetirementImpact {
  return {
    id: 'I1',
    name: 'HR Policy Guide · GPT-5 Auto',
    retirementId: 'R1',
    agentId: 'A1',
    environmentId: 'E1',
    ownerUnknown: false,
    currentModel: 'GPT-5 Auto',
    notificationStatus: 'New',
    exceptionRequired: false,
    impactStatus: 'Active',
    ...overrides,
  };
}

const agents: RetirementAgentInfo[] = [
  { id: 'a1', agentId: 'a1', environmentId: 'e1', name: 'HR Policy Guide', environmentName: 'Innovation Sandbox', owner: 'Finance Ops', ownerEmail: 'fin@contoso.com', credits: 36, location: 'United States' },
  { id: 'a2', agentId: 'a2', environmentId: 'e1', name: 'Travel Planner', environmentName: 'Corporate Production' },
  { id: 'a3', agentId: 'a3', environmentId: 'e1', name: 'Draft Bot', environmentName: 'Dev', ownerEmail: 'dev@contoso.com', published: false },
];

describe('dates and timing', () => {
  it('normalises Dataverse dates to yyyy-mm-dd', () => {
    expect(toDateOnly('2026-11-12T00:00:00Z')).toBe('2026-11-12');
    expect(toDateOnly(undefined)).toBeUndefined();
  });

  it('uses a 7-day urgency window', () => {
    expect(daysUntil('2026-12-09', AS_OF)).toBe(7);
    expect(timingOf(7)).toBe('urgent');
    expect(timingOf(8)).toBe('upcoming');
    expect(timingOf(-1)).toBe('past');
    expect(timingOf(null)).toBe('noDate');
    expect(timingLabel('urgent', 7)).toBe('Urgent · 7 days left');
  });
});

describe('buildImpactRows', () => {
  it('finds the agent by agent id + environment id, even after a sync recreated its Agent Details row', () => {
    const resynced: RetirementAgentInfo[] = [{ ...agents[0], id: 'new-row-after-sync' }];
    const [row] = buildImpactRows([impact({ agentId: 'A1', environmentId: 'E1' })], [entry({})], resynced, AS_OF);
    expect(row).toMatchObject({ agentName: 'HR Policy Guide', agentDetailsId: 'new-row-after-sync', copilotAgentId: 'a1', environmentId: 'e1' });
    const [other] = buildImpactRows([impact({ agentId: 'A1', environmentId: 'OTHER' })], [entry({})], resynced, AS_OF);
    expect(other.agentDetailsId).toBeUndefined();
  });

  it('joins the catalog and the live inventory, and marks an eligible urgent impact', () => {
    const rows = buildImpactRows([impact({})], [entry({})], agents, AS_OF);
    expect(rows[0]).toMatchObject({
      agentName: 'HR Policy Guide',
      owner: 'Finance Ops',
      ownerUnknown: false,
      timing: 'urgent',
      closed: false,
      gate: '',
      displayStatus: 'New',
      eligible: true,
      usageCredits: 36,
    });
  });

  it('uses history credits and the latest usage date instead of stale zero snapshots, scoped to agent and environment', () => {
    const rows = buildImpactRows(
      [impact({ usageCredits180d: 0 })], [entry({})], [{ ...agents[0], credits: 0 }], AS_OF, undefined,
      [
        { id: 'u1', agentId: ' a1 ', environmentId: ' E1 ', billedCredits: 10, nonBilledCredits: 2, usageDate: '2026-12-01T00:00:00Z' },
        { id: 'u2', agentId: 'A1', environmentId: 'e1', billedCredits: 5, nonBilledCredits: 1, usageDate: '2026-11-25T00:00:00Z' },
        { id: 'other-env', agentId: 'a1', environmentId: 'e2', billedCredits: 100, nonBilledCredits: 0 },
        { id: 'other-agent', agentId: 'a2', environmentId: 'e1', billedCredits: 100, nonBilledCredits: 0 },
        { id: 'no-env', agentId: 'a1', billedCredits: 100, nonBilledCredits: 0 },
      ],
    );
    expect(rows[0]).toMatchObject({ usageCredits: 18, lastUsedOn: '2026-12-01' });
  });

  it('preserves an actual zero in history rather than substituting a nonzero snapshot', () => {
    const [row] = buildImpactRows(
      [impact({ usageCredits180d: 90 })], [entry({})], agents, AS_OF, undefined,
      [{ id: 'zero', agentId: 'a1', environmentId: 'e1', billedCredits: 0, nonBilledCredits: 0, usageDate: '2026-12-01' }],
    );
    expect(row).toMatchObject({ usageCredits: 0, lastUsedOn: '2026-12-01' });
  });

  it('carries the environment type and labels the environment with it when known', () => {
    const [typed] = buildImpactRows([impact({})], [entry({})], [{ ...agents[0], environmentType: ' Production ' }], AS_OF);
    expect(typed.environmentType).toBe('Production');
    expect(environmentLabel(typed)).toBe('Innovation Sandbox (Production)');
    const [untyped] = buildImpactRows([impact({})], [entry({})], agents, AS_OF);
    expect(untyped.environmentType).toBeUndefined();
    expect(environmentLabel(untyped)).toBe('Innovation Sandbox');
  });

  it('keeps scan usage when history and inventory usage are unavailable, without inventing a zero', () => {
    const [snapshot] = buildImpactRows([impact({ usageCredits180d: 15, lastUsedOn: '2026-11-20' })], [entry({})], [], AS_OF);
    expect(snapshot).toMatchObject({ usageCredits: 15, lastUsedOn: '2026-11-20' });
    const [unknown] = buildImpactRows([impact({})], [entry({})], [], AS_OF);
    expect(unknown.usageCredits).toBeUndefined();
    expect(unknown.lastUsedOn).toBeUndefined();
  });

  it('closes past impacts and gates owner-unknown ones', () => {
    const rows = buildImpactRows(
      [impact({ id: 'I1', agentId: 'A1', environmentId: 'E1', retirementId: 'R1' }), impact({ id: 'I2', agentId: 'A2', environmentId: 'E1', retirementId: 'R2' })],
      [entry({ id: 'R1', migrationDate: '2026-11-12' }), entry({ id: 'R2', migrationDate: '2027-02-01' })],
      agents,
      AS_OF,
    );
    const past = rows.find((r) => r.id === 'I1');
    const unknown = rows.find((r) => r.id === 'I2');
    expect(past).toMatchObject({ closed: true, gate: 'Past retirement date', displayStatus: 'Closed', eligible: false });
    expect(unknown).toMatchObject({ ownerUnknown: true, gate: 'Owner unknown', eligible: false });
  });

  it('flags exceptions outside the United States and skips unpublished or default-model agents', () => {
    const rows = buildImpactRows(
      [
        impact({ id: 'I1', agentId: 'A1', environmentId: 'E1' }),
        impact({ id: 'I3', agentId: 'A3', environmentId: 'E1' }),
        impact({ id: 'I4', agentId: 'A1', environmentId: 'E1', currentModel: 'Default' }),
      ],
      [entry({ exceptions: 'EU may have a later date.', harness: 'Microsoft Copilot' })],
      agents,
      AS_OF,
    );
    expect(rows.map((r) => r.id)).toEqual(['I1']);
    expect(rows[0]).toMatchObject({ exception: true, gate: 'Check exception', eligible: false });
  });
});

describe('summarize', () => {
  it('counts only active impacts; manual checks count sources', () => {
    const catalog = buildCatalogRows(
      [
        entry({ id: 'R1' }),
        entry({ id: 'R2', retiringModel: 'GPT-4.1', status: 'Review required' }),
        entry({ id: 'R3', retiringModel: 'Claude Sonnet 4.5', modelType: 'Tool model', sourceId: 'MC1525997' }),
        entry({ id: 'R4', retiringModel: 'Claude Opus 4.6', modelType: 'Tool model', sourceId: 'MC1525997' }),
        entry({ id: 'R5', retiringModel: 'GPT-5.3 Chat', migrationDate: '2026-10-15' }),
      ],
      [impact({ id: 'I1' })],
      AS_OF,
    );
    const rows = buildImpactRows(
      [impact({ id: 'I1' }), impact({ id: 'I5', retirementId: 'R5', agentId: 'A2', environmentId: 'E1' })],
      catalog,
      agents,
      AS_OF,
    );
    const summary = summarize(rows, catalog);
    expect(summary).toMatchObject({
      activeImpacts: 1,
      impactedAgents: 1,
      urgentImpacts: 1,
      closedImpacts: 1,
      ownerUnknown: 0,
      manualChecks: 1,
      needsReview: 1,
      readyToNotify: 1,
      nextMigrationDate: '2026-12-09',
    });
  });
});

describe('notifications and assessment', () => {
  it('uses the table layout and Model Assessment test link even for one impact', () => {
    const [row] = buildImpactRows([impact({})], [entry({})], agents, AS_OF);
    const html = buildOwnerEmailHtml([row], 'https://kit.example/assessment');
    expect(html).toContain('<table');
    expect(html.match(/data-impact-id=/g)).toHaveLength(1);
    expect(html).toContain('1 impacted agent');
    expect(html).toContain('What you need to do');
    expect(html).toContain('Test in Model Assessment');
    expect(html).toContain('environmentId=e1&amp;agentId=a1');
    expect(html).toContain('current model as the baseline');
    expect(html).toContain('replacement as the candidate');
    expect(html).toContain('Usage (180d)');
    expect(html).toContain('36 credits');
    expect(html).toContain('MC1506318');
    expect(html).not.toContain('{{impacts}}');
  });

  it('includes each impact in a digest table and preserves notification history matching', () => {
    const rows = buildImpactRows(
      [impact({ id: 'I1' }), impact({ id: 'I2', agentId: 'A2' })],
      [entry({})],
      [agents[0], { ...agents[1], ownerEmail: 'fin@contoso.com' }],
      AS_OF,
    );
    const html = buildOwnerEmailHtml(rows, 'https://kit.example/assessment');
    expect(html.match(/data-impact-id=/g)).toHaveLength(2);
    expect(html.match(/>Test in Model Assessment<\/a>/g)).toHaveLength(2);
    const notification: RetirementNotification = {
      id: 'N1', name: 'Digest', impactId: 'I1', recipient: 'FIN@contoso.com',
      audience: 'Owner', result: 'Sent', impactCount: 2, body: html,
    };
    expect(notificationsForImpact(rows[1], [notification])).toEqual([notification]);
    expect(notificationsForImpact({ ...rows[1], id: 'I-other' }, [notification])).toEqual([]);
    expect(notificationsForImpact({ ...rows[1], ownerEmail: 'other@example.com' }, [notification])).toEqual([]);
  });

  it('escapes editable text and inventory values and gives guidance when links are unavailable', () => {
    const [row] = buildImpactRows([impact({})], [entry({})], agents, AS_OF);
    const html = buildOwnerEmailHtml([{
      ...row, owner: '<img src=x onerror=alert(1)>', agentName: '<script>Agent</script>',
      sourceUrl: 'javascript:alert(1)', usageCredits: undefined, lastUsedOn: undefined,
    }], '', 'Hello {{owner}},\n\n<b>Review</b>\n{{impacts}}');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('&lt;b&gt;Review&lt;/b&gt;');
    expect(html).toContain('&lt;script&gt;Agent&lt;/script&gt;');
    expect(html).toContain('Open Model Assessment in the Kit and select this agent.');
    expect(html).toContain('No usage data');
    expect(html).toContain('No usage recorded');
    expect(html).toContain('(link unavailable)');
  });

  it('personalizes an edited template for every owner while retaining all impact details', () => {
    const rows = buildImpactRows(
      [impact({ id: 'I1' }), impact({ id: 'I2', agentId: 'A2' })],
      [entry({})],
      [agents[0], { ...agents[1], owner: 'Travel Ops', ownerEmail: 'travel@contoso.com' }],
      AS_OF,
    );
    const template = 'Dear {{owner}},\n\nPlease review {{agent}}.\n\n{{impacts}}\n\nThank you,\nAdmin team';
    const original = planNotifications(rows);
    const edited = planNotifications(rows, 'https://kit.example/assessment', template);
    expect(edited.groups).toHaveLength(2);
    for (const [index, group] of edited.groups.entries()) {
      expect(group.body).toContain(`Dear ${group.owner},\n\nPlease review ${group.rows[0].agentName}.`);
      expect(group.body).toContain(`Agent: ${group.rows[0].agentName}\nEnvironment: ${group.rows[0].environment}`);
      expect(group.body).toContain('Retirement date:');
      expect(group.body).toContain('https://kit.example/assessment');
      expect(group.body).toMatch(/Thank you,\nAdmin team$/);
      expect(group.dedupeKey).toBe(original.groups[index].dedupeKey);
    }
  });

  it('does not interpret placeholders inside owner names as template tokens', () => {
    const [row] = buildImpactRows([impact({})], [entry({})], agents, AS_OF);
    const body = buildOwnerEmail([{ ...row, owner: 'Team {{agent}}' }], '', '{{owner}}\n\n{{impacts}}');
    expect(body).toMatch(/^Team \{\{agent\}\}/);
    expect(body).toContain(`Agent: ${row.agentName}`);
  });

  it('groups eligible impacts per owner and excludes the rest with a reason', () => {
    const rows = buildImpactRows(
      [
        impact({ id: 'I1' }),
        impact({ id: 'I2', retirementId: 'R2', currentModel: 'GPT-4.1' }),
        impact({ id: 'I3', agentId: 'A2', environmentId: 'E1' }),
      ],
      [entry({ id: 'R1' }), entry({ id: 'R2', retiringModel: 'GPT-4.1' })],
      agents,
      AS_OF,
    );
    const plan = planNotifications(rows);
    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0].rows).toHaveLength(2);
    expect(plan.groups[0].subject).toBe('Action requested: Model retirement | 2 agents');
    expect(plan.excluded.map((e) => e.reason)).toEqual(['Owner unknown']);
  });

  it('builds the Model Assessment deep link with environmentId and agentId', () => {
    const [built] = buildImpactRows([impact({})], [entry({})], agents, AS_OF);
    const row = { ...built, environmentId: 'env-1', copilotAgentId: 'bot-1' };
    const withQuery = assessmentLink(row, 'https://apps.example/play/e/E/app/A?tenantId=T&deeplink=%2Fadvanced-testing%2Fmodel-assessment');
    expect(withQuery).toBe(
      'https://apps.example/play/e/E/app/A?tenantId=T&deeplink=%2Fadvanced-testing%2Fmodel-assessment&environmentId=env-1&agentId=bot-1',
    );
    expect(assessmentLink(row, 'https://kit.example/model-assessment').startsWith('https://kit.example/model-assessment?environmentId=')).toBe(true);
    // No base link found at runtime, or missing ids: no link (nothing hardcoded to fall back to).
    expect(assessmentLink(row, '')).toBe('');
    expect(assessmentLink({ ...row, copilotAgentId: undefined }, 'https://kit.example/x')).toBe('');
  });

  it('picks the Kit app that hosts Model Assessment at runtime, by display name, never the current app', () => {
    const apps = [
      { id: 'admin-app', displayName: 'Copilot Studio Kit', openUri: 'https://apps.example/play/e/E/app/admin-app' },
      { id: 'other', displayName: 'Something else', openUri: 'https://apps.example/play/e/E/app/other' },
      { id: 'kit-app', displayName: 'copilot studio kit makers', openUri: 'https://apps.example/play/e/E/app/kit-app' },
      { id: 'no-uri', displayName: 'Copilot Agent Kit', openUri: '' },
    ];
    expect(pickAssessmentApp(apps, ['Copilot Studio Kit', 'Copilot Studio Kit Makers'], 'ADMIN-APP')?.id).toBe('kit-app');
    expect(pickAssessmentApp(apps, ['Copilot Agent Kit'])).toBeUndefined();
  });

  it('builds the base link from the app play URL, adding tenantId and the deeplink route', () => {
    expect(buildAssessmentBase('https://apps.example/play/e/E/app/A', 'T', '/advanced-testing/model-assessment')).toBe(
      'https://apps.example/play/e/E/app/A?tenantId=T&deeplink=%2Fadvanced-testing%2Fmodel-assessment',
    );
    expect(buildAssessmentBase('https://apps.example/play/e/E/app/A?tenantId=X', 'T', '/r')).toBe(
      'https://apps.example/play/e/E/app/A?tenantId=X&deeplink=%2Fr',
    );
    expect(buildAssessmentBase('', 'T', '/r')).toBe('');
    expect(buildAssessmentBase('not a url', 'T', '/r')).toBe('');
  });

  it('owner email uses the runtime link, or tells the owner to open Model Assessment when none is found', () => {
    const [built] = buildImpactRows([impact({})], [entry({})], agents, AS_OF);
    const row = { ...built, environmentId: 'env-1', copilotAgentId: 'bot-1' };
    expect(buildOwnerEmail([row], 'https://apps.example/play/e/E/app/A?deeplink=%2Fx')).toContain('agentId=bot-1');
    const noLink = buildOwnerEmail([row], '');
    expect(noLink).toContain('Open Model Assessment in the Copilot Studio Kit app');
    expect(noLink).not.toContain('https://apps.example');
  });
});

describe('scans', () => {
  const scans: RetirementScan[] = [
    { id: 'S1', name: 'old', trigger: 'Scheduled', status: 'Succeeded', startedOn: '2026-12-01T06:00:00Z', completedOn: '2026-12-01T06:01:00Z' },
    { id: 'S2', name: 'new', trigger: 'Manual', status: 'Unknown', createdOn: '2026-12-02T10:00:00Z' },
  ];

  it('picks the newest scan and treats an unfinished one as running until the timeout', () => {
    const latest = latestScan(scans);
    expect(latest?.id).toBe('S2');
    expect(isScanRunning(latest, new Date('2026-12-02T10:05:00Z'))).toBe(true);
    expect(isScanRunning(latest, new Date('2026-12-02T10:30:00Z'))).toBe(false);
  });

  it('formats usage and placeholder agent states for display', () => {
    expect(formatCredits(undefined)).toBe('No usage data');
    expect(formatCredits(0)).toBe('0 credits');
    expect(formatCredits(1)).toBe('1 credit');
    expect(formatCredits(1234.6)).toBe((1235).toLocaleString() + ' credits');
    expect(cleanAgentState('NA')).toBeUndefined();
    expect(cleanAgentState(' n/a ')).toBeUndefined();
    expect(cleanAgentState('Quarantined')).toBe('Quarantined');
  });
});

describe('Copilot review fixes', () => {
  it('a queued email is not Notified yet, and cannot be queued twice', () => {
    const [row] = buildImpactRows([impact({ notificationStatus: 'Ready to notify' })], [entry({})], agents, AS_OF);
    expect(row.displayStatus).toBe('Queued');
    expect(row.eligible).toBe(false);
    expect(notifyBlockReason(row)).toBe('Email queued: waiting for delivery');
    const [sent] = buildImpactRows([impact({ notificationStatus: 'Notified' })], [entry({})], agents, AS_OF);
    expect(sent.displayStatus).toBe('Notified');
  });

  it('shows a digest email in the history of every agent it covered', () => {
    const rows = buildImpactRows(
      [impact({ id: 'I1', agentId: 'A1', environmentId: 'E1' }), impact({ id: 'I2', agentId: 'A2', environmentId: 'E1' })],
      [entry({})],
      [agents[0], { ...agents[1], ownerEmail: 'fin@contoso.com' }],
      AS_OF,
    );
    const body = buildOwnerEmail(rows);
    const digest = { id: 'N1', name: 'n', impactId: 'I1', recipient: 'FIN@contoso.com', body } as never;
    const other = { id: 'N2', name: 'n', impactId: 'X', recipient: 'someone@else.com', body } as never;
    expect(notificationsForImpact(rows[0], [digest, other])).toHaveLength(1);
    expect(notificationsForImpact(rows[1], [digest, other])).toHaveLength(1);
  });

  it('owner email does not claim the models are already filled in', () => {
    const [row] = buildImpactRows([impact({})], [entry({})], agents, AS_OF);
    const body = buildOwnerEmail([row]);
    expect(body).not.toContain('already filled in');
    expect(body).toContain('as the baseline');
  });
});
