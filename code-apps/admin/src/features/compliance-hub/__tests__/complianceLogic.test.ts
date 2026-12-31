import { describe, expect, it } from 'vitest';
import type { ComplianceCase } from '../contracts/types';
import {
  canDecide,
  caseActionApplied,
  canSendIntakeNotice,
  computeKpis,
  latestActiveCases,
  mapCase,
  mapThreshold,
  matchesView,
  monthlyNewCases,
  partitionForDecision,
  remainingDaysLabel,
  riskBuckets,
  runWithConcurrency,
  SCAN_START_GRACE_MS,
  scanStillStarting,
  statusBuckets,
  summarizeBulk,
  thresholdToInput,
  violationTags,
} from '../services/complianceLogic';

const TODAY = new Date(2025, 5, 15);
const day = (offset: number) => new Date(2025, 5, 15 + offset).toISOString();

const OPEN = 335350000;
const SUBMITTED = 335350001;
const APPROVED = 335350002;
const REJECTED = 335350003;
const NOT_SENT = 335350008;
const QUARANTINED = 335350009;
const HIGH = 3;
const LOW = 1;

function makeCase(id: string, row: Record<string, unknown> = {}): ComplianceCase {
  return mapCase({
    cat_compliancecaseid: id,
    cat_caseid: `CASE-${id}`,
    statecode: 0,
    cat_statusreason: OPEN,
    cat_risklevel: LOW,
    ...row,
  });
}

describe('mapCase', () => {
  it('maps choice values, the expanded agent and the agent name fallback', () => {
    const item = mapCase({
      cat_compliancecaseid: 'a',
      cat_statusreason: QUARANTINED,
      cat_risklevel: HIGH,
      statecode: 1,
      cat_isorphan: true,
      cat_Agent: { cat_agentdetailsid: 'details', cat_name: 'Expense agent', cat_environmentid: 'env' },
    });

    expect(item).toMatchObject({
      status: 'Quarantined',
      riskLevel: 'High',
      isActive: false,
      isOrphan: true,
      agentName: 'Expense agent',
      agent: { detailsId: 'details', environmentId: 'env' },
    });
    expect(mapCase({ cat_compliancecaseid: 'b', cat_statusreason: 999 })).toMatchObject({ status: 'Unknown', agentName: 'Unnamed agent' });
  });
});

describe('case views', () => {
  const breach = makeCase('breach', { cat_expirydate: day(0) });
  const nearing = makeCase('nearing', { cat_risklevel: HIGH, cat_expirydate: day(7) });
  const highLater = makeCase('high-later', { cat_risklevel: HIGH, cat_expirydate: day(8) });
  const orphan = makeCase('orphan', { cat_isorphan: true });
  const inactive = makeCase('inactive', { statecode: 1, cat_statusreason: APPROVED, cat_expirydate: day(-5) });
  const notSent = makeCase('not-sent', { cat_statusreason: NOT_SENT });
  const all = [breach, nearing, highLater, orphan, inactive, notSent];
  const idsIn = (view: Parameters<typeof matchesView>[1]) => all.filter((item) => matchesView(item, view, TODAY)).map((item) => item.id);

  it('treats an active case due today or earlier as an SLA breach', () => {
    expect(idsIn('sla-breach')).toEqual(['breach']);
  });

  it('limits high risk nearing SLA to cases due within seven days', () => {
    expect(idsIn('high-risk')).toEqual(['nearing', 'high-later']);
    expect(idsIn('high-risk-nearing-sla')).toEqual(['nearing']);
  });

  it('separates active, inactive, orphaned and not sent cases', () => {
    expect(idsIn('active')).not.toContain('inactive');
    expect(idsIn('inactive')).toEqual(['inactive']);
    expect(idsIn('missing-owner')).toEqual(['orphan']);
    expect(idsIn('not-sent')).toEqual(['not-sent']);
    expect(idsIn('all')).toHaveLength(all.length);
  });

  it('counts dashboard KPIs from active cases only', () => {
    expect(computeKpis(all, TODAY)).toEqual({ openCases: 5, slaBreaches: 1, highRisk: 2, missingOwner: 1 });
  });
});

describe('remainingDaysLabel', () => {
  it('labels remaining, overdue and missing deadlines', () => {
    expect(remainingDaysLabel(makeCase('a', { cat_expirydate: day(1) }), TODAY)).toBe('1 day');
    expect(remainingDaysLabel(makeCase('b', { cat_expirydate: day(-3) }), TODAY)).toBe('3 days overdue');
    expect(remainingDaysLabel(makeCase('c', { cat_daysremaining: 4 }), TODAY)).toBe('4 days');
    expect(remainingDaysLabel(makeCase('d'), TODAY)).toBe('Not sent');
  });
});

describe('dashboard buckets', () => {
  const cases = [
    makeCase('1', { cat_statusreason: NOT_SENT, statecode: 1 }),
    makeCase('2', { cat_statusreason: SUBMITTED, cat_risklevel: HIGH }),
    makeCase('3', { cat_statusreason: SUBMITTED, statecode: 1 }),
    makeCase('4', { cat_statusreason: APPROVED, statecode: 1 }),
    makeCase('5', { cat_statusreason: QUARANTINED, cat_risklevel: HIGH }),
    makeCase('6', { cat_statusreason: REJECTED, statecode: 1 }),
  ];

  it('counts Not sent, Approved and Rejected across all cases and the others among active cases', () => {
    expect(statusBuckets(cases)).toEqual([
      { label: 'Not sent', value: 1 },
      { label: 'Submitted', value: 1 },
      { label: 'Open', value: 0 },
      { label: 'Quarantined', value: 1 },
      { label: 'Approved', value: 1 },
      { label: 'Rejected', value: 1 },
    ]);
  });

  it('counts active cases by risk level', () => {
    expect(riskBuckets(cases)).toEqual([
      { label: 'High', value: 2 },
      { label: 'Medium', value: 0 },
      { label: 'Low', value: 0 },
    ]);
  });

  it('counts new cases per month across a year boundary and ignores older cases', () => {
    const january = new Date(2025, 0, 20);
    const monthly = monthlyNewCases([
      makeCase('a', { createdon: new Date(2025, 0, 2).toISOString() }),
      makeCase('b', { createdon: new Date(2024, 11, 31).toISOString() }),
      makeCase('c', { createdon: new Date(2024, 10, 5).toISOString() }),
      makeCase('d', { createdon: 'not a date' }),
    ], january, 2);

    expect(monthly.map((entry) => [entry.month.getFullYear(), entry.month.getMonth(), entry.value])).toEqual([
      [2024, 11, 1],
      [2025, 0, 1],
    ]);
  });

  it('lists the newest active cases first', () => {
    const latest = latestActiveCases([
      makeCase('old', { createdon: day(-10) }),
      makeCase('closed', { createdon: day(0), statecode: 1 }),
      makeCase('new', { createdon: day(-1) }),
    ], 5);
    expect(latest.map((item) => item.id)).toEqual(['new', 'old']);
  });

  it('splits violations into unique tags', () => {
    expect(violationTags('No auth; Public, No auth\nGenerative')).toEqual(['No auth', 'Public', 'Generative']);
  });
});

describe('bulk approve', () => {
  it('skips cases that are decided or closed', () => {
    const { eligible, skipped } = partitionForDecision([
      makeCase('open'),
      makeCase('decided', { cat_outcomedate: day(-1) }),
      makeCase('approved', { cat_statusreason: APPROVED }),
    ]);

    expect(eligible.map((item) => item.id)).toEqual(['open']);
    expect(skipped.map(({ item, reason }) => [item.id, reason])).toEqual([
      ['decided', 'A decision is already recorded'],
      ['approved', "Cases with status Approved can't be approved"],
    ]);
    expect(canDecide(makeCase('quarantined', { cat_statusreason: QUARANTINED }))).toBe(true);
  });

  it('offers the intake notice only for active Not sent or Open cases without a notice', () => {
    expect(canSendIntakeNotice(makeCase('not-sent', { cat_statusreason: NOT_SENT }))).toBe(true);
    expect(canSendIntakeNotice(makeCase('open'))).toBe(true);
    expect(canSendIntakeNotice(makeCase('sent', { cat_intakenoticesent: day(-1) }))).toBe(false);
    expect(canSendIntakeNotice(makeCase('completed', { cat_intakecompleted: true }))).toBe(false);
    expect(canSendIntakeNotice(makeCase('approved', { cat_statusreason: APPROVED }))).toBe(false);
    expect(canSendIntakeNotice(makeCase('rejected', { cat_statusreason: REJECTED }))).toBe(false);
    expect(canSendIntakeNotice(makeCase('inactive', { cat_statusreason: NOT_SENT, statecode: 1 }))).toBe(false);
  });

  it('waits for the flow behind each case action to update the case', () => {
    const notSent = makeCase('a', { cat_statusreason: NOT_SENT });
    expect(caseActionApplied('send-intake', notSent)).toBe(false);
    expect(caseActionApplied('send-intake', makeCase('b', { cat_intakenoticesent: day(0) }))).toBe(true);
    expect(caseActionApplied('quarantine', notSent)).toBe(false);
    expect(caseActionApplied('quarantine', makeCase('c', { cat_statusreason: QUARANTINED }))).toBe(true);
    expect(caseActionApplied('unquarantine', makeCase('d', { cat_statusreason: QUARANTINED }))).toBe(false);
    expect(caseActionApplied('unquarantine', makeCase('e'))).toBe(true);
    expect(caseActionApplied('delete', notSent)).toBe(false);
    expect(caseActionApplied('delete', makeCase('f', { cat_statusreason: 335350007, statecode: 1 }))).toBe(true);
  });

  it('counts a just-started scan as running until its log shows it or the grace period ends', () => {
    const startedAt = Date.parse('2026-01-01T10:00:00Z');
    expect(scanStillStarting(startedAt, false, startedAt + 5_000)).toBe(true);
    expect(scanStillStarting(startedAt, true, startedAt + 5_000)).toBe(false);
    expect(scanStillStarting(startedAt, false, startedAt + SCAN_START_GRACE_MS)).toBe(false);
  });

  it('limits concurrent work and keeps results in input order', async () => {
    let running = 0;
    let peak = 0;
    const results = await runWithConcurrency([30, 10, 20, 5], 2, async (delay) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, delay));
      running -= 1;
      return delay * 2;
    });

    expect(results).toEqual([60, 20, 40, 10]);
    expect(peak).toBe(2);
  });

  it('summarizes successes, failures and approval warnings', () => {
    const summary = summarizeBulk([
      { caseId: '1', caseNumber: 'C1', success: true },
      { caseId: '2', caseNumber: 'C2', success: false, error: 'Flow failed' },
      { caseId: '3', caseNumber: 'C3', success: true, approvalWarning: 'Approval not closed' },
    ]);

    expect(summary.succeeded).toBe(2);
    expect(summary.failed.map((result) => result.caseId)).toEqual(['2']);
    expect(summary.warnings.map((result) => result.caseId)).toEqual(['3']);
  });
});

describe('threshold rules', () => {
  it('fills the edit form from a threshold row', () => {
    const rule = mapThreshold({
      cat_thresholdconfigid: 'rule-1',
      cat_configid: 'Maker credentials',
      cat_category: 335350003,
      cat_risklevel: 2,
      cat_enabled: true,
      cat_filtercolumn: 'cat_usesconnectormakerauthcontextcode',
      cat_filteroperator: 335350000,
      cat_defaultvalue: '1',
      statecode: 1,
    });

    expect(rule).toMatchObject({ category: 'Runtime Credentials', isActive: false });
    expect(thresholdToInput(rule)).toEqual({
      name: 'Maker credentials',
      categoryValue: 335350003,
      riskLevel: 'Medium',
      description: '',
      mitigation: '',
      filterColumn: 'cat_usesconnectormakerauthcontextcode',
      filterOperator: 'Equals',
      value: '1',
    });
  });
});
