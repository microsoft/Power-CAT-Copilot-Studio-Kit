/**
 * Compliance Hub — pure logic shared by the service, hooks and screens.
 * Choice values match the Kit's Compliance Case, Threshold Config and Action Policy columns.
 */

import type {
  ActionPolicy,
  BulkDecisionResult,
  CaseAction,
  CaseNote,
  CaseStatus,
  CaseViolation,
  ComplianceCase,
  EnforcementAction,
  RiskLevel,
  ThresholdOperator,
  ThresholdRule,
  ThresholdRuleInput,
} from '../contracts/types';

type Row = Record<string, unknown>;

export const STATUS_BY_VALUE: Readonly<Record<number, CaseStatus>> = {
  335350000: 'Open',
  335350001: 'Submitted',
  335350002: 'Approved',
  335350003: 'Rejected',
  335350004: 'Expired',
  335350006: 'Closed',
  335350007: 'Deleted',
  335350008: 'Not sent',
  335350009: 'Quarantined',
};

export const RISK_BY_VALUE: Readonly<Record<number, RiskLevel>> = {
  0: 'No risk',
  1: 'Low',
  2: 'Medium',
  3: 'High',
  4: 'None',
};

export const RISK_VALUE: Readonly<Partial<Record<RiskLevel, number>>> = { Low: 1, Medium: 2, High: 3 };

/** Risk levels an admin can assign to a threshold rule. */
export const EDITABLE_RISK_LEVELS: readonly RiskLevel[] = ['Low', 'Medium', 'High'];

/** Threshold Config Category choices. */
export const THRESHOLD_CATEGORIES: readonly { value: number; label: string }[] = [
  { value: 335350000, label: 'Authentication Mode' },
  { value: 335350001, label: 'Publication Status' },
  { value: 335350002, label: 'Environment Ring' },
  { value: 335350003, label: 'Runtime Credentials' },
  { value: 335350004, label: 'Capabilities' },
];

/** Threshold Config Filter Operator choices; the compliance scan compares the agent's value with the rule value. */
export const THRESHOLD_OPERATOR_VALUE: Readonly<Record<ThresholdOperator, number>> = {
  Equals: 335350000,
  'Not equals': 335350001,
  Contains: 335350002,
};

const OPERATOR_BY_VALUE: Readonly<Record<number, ThresholdOperator>> = Object.fromEntries(
  Object.entries(THRESHOLD_OPERATOR_VALUE).map(([label, value]) => [value, label as ThresholdOperator]),
);

const OUTCOME_BY_VALUE: Readonly<Record<number, string>> = { 335350000: 'Approve', 335350001: 'Reject' };

const CLASSIFICATION_BY_VALUE: Readonly<Record<number, string>> = {
  335350000: 'Public',
  335350001: 'Internal',
  335350002: 'Confidential',
  335350003: 'Restricted',
};

export const ENFORCEMENT_BY_VALUE: Readonly<Record<number, EnforcementAction>> = {
  335350000: 'Quarantine',
  335350001: 'Manual',
  335350002: 'Delete',
};

export const ENFORCEMENT_VALUE: Readonly<Record<Exclude<EnforcementAction, 'Unknown'>, number>> = {
  Quarantine: 335350000,
  Manual: 335350001,
  Delete: 335350002,
};

/** Cases in the High risk view that are due within this many days count as "nearing SLA". */
export const NEARING_SLA_DAYS = 7;

/** Number of cases shown on the dashboard's latest cases list. */
export const LATEST_CASES_COUNT = 20;

// ─── Row mapping ─────────────────────────────────────────────────────────────

export function text(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() === '' ? undefined : value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function num(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

function bool(value: unknown): boolean {
  return value === true || value === 1 || value === 'true' || value === 'Yes';
}

function choice<T>(map: Readonly<Record<number, T>>, value: unknown, fallback: T): T {
  const code = num(value);
  return code === undefined ? fallback : map[code] ?? fallback;
}

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function mapCase(row: Row): ComplianceCase {
  const agentRow = isRow(row.cat_Agent) ? row.cat_Agent : undefined;
  const agentName = text(row.cat_agentdisplayname) ?? text(agentRow?.cat_name) ?? 'Unnamed agent';
  return {
    id: String(row.cat_compliancecaseid ?? ''),
    caseNumber: text(row.cat_caseid) ?? '',
    agentName,
    agentId: text(row.cat_agentid),
    agent: agentRow
      ? {
          detailsId: text(agentRow.cat_agentdetailsid),
          agentId: text(agentRow.cat_agentid),
          name: text(agentRow.cat_name),
          environmentId: text(agentRow.cat_environmentid),
          environmentName: text(agentRow.cat_environmentname),
          createdBy: text(agentRow.cat_agentcreatedby),
          createdByUpn: text(agentRow.cat_agentcreatedbyupn),
        }
      : undefined,
    approvalId: text(row._cat_approval_value),
    status: choice(STATUS_BY_VALUE, row.cat_statusreason, 'Unknown'),
    riskLevel: choice(RISK_BY_VALUE, row.cat_risklevel, 'Unknown'),
    violations: text(row.cat_violations),
    isActive: num(row.statecode) === 0,
    isOrphan: bool(row.cat_isorphan),
    storedDaysRemaining: num(row.cat_daysremaining),
    expiryDate: text(row.cat_expirydate),
    createdOn: text(row.createdon),
    lastSubmitDate: text(row.cat_lastsubmitdate),
    intakeNoticeSent: text(row.cat_intakenoticesent),
    intakeCompleted: bool(row.cat_intakecompleted),
    adminConfirmedNotice: bool(row.cat_hasadminconfirmedtosendnotice),
    ownerEmail: text(row.cat_owneremail),
    businessJustification: text(row.cat_businessjustification),
    dataClassification: choice<string | undefined>(CLASSIFICATION_BY_VALUE, row.cat_dataclassification, undefined),
    expectedUsers: num(row.cat_expectednumberofusers),
    outcome: choice<string | undefined>(OUTCOME_BY_VALUE, row.cat_outcome, undefined),
    outcomeDate: text(row.cat_outcomedate),
    outcomeDecisionBy: text(row.cat_outcomedecisionby),
    outcomeReason: text(row.cat_outcomereason),
  };
}

export function mapViolation(row: Row): CaseViolation {
  return {
    id: String(row.cat_thresholdconfigid ?? ''),
    ruleName: text(row.cat_configid) ?? 'Unnamed rule',
    description: text(row.cat_description),
    mitigation: text(row.cat_mitigation),
    category: text(row['cat_category@OData.Community.Display.V1.FormattedValue']),
    riskLevel: choice(RISK_BY_VALUE, row.cat_risklevel, 'Unknown'),
  };
}

export function mapNote(row: Row): CaseNote {
  return {
    id: String(row.annotationid ?? ''),
    subject: text(row.subject),
    text: text(row.notetext),
    createdOn: text(row.createdon),
    modifiedOn: text(row.modifiedon),
  };
}

export function mapThreshold(row: Row): ThresholdRule {
  const categoryValue = num(row.cat_category);
  return {
    id: String(row.cat_thresholdconfigid ?? ''),
    name: text(row.cat_configid) ?? 'Unnamed rule',
    description: text(row.cat_description),
    category: text(row['cat_category@OData.Community.Display.V1.FormattedValue'])
      ?? THRESHOLD_CATEGORIES.find((category) => category.value === categoryValue)?.label,
    categoryValue,
    riskLevel: choice(RISK_BY_VALUE, row.cat_risklevel, 'Unknown'),
    enabled: bool(row.cat_enabled),
    mitigation: text(row.cat_mitigation),
    filterColumn: text(row.cat_filtercolumn),
    filterOperator: choice<ThresholdOperator | undefined>(OPERATOR_BY_VALUE, row.cat_filteroperator, undefined),
    value: typeof row.cat_defaultvalue === 'string' ? row.cat_defaultvalue : undefined,
    isActive: row.statecode === undefined || num(row.statecode) === 0,
  };
}

export type ThresholdField = keyof ThresholdRuleInput;

export const EMPTY_THRESHOLD_INPUT: ThresholdRuleInput = {
  name: '',
  categoryValue: null,
  riskLevel: null,
  description: '',
  mitigation: '',
  filterColumn: '',
  filterOperator: null,
  value: '',
};

export function thresholdToInput(rule: ThresholdRule): ThresholdRuleInput {
  return {
    name: rule.name === 'Unnamed rule' ? '' : rule.name,
    categoryValue: rule.categoryValue ?? null,
    riskLevel: RISK_VALUE[rule.riskLevel] === undefined ? null : rule.riskLevel,
    description: rule.description ?? '',
    mitigation: rule.mitigation ?? '',
    filterColumn: rule.filterColumn ?? '',
    filterOperator: rule.filterOperator ?? null,
    value: rule.value ?? '',
  };
}

/** Messages for the fields the compliance scan needs; empty when the rule can be saved. */
export function validateThresholdInput(input: ThresholdRuleInput): Partial<Record<ThresholdField, string>> {
  const errors: Partial<Record<ThresholdField, string>> = {};
  if (!input.name.trim()) errors.name = 'Enter a rule name.';
  if (input.categoryValue === null) errors.categoryValue = 'Select a category.';
  if (input.riskLevel === null || RISK_VALUE[input.riskLevel] === undefined) errors.riskLevel = 'Select a risk level.';
  if (!input.filterColumn.trim()) errors.filterColumn = 'Enter the agent column to check.';
  if (input.filterOperator === null) errors.filterOperator = 'Select an operator.';
  if (!input.value.trim()) errors.value = 'Enter the value to compare with.';
  return errors;
}

/** Threshold Config columns for a new or edited rule. */
export function thresholdPayload(input: ThresholdRuleInput): Row {
  const errors = validateThresholdInput(input);
  const first = Object.values(errors)[0];
  if (first) throw new Error(first);
  return {
    cat_configid: input.name.trim(),
    cat_category: input.categoryValue,
    cat_risklevel: RISK_VALUE[input.riskLevel as RiskLevel],
    cat_description: input.description.trim() || null,
    cat_mitigation: input.mitigation.trim() || null,
    cat_filtercolumn: input.filterColumn.trim(),
    cat_filteroperator: THRESHOLD_OPERATOR_VALUE[input.filterOperator as ThresholdOperator],
    cat_defaultvalue: input.value.trim(),
  };
}

export function mapPolicy(row: Row): ActionPolicy {
  return {
    id: String(row.cat_actionpolicyid ?? ''),
    policyId: text(row.cat_policyid),
    riskLevel: choice(RISK_BY_VALUE, row.cat_risklevel, 'Unknown'),
    description: text(row.cat_description),
    slaDays: num(row.cat_sladays) ?? null,
    enforcementAction: choice(ENFORCEMENT_BY_VALUE, row.cat_enforcementaction, 'Unknown'),
  };
}

// ─── Dates ───────────────────────────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Whole calendar days from `today` to `iso`; negative when the date has passed. */
export function daysUntil(iso: string | undefined, today: Date): number | undefined {
  if (!iso) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return Math.round((startOfDay(date) - startOfDay(today)) / DAY_MS);
}

/** Days left before the review deadline, from the expiry date or the stored column. */
export function remainingDays(item: ComplianceCase, today: Date): number | undefined {
  return daysUntil(item.expiryDate, today) ?? item.storedDaysRemaining;
}

export function formatDate(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function remainingDaysLabel(item: ComplianceCase, today: Date): string {
  const days = remainingDays(item, today);
  if (days === undefined) return 'Not sent';
  if (days < 0) return `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} overdue`;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

// ─── Case views (#518) ───────────────────────────────────────────────────────

export type CaseView =
  | 'active'
  | 'all'
  | 'high-risk'
  | 'high-risk-nearing-sla'
  | 'not-sent'
  | 'quarantined'
  | 'sla-breach'
  | 'missing-owner'
  | 'inactive';

export const CASE_VIEWS: readonly { value: CaseView; label: string }[] = [
  { value: 'active', label: 'Active cases' },
  { value: 'all', label: 'All cases' },
  { value: 'high-risk', label: 'High risk' },
  { value: 'high-risk-nearing-sla', label: `High risk nearing SLA (${NEARING_SLA_DAYS} days)` },
  { value: 'not-sent', label: 'Intake not sent' },
  { value: 'quarantined', label: 'Quarantined' },
  { value: 'sla-breach', label: 'SLA breaches' },
  { value: 'missing-owner', label: 'Missing owner' },
  { value: 'inactive', label: 'Inactive cases' },
];

export function isCaseView(value: string | null | undefined): value is CaseView {
  return CASE_VIEWS.some((view) => view.value === value);
}

export function isSlaBreach(item: ComplianceCase, today: Date): boolean {
  const days = remainingDays(item, today);
  return item.isActive && days !== undefined && days <= 0;
}

export function matchesView(item: ComplianceCase, view: CaseView, today: Date): boolean {
  switch (view) {
    case 'active': return item.isActive;
    case 'all': return true;
    case 'high-risk': return item.isActive && item.riskLevel === 'High';
    case 'high-risk-nearing-sla': {
      const days = remainingDays(item, today);
      return item.isActive && item.riskLevel === 'High' && days !== undefined && days > 0 && days <= NEARING_SLA_DAYS;
    }
    case 'not-sent': return item.status === 'Not sent';
    case 'quarantined': return item.status === 'Quarantined';
    case 'sla-breach': return isSlaBreach(item, today);
    case 'missing-owner': return item.isActive && item.isOrphan;
    case 'inactive': return !item.isActive;
  }
}

export const APPROVAL_STATUSES: readonly CaseStatus[] = ['Submitted', 'Not sent', 'Expired'];
export const COMPLETED_STATUSES: readonly CaseStatus[] = ['Approved', 'Rejected', 'Closed'];

// ─── Case actions ────────────────────────────────────────────────────────────

const DECIDABLE: readonly CaseStatus[] = ['Not sent', 'Open', 'Submitted', 'Expired', 'Quarantined'];
const ENFORCEABLE: readonly CaseStatus[] = ['Not sent', 'Open', 'Submitted', 'Expired', 'Approved', 'Quarantined'];

/** Approve and Reject are available until a decision has been recorded. */
export function canDecide(item: ComplianceCase): boolean {
  return DECIDABLE.includes(item.status) && !item.outcomeDate;
}

// The intake flow always sets the case to Open and restarts the SLA, so it must not reopen decided or deleted cases.
const INTAKE_ELIGIBLE: readonly CaseStatus[] = ['Not sent', 'Open'];

export function canSendIntakeNotice(item: ComplianceCase): boolean {
  return item.isActive && INTAKE_ELIGIBLE.includes(item.status) && !item.intakeNoticeSent && !item.intakeCompleted;
}

export function canEnforce(item: ComplianceCase): boolean {
  return ENFORCEABLE.includes(item.status);
}

export function showUnquarantine(item: ComplianceCase, agentQuarantined: boolean): boolean {
  return agentQuarantined || item.status === 'Quarantined';
}

/** Whether the flow started by a case action has updated the case yet. */
export function caseActionApplied(action: CaseAction, item: ComplianceCase): boolean {
  switch (action) {
    case 'send-intake': return Boolean(item.intakeNoticeSent);
    case 'quarantine': return item.status === 'Quarantined';
    case 'unquarantine': return item.status !== 'Quarantined';
    case 'delete': return item.status === 'Deleted' || !item.isActive;
  }
}

export function decisionBlockReason(item: ComplianceCase): string | undefined {
  if (item.outcomeDate) return 'A decision is already recorded';
  if (!DECIDABLE.includes(item.status)) return `Cases with status ${item.status} can't be approved`;
  return undefined;
}

// ─── Dashboard ───────────────────────────────────────────────────────────────

export const SCAN_START_GRACE_MS = 120_000;

/** The scan flow logs its run a few seconds after it starts, so a scan just started counts as running until its log shows it. */
export function scanStillStarting(startedAt: number, seenRunning: boolean, now: number): boolean {
  return !seenRunning && now - startedAt < SCAN_START_GRACE_MS;
}

export interface ComplianceKpis {
  openCases: number;
  slaBreaches: number;
  highRisk: number;
  missingOwner: number;
}

export function computeKpis(cases: readonly ComplianceCase[], today: Date): ComplianceKpis {
  let openCases = 0;
  let slaBreaches = 0;
  let highRisk = 0;
  let missingOwner = 0;
  for (const item of cases) {
    if (!item.isActive) continue;
    openCases += 1;
    if (isSlaBreach(item, today)) slaBreaches += 1;
    if (item.riskLevel === 'High') highRisk += 1;
    if (item.isOrphan) missingOwner += 1;
  }
  return { openCases, slaBreaches, highRisk, missingOwner };
}

export interface CountBucket {
  label: string;
  value: number;
}

/** Cases by status: Not sent, Approved and Rejected across all cases, the others among active cases. */
export function statusBuckets(cases: readonly ComplianceCase[]): CountBucket[] {
  const count = (predicate: (item: ComplianceCase) => boolean) => cases.filter(predicate).length;
  return [
    { label: 'Not sent', value: count((item) => item.status === 'Not sent') },
    { label: 'Submitted', value: count((item) => item.isActive && item.status === 'Submitted') },
    { label: 'Open', value: count((item) => item.isActive && item.status === 'Open') },
    { label: 'Quarantined', value: count((item) => item.isActive && item.status === 'Quarantined') },
    { label: 'Approved', value: count((item) => item.status === 'Approved') },
    { label: 'Rejected', value: count((item) => item.status === 'Rejected') },
  ];
}

export function riskBuckets(cases: readonly ComplianceCase[]): CountBucket[] {
  const active = cases.filter((item) => item.isActive);
  return (['High', 'Medium', 'Low'] as const).map((level) => ({
    label: level,
    value: active.filter((item) => item.riskLevel === level).length,
  }));
}

/** New cases per calendar month, oldest first, for the last `months` months including the current one. */
export function monthlyNewCases(cases: readonly ComplianceCase[], today: Date, months = 6): { month: Date; value: number }[] {
  const buckets = Array.from({ length: months }, (_, index) => ({
    month: new Date(today.getFullYear(), today.getMonth() - (months - 1 - index), 1),
    value: 0,
  }));
  for (const item of cases) {
    if (!item.createdOn) continue;
    const created = new Date(item.createdOn);
    if (Number.isNaN(created.getTime())) continue;
    const bucket = buckets.find(
      (entry) => entry.month.getFullYear() === created.getFullYear() && entry.month.getMonth() === created.getMonth(),
    );
    if (bucket) bucket.value += 1;
  }
  return buckets;
}

function time(iso: string | undefined): number {
  const value = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(value) ? 0 : value;
}

export function latestActiveCases(cases: readonly ComplianceCase[], count = LATEST_CASES_COUNT): ComplianceCase[] {
  return cases
    .filter((item) => item.isActive)
    .sort((a, b) => time(b.createdOn) - time(a.createdOn))
    .slice(0, count);
}

/** Violations text split into short tags. */
export function violationTags(violations: string | undefined): string[] {
  if (!violations) return [];
  return [...new Set(violations.split(/[,;\n]/).map((tag) => tag.trim()).filter(Boolean))];
}

// ─── Bulk approve (#510) ─────────────────────────────────────────────────────

export function partitionForDecision(cases: readonly ComplianceCase[]): {
  eligible: ComplianceCase[];
  skipped: { item: ComplianceCase; reason: string }[];
} {
  const eligible: ComplianceCase[] = [];
  const skipped: { item: ComplianceCase; reason: string }[] = [];
  for (const item of cases) {
    const reason = decisionBlockReason(item);
    if (reason) skipped.push({ item, reason });
    else eligible.push(item);
  }
  return { eligible, skipped };
}

/** Runs `task` for each item with at most `limit` in flight, keeping results in input order. */
export async function runWithConcurrency<T, R>(items: readonly T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

export interface BulkSummary {
  succeeded: number;
  failed: BulkDecisionResult[];
  warnings: BulkDecisionResult[];
}

export function summarizeBulk(results: readonly BulkDecisionResult[]): BulkSummary {
  return {
    succeeded: results.filter((result) => result.success).length,
    failed: results.filter((result) => !result.success),
    warnings: results.filter((result) => result.success && result.approvalWarning),
  };
}

// ─── Badges ──────────────────────────────────────────────────────────────────

export type BadgeColor = 'brand' | 'danger' | 'important' | 'informative' | 'severe' | 'subtle' | 'success' | 'warning';

export function riskColor(level: RiskLevel): BadgeColor {
  switch (level) {
    case 'High': return 'danger';
    case 'Medium': return 'warning';
    case 'Low': return 'success';
    default: return 'informative';
  }
}

export function statusColor(status: CaseStatus): BadgeColor {
  switch (status) {
    case 'Approved': return 'success';
    case 'Rejected':
    case 'Deleted': return 'danger';
    case 'Quarantined':
    case 'Expired': return 'warning';
    case 'Submitted':
    case 'Open': return 'brand';
    default: return 'informative';
  }
}

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Unknown error';
}

/**
 * Dataverse stores an email template subject and body as an XSL stylesheet with the content in CDATA sections.
 * Returns that content, or the value unchanged when it isn't wrapped.
 */
export function templateContent(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const sections = [...value.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((match) => match[1]);
  return sections.length > 0 ? sections.join('') : value;
}

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code.startsWith('#')) {
      const point = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
  });
}

/** The email editor can save a subject as HTML. Returns the subject as one line of plain text. */
export function subjectPlainText(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const plain = decodeEntities(value.replace(/<\/?[a-z][^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim();
  return plain || undefined;
}

export function validateTemplateSubject(subject: string): string | null {
  if (!subject.trim()) return 'Enter a subject.';
  return null;
}

function cdata(value: string): string {
  return `<![CDATA[${value.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The template columns that hold the subject, written the way the email template editor saves plain text. */
export function templateSubjectPayload(subject: string): Record<string, string> {
  const problem = validateTemplateSubject(subject);
  if (problem) throw new Error(problem);
  const plain = subject.replace(/\s+/g, ' ').trim();
  return {
    subject: `<?xml version="1.0" ?><xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:output method="text" indent="no"/><xsl:template match="/data">${cdata(plain)}</xsl:template></xsl:stylesheet>`,
    subjectpresentationxml: `<template><text>${cdata(plain)}</text></template>`,
    subjectsafehtml: escapeHtml(plain),
  };
}

/** The template columns that hold the message, in the format the email template editor uses. */
export function templateBodyPayload(html: string): Record<string, string> {
  if (!subjectPlainText(html)) throw new Error('Enter the message.');
  return {
    body: `<?xml version="1.0" ?><xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:output method="text" indent="no"/><xsl:template match="/data">${cdata(html)}</xsl:template></xsl:stylesheet>`,
    presentationxml: `<template><text>${cdata(html)}</text></template>`,
    safehtml: html,
  };
}

const UNSAFE_ELEMENTS = 'script, iframe, frame, object, embed, base, meta, link, form, input, button, textarea, select';

/** Returns the edited message HTML without active content, such as scripts, event handlers or javascript: links. */
export function cleanTemplateHtml(root: Element): string {
  const copy = root.cloneNode(true) as Element;
  copy.querySelectorAll(UNSAFE_ELEMENTS).forEach((element) => element.remove());
  [copy, ...copy.querySelectorAll('*')].forEach((element) => {
    [...element.attributes].forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const isUrl = ['href', 'src', 'action', 'formaction', 'xlink:href'].includes(name);
      const isScriptUrl = isUrl && (/^\s*(javascript|vbscript):/i.test(attribute.value) || (name !== 'src' && /^\s*data:/i.test(attribute.value)));
      if (name.startsWith('on') || name === 'contenteditable' || isScriptUrl) element.removeAttribute(attribute.name);
    });
  });
  return copy.innerHTML.trim();
}
