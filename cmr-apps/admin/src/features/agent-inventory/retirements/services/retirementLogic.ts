/**
 * Model Retirements — pure view logic (no Dataverse, no React).
 *
 * Joins impacts with the catalog and the live inventory and applies the prototype's rules:
 * - past migration date = Closed by schedule (not counted as an active impact)
 * - Urgent = active impact migrating within URGENT_DAYS (7) days
 * - gates: Past retirement date / Owner unknown / Check exception
 * - default-model and Microsoft 365 Copilot agents are never flagged
 * It also builds owner notification groups, email text and the Model Assessment hand-off.
 */

import type { AgentUsageRecord } from '../../contracts/types';
import type {
  CatalogRow,
  ImpactDisplayStatus,
  ImpactGate,
  ImpactRow,
  RetirementAgentInfo,
  RetirementCatalogEntry,
  RetirementHarness,
  RetirementNotification,
  RetirementImpact,
  RetirementScan,
  RetirementSummary,
  RetirementTiming,
} from '../contracts/types';
import {
  EMAIL_TEMPLATE_VERSION,
  EXCLUDED_AGENT_MODELS,
  MODEL_LIFECYCLE_GUIDANCE_URL,
  OWNER_EMAIL_TEMPLATE,
  URGENT_DAYS,
  USAGE_LOOKBACK_DAYS,
} from '../retirementConfig';

/** Kept for callers and tests; equals URGENT_DAYS. */
/** Key that identifies one agent across inventory syncs: agent (bot) id + environment id, lower-case. */
export function agentKeyOf(agentId?: string, environmentId?: string): string {
  return `${(agentId ?? '').trim().toLowerCase()}|${(environmentId ?? '').trim().toLowerCase()}`;
}

export const DEFAULT_URGENT_DAYS = URGENT_DAYS;

const DAY_MS = 86_400_000;

const normalizeModel = (value: string | undefined) => (value ?? '').replace(/[^a-z0-9]/gi, '').toLowerCase();

/** Normalises a Dataverse date or date-time value to yyyy-mm-dd (or undefined). */
export function toDateOnly(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match ? match[1] : undefined;
}

/** yyyy-mm-dd for a local date. */
export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local Date from yyyy-mm-dd. */
export function fromIsoDate(dateOnly: string): Date {
  const [y, m, d] = dateOnly.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Whole days from `asOf` (local calendar day) to the yyyy-mm-dd date. Negative = in the past. */
export function daysUntil(dateOnly: string | undefined, asOf: Date): number | null {
  if (!dateOnly) return null;
  const [y, m, d] = dateOnly.split('-').map(Number);
  if (!y || !m || !d) return null;
  const target = Date.UTC(y, m - 1, d);
  const today = Date.UTC(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());
  return Math.round((target - today) / DAY_MS);
}

export function timingOf(daysLeft: number | null, urgentDays = URGENT_DAYS): RetirementTiming {
  if (daysLeft === null) return 'noDate';
  if (daysLeft < 0) return 'past';
  if (daysLeft <= urgentDays) return 'urgent';
  return 'upcoming';
}

const TIMING_RANK: Record<RetirementTiming, number> = { urgent: 0, upcoming: 1, noDate: 2, past: 3 };

/** Sort comparator: urgent first, then upcoming, no date, past (closed); then by date. */
export function compareByUrgency(
  a: { timing: RetirementTiming; daysLeft: number | null },
  b: { timing: RetirementTiming; daysLeft: number | null },
): number {
  return TIMING_RANK[a.timing] - TIMING_RANK[b.timing]
    || (a.daysLeft ?? Number.MAX_SAFE_INTEGER) - (b.daysLeft ?? Number.MAX_SAFE_INTEGER);
}

/** Formats yyyy-mm-dd for display without shifting the day across time zones. */
export function formatDateOnly(dateOnly: string | undefined): string {
  if (!dateOnly) return 'Not announced';
  return fromIsoDate(dateOnly).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "Urgent · 7 days left", "Past · 3 days ago", "Due today", or "". */
export function timingLabel(timing: RetirementTiming, daysLeft: number | null): string {
  if (daysLeft === null) return '';
  if (daysLeft === 0) return 'Due today';
  if (timing === 'past') return `Past · ${Math.abs(daysLeft)} ${Math.abs(daysLeft) === 1 ? 'day' : 'days'} ago`;
  if (timing === 'urgent') return `Urgent · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
  return `${daysLeft} days left`;
}

/** Environment name with its type when known, for example "Contoso (Production)". */
export function environmentLabel(row: Pick<ImpactRow, 'environment' | 'environmentType'>): string {
  return row.environmentType ? `${row.environment} (${row.environmentType})` : row.environment;
}

/** Usage for display: "1,234 credits", "0 credits", or "No usage data" when nothing was recorded. */
export function formatCredits(credits: number | undefined): string {
  if (credits === undefined || Number.isNaN(credits)) return 'No usage data';
  const rounded = Math.round(credits);
  return `${rounded.toLocaleString()} ${rounded === 1 ? 'credit' : 'credits'}`;
}

/** Drops placeholder states such as "NA" that the inventory stores when the status is unknown. */
export function cleanAgentState(state: string | undefined): string | undefined {
  const value = state?.trim();
  if (!value || ['na', 'n/a', 'none', 'unknown', '-'].includes(value.toLowerCase())) return undefined;
  return value;
}

/** Why a row cannot be selected for a notification, or undefined when it can. */
export function notifyBlockReason(row: ImpactRow): string | undefined {
  if (row.eligible) return undefined;
  if (row.impactStatus === 'Resolved') return 'Resolved: no notification needed';
  if (row.closed) return 'Retirement date has passed';
  if (row.ownerUnknown) return 'No owner email: assign an owner in the inventory first';
  if (row.exception) return 'Check the exception before contacting the owner';
  if (row.displayStatus === 'Notified') return 'Owner already notified';
  if (row.displayStatus === 'Queued') return 'Email queued: waiting for delivery';
  return 'Not ready to notify';
}

function firstDefined(...values: (number | undefined)[]): number | undefined {
  return values.find((value) => value !== undefined && !Number.isNaN(value));
}

function lower(id: string | undefined): string | undefined {
  return id ? id.toLowerCase() : undefined;
}

function isExceptionCandidate(exceptions: string | undefined, location: string | undefined, harness: RetirementHarness) {
  if (!exceptions) return false;
  return (location ?? '').trim().toLowerCase() !== 'united states' || harness === 'Microsoft Copilot';
}

function usageByAgent(records: readonly AgentUsageRecord[]) {
  const usage = new Map<string, { credits: number; lastUsedOn?: string }>();
  for (const record of records) {
    if (!record.agentId?.trim() || !record.environmentId?.trim()) continue;
    const key = agentKeyOf(record.agentId, record.environmentId);
    const current = usage.get(key) ?? { credits: 0 };
    current.credits += record.billedCredits + record.nonBilledCredits;
    const date = toDateOnly(record.usageDate);
    if (date && (!current.lastUsedOn || date > current.lastUsedOn)) current.lastUsedOn = date;
    usage.set(key, current);
  }
  return usage;
}

/** Joins impacts with the catalog, inventory and recent usage history, scoped by agent and environment. */
export function buildImpactRows(
  impacts: RetirementImpact[],
  catalog: RetirementCatalogEntry[],
  agents: RetirementAgentInfo[],
  asOf: Date,
  urgentDays = URGENT_DAYS,
  usageRecords: readonly AgentUsageRecord[] = [],
): ImpactRow[] {
  const catalogById = new Map(catalog.map((entry) => [entry.id.toLowerCase(), entry]));
  const usage = usageByAgent(usageRecords);
  // Impacts identify their agent by agent id + environment id (no Agent Details lookup: those rows are
  // recreated on every inventory sync, so a lookup would break).
  const agentsByKey = new Map(agents
    .filter((agent) => agent.agentId)
    .map((agent) => [agentKeyOf(agent.agentId, agent.environmentId), agent]));

  const rows: ImpactRow[] = [];
  for (const impact of impacts) {
    const entry = impact.retirementId ? catalogById.get(impact.retirementId.toLowerCase()) : undefined;
    if (entry && entry.status === 'Dismissed') continue;
    const agent = impact.agentId ? agentsByKey.get(agentKeyOf(impact.agentId, impact.environmentId)) : undefined;
    const agentUsage = usage.get(agentKeyOf(impact.agentId, impact.environmentId));
    if (agent?.published === false) continue; // published configuration only
    const currentModel = impact.currentModel || entry?.retiringModel || 'Unknown model';
    if (EXCLUDED_AGENT_MODELS.includes(normalizeModel(currentModel))) continue;

    const migrationDate = entry?.migrationDate ?? impact.migrationDate;
    const daysLeft = daysUntil(migrationDate, asOf);
    const timing = timingOf(daysLeft, urgentDays);
    const closed = timing === 'past';
    const ownerEmail = agent?.ownerEmail || impact.ownerEmail;
    const owner = agent?.owner || impact.owner;
    const ownerUnknown = !ownerEmail; // an owner can only be notified with an email address
    const harness: RetirementHarness = entry?.harness ?? 'Not stated';
    const location = agent?.location;
    const exception = !closed && (impact.exceptionRequired || isExceptionCandidate(entry?.exceptions, location, harness));
    const resolved = impact.impactStatus === 'Resolved';

    let displayStatus: ImpactDisplayStatus = 'New';
    if (resolved) displayStatus = 'Resolved';
    else if (closed) displayStatus = 'Closed';
    else if (impact.notificationStatus === 'Notified') displayStatus = 'Notified';
    else if (impact.notificationStatus === 'Ready to notify') displayStatus = 'Queued';

    let gate: ImpactGate = '';
    if (closed) gate = 'Past retirement date';
    else if (ownerUnknown) gate = 'Owner unknown';
    else if (exception) gate = 'Check exception';

    rows.push({
      id: impact.id,
      retirementId: lower(impact.retirementId),
      agentDetailsId: lower(agent?.id),
      copilotAgentId: lower(impact.agentId) ?? agent?.agentId,
      environmentId: lower(impact.environmentId) ?? agent?.environmentId,
      location,
      agentName: agent?.name || impact.name.split(' · ')[0] || 'Unknown agent',
      environment: agent?.environmentName || impact.environment || 'Unknown environment',
      environmentType: agent?.environmentType?.trim() || undefined,
      agentState: cleanAgentState(agent?.status) ?? cleanAgentState(impact.agentState),
      owner,
      ownerEmail,
      ownerUnknown,
      currentModel,
      replacementModel: entry?.replacementModel || impact.replacementModel || 'Not specified',
      harness,
      sourceId: entry?.sourceId,
      sourceUrl: entry?.sourceUrl,
      sourceTitle: entry?.sourceTitle,
      exceptions: entry?.exceptions,
      extension: entry?.extension,
      migrationDate,
      daysLeft,
      timing,
      // History is authoritative, including a recorded zero; snapshots support older inventories.
      usageCredits: firstDefined(agentUsage?.credits, agent?.credits, impact.usageCredits180d),
      lastUsedOn: agentUsage?.lastUsedOn ?? toDateOnly(agent?.lastUsageDate) ?? impact.lastUsedOn,
      notificationStatus: impact.notificationStatus,
      exceptionRequired: impact.exceptionRequired,
      impactStatus: impact.impactStatus,
      closed,
      exception,
      gate,
      displayStatus,
      eligible: !resolved && !closed && !ownerUnknown && !exception && displayStatus !== 'Notified' && displayStatus !== 'Queued',
    });
  }
  return rows.sort((a, b) => compareByUrgency(a, b) || a.agentName.localeCompare(b.agentName));
}

/** Adds timing and active impact counts to each catalog entry. */
export function buildCatalogRows(
  catalog: RetirementCatalogEntry[],
  impacts: RetirementImpact[],
  asOf: Date,
  urgentDays = URGENT_DAYS,
): CatalogRow[] {
  const counts = new Map<string, number>();
  for (const impact of impacts) {
    if (impact.impactStatus !== 'Active' || !impact.retirementId) continue;
    const key = impact.retirementId.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const statusRank: Record<string, number> = {
    'Review required': 0, Proposed: 1, Confirmed: 2, Unknown: 3, Dismissed: 4,
  };
  return catalog
    .map((entry): CatalogRow => {
      const daysLeft = daysUntil(entry.migrationDate, asOf);
      return {
        ...entry,
        daysLeft,
        timing: timingOf(daysLeft, urgentDays),
        activeImpactCount: counts.get(entry.id.toLowerCase()) ?? 0,
      };
    })
    .sort((a, b) =>
      (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9)
      || compareByUrgency(a, b)
      || a.retiringModel.localeCompare(b.retiringModel));
}

/** Tool/prompt retirements and harness "Not stated" need an operator review (not matched). */
export function isManualCheck(entry: CatalogRow): boolean {
  return entry.status !== 'Dismissed' && entry.timing !== 'past'
    && (entry.modelType !== 'Agent model' || entry.harness === 'Not stated');
}

/** Counts for the cards and the dashboard strip. Only active (not closed) impacts count. */
export function summarize(rows: ImpactRow[], catalog: CatalogRow[]): RetirementSummary {
  const live = rows.filter((row) => row.impactStatus !== 'Resolved');
  const active = live.filter((row) => !row.closed);
  const agents = new Set<string>();
  const urgentAgents = new Set<string>();
  const unknownAgents = new Set<string>();
  const models = new Set<string>();
  const environments = new Set<string>();
  let exceptions = 0;
  let ready = 0;
  let next: { date: string; days: number } | undefined;

  for (const row of active) {
    const agentKey = row.copilotAgentId ? agentKeyOf(row.copilotAgentId, row.environmentId) : row.id;
    agents.add(agentKey);
    models.add(row.currentModel);
    environments.add(row.environment);
    if (row.timing === 'urgent') urgentAgents.add(agentKey);
    if (row.ownerUnknown) unknownAgents.add(agentKey);
    if (row.exception) exceptions += 1;
    if (row.eligible) ready += 1;
    if (row.migrationDate && row.daysLeft !== null && (!next || row.daysLeft < next.days)) {
      next = { date: row.migrationDate, days: row.daysLeft };
    }
  }

  const manualSources = new Set(catalog.filter(isManualCheck).map((entry) => entry.sourceId ?? entry.id));

  return {
    activeImpacts: active.length,
    impactedAgents: agents.size,
    impactedModels: models.size,
    impactedEnvironments: environments.size,
    urgentImpacts: urgentAgents.size,
    pastImpacts: live.length - active.length,
    closedImpacts: live.length - active.length,
    ownerUnknown: unknownAgents.size,
    manualChecks: manualSources.size,
    needsReview: catalog.filter((entry) => entry.status === 'Proposed' || entry.status === 'Review required').length,
    exceptionChecks: exceptions,
    readyToNotify: ready,
    nextMigrationDate: next?.date,
    nextMigrationDaysLeft: next ? next.days : null,
  };
}

/** The most recent scan (by start, then created time). */
export function latestScan(scans: RetirementScan[]): RetirementScan | undefined {
  const time = (scan: RetirementScan) => Date.parse(scan.startedOn ?? scan.createdOn ?? '') || 0;
  return [...scans].sort((a, b) => time(b) - time(a))[0];
}

/** A scan counts as running until the flow marks it complete (with a safety timeout). */
export function isScanRunning(scan: RetirementScan | undefined, now: Date, timeoutMinutes = 15): boolean {
  if (!scan) return false;
  if (scan.status === 'Succeeded' || scan.status === 'Failed' || scan.completedOn) return false;
  const started = Date.parse(scan.startedOn ?? scan.createdOn ?? '');
  if (!started) return true;
  return now.getTime() - started < timeoutMinutes * 60_000;
}

/** Case-insensitive search across the text columns of an impact row. */
export function matchesImpactSearch(row: ImpactRow, term: string): boolean {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;
  return [row.agentName, row.environment, row.owner, row.ownerEmail, row.currentModel, row.replacementModel, row.sourceId]
    .some((value) => value?.toLowerCase().includes(needle));
}

// ---------------------------------------------------------------------------
// Model Assessment hand-off
// ---------------------------------------------------------------------------

export interface AssessmentField {
  label: string;
  value: string;
  parameter: string;
}

export function assessmentFields(row: ImpactRow): AssessmentField[] {
  // Only environmentId and agentId travel in the link; the rest is shown so the owner knows what to test.
  return [
    { label: 'Agent', value: row.agentName, parameter: 'agentId' },
    { label: 'Environment', value: row.environment, parameter: 'environmentId' },
    { label: 'Current model (baseline)', value: row.currentModel, parameter: '' },
    { label: 'Replacement (candidate)', value: row.replacementModel, parameter: '' },
    { label: 'Publish before', value: formatDateOnly(row.migrationDate), parameter: '' },
    { label: 'Retirement notice', value: row.sourceId ?? 'Not recorded', parameter: '' },
  ];
}

/**
 * Model Assessment deep link for this agent: `<base>&environmentId=<envId>&agentId=<agentGuid>`.
 * agentId is the Copilot Studio agent (bot) GUID, not the Kit's Agent Details row id.
 * Works whether or not the base URL already has a query string.
 */
export function assessmentLink(row: ImpactRow, baseUrl: string): string {
  if (!baseUrl || !row.environmentId || !row.copilotAgentId) return '';
  const params = new URLSearchParams();
  params.set('environmentId', row.environmentId);
  params.set('agentId', row.copilotAgentId);
  const joiner = baseUrl.includes('?') ? (baseUrl.endsWith('?') || baseUrl.endsWith('&') ? '' : '&') : '?';
  return `${baseUrl}${joiner}${params.toString()}`;
}

export interface AssessmentAppCandidate {
  id: string;
  displayName: string;
  openUri: string;
}

/**
 * The Kit app that hosts Model Assessment: the first app whose display name matches one of `names`
 * (in that order of preference), that has a play URL and is not the app that is running now.
 */
export function pickAssessmentApp(
  apps: AssessmentAppCandidate[],
  names: readonly string[],
  currentAppId?: string,
): AssessmentAppCandidate | undefined {
  const norm = (v: string) => v.trim().toLowerCase();
  const usable = apps.filter((app) => app.openUri && norm(app.id) !== norm(currentAppId ?? ''));
  for (const name of names) {
    const found = usable.find((app) => norm(app.displayName) === norm(name));
    if (found) return found;
  }
  return undefined;
}

/**
 * Model Assessment base link from the app's play URL: keeps the URL's host, environment and app id,
 * makes sure tenantId is set (from the signed-in context) and adds `deeplink=<route>`.
 */
export function buildAssessmentBase(openUri: string, tenantId: string | undefined, route: string): string {
  if (!openUri) return '';
  let url: URL;
  try {
    url = new URL(openUri);
  } catch {
    return '';
  }
  if (tenantId && !url.searchParams.get('tenantId')) url.searchParams.set('tenantId', tenantId);
  url.searchParams.set('deeplink', route);
  return url.toString();
}

// ---------------------------------------------------------------------------
// Owner notifications
// ---------------------------------------------------------------------------

export interface NotificationGroup {
  recipient: string;
  owner: string;
  rows: ImpactRow[];
  subject: string;
  body: string;
  htmlBody: string;
  dedupeKey: string;
}

export interface NotificationPlan {
  groups: NotificationGroup[];
  excluded: { row: ImpactRow; reason: string }[];
}

/** Short stable hash (FNV-1a) used in dedupe keys. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function exclusionReason(row: ImpactRow): string {
  if (row.impactStatus === 'Resolved') return 'Resolved';
  if (row.closed) return 'Past retirement date (closed)';
  if (row.ownerUnknown) return 'Owner unknown';
  if (row.exception) return 'Check exception first';
  if (row.displayStatus === 'Notified') return 'Already notified';
  if (row.displayStatus === 'Queued') return 'Email already queued';
  return 'Not eligible';
}



/**
 * Notifications that covered this impact. One email can cover several of an owner's agents, but the
 * notification row links only one impact, so the others are matched by recipient plus the
 * "Agent: … / Environment: …" lines that buildOwnerEmail writes for every agent in the email.
 */
export function notificationsForImpact(row: ImpactRow, notifications: RetirementNotification[]): RetirementNotification[] {
  const id = row.id.toLowerCase();
  const email = (row.ownerEmail ?? '').trim().toLowerCase();
  const agentLine = `Agent: ${row.agentName}\nEnvironment: ${row.environment}`;
  return notifications.filter((n) => {
    if (n.impactId?.toLowerCase() === id) return true;
    if (!email || (n.recipient ?? '').trim().toLowerCase() !== email) return false;
    const body = n.body ?? '';
    return body.replace(/\r\n/g, '\n').includes(agentLine)
      || body.includes(`data-impact-id="${escapeEmailHtml(id)}"`);
  });
}
export function buildOwnerEmail(rows: ImpactRow[], assessmentBase = '', template = OWNER_EMAIL_TEMPLATE): string {
  const first = rows[0];
  const sections = rows.map((row) => [
    `Agent: ${row.agentName}`,
    `Environment: ${row.environment}`,
    `Harness: ${row.harness}`,
    `Current model: ${row.currentModel}`,
    `Planned replacement: ${row.replacementModel}`,
    `Retirement date: ${formatDateOnly(row.migrationDate)}${row.daysLeft !== null ? ` (${row.daysLeft} days remaining)` : ''}`,
    '',
    'On this date, the platform is scheduled to migrate the published agent to the replacement model automatically. An untested model change may reach production.',
    `Continue using retired AI models: ${row.extension || 'Not specified; verify the source announcement'}.`,
    `Exceptions: ${row.exceptions || 'None recorded; verify the source announcement.'}`,
    '',
    'Your next step: test the replacement in Model Assessment before publishing the change',
    `  1. Confirm ${row.replacementModel} is selectable for this agent in Copilot Studio.`,
    `  2. Open the assessment link below. It opens Model Assessment with ${row.agentName} selected. Set ${row.currentModel} as the baseline and ${row.replacementModel} as the candidate.`,
    '  3. Test representative conversations: frequent tasks, business-critical flows, answers that depend on tools or knowledge, and known edge cases.',
    '  4. Review differences in answers, tool use and tone. Adjust instructions if needed.',
    `  5. Publish the intended model or configuration change before ${formatDateOnly(row.migrationDate)}.`,
    '',
    assessmentLink(row, assessmentBase)
      ? `Open Model Assessment for this agent (Kit access required): ${assessmentLink(row, assessmentBase)}`
      : 'Open Model Assessment in the Copilot Studio Kit app and select this agent (Kit access required).',
    "Model Retirements only notifies you and fills in the assessment. It does not run Model Assessment or change your agent's model.",
    `Official guidance (no Kit access needed): ${MODEL_LIFECYCLE_GUIDANCE_URL}`,
    `Source: ${row.sourceId ?? 'Not recorded'}${row.sourceUrl ? ` - ${row.sourceUrl}` : ''}`,
    'Impact is based on the published configuration. Unpublished changes may not appear.',
  ].join('\n'));
  const replacements: Record<string, string> = {
    owner: first.owner || 'agent owner',
    agent: first.agentName,
    impacts: sections.join('\n\n--------------------------------\n\n'),
  };
  return template.replace(/\{\{(owner|agent|impacts)\}\}/g, (_match, key: string) => replacements[key]);
}

function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] ?? character);
}

function emailLink(label: string, url: string): string {
  if (!/^https?:\/\/\S+$/i.test(url)) return `${escapeEmailHtml(label)} (link unavailable)`;
  return `<a href="${escapeEmailHtml(url)}" target="_blank" rel="noopener noreferrer" style="color:#5b2c83">${escapeEmailHtml(label)}</a>`;
}

/** Email-safe table layout, with one assessment hand-off per impacted agent. */
export function buildOwnerEmailHtml(rows: ImpactRow[], assessmentBase = '', template = OWNER_EMAIL_TEMPLATE): string {
  const first = rows[0];
  const headingStyle = 'font-size:16px;margin:24px 0 12px;font-weight:600';
  const cellStyle = 'border:1px solid #c8c6c4;padding:10px;text-align:left;vertical-align:top';
  const headers = ['Agent', 'Environment', 'Model to replacement', 'Harness', 'Retirement date',
    `Usage (${USAGE_LOOKBACK_DAYS}d)`, 'Last used', 'Model Assessment'];
  const tableRows = rows.map((row) => {
    const link = assessmentLink(row, assessmentBase);
    const cells = [
      `<strong>${escapeEmailHtml(row.agentName)}</strong>`,
      escapeEmailHtml(environmentLabel(row)),
      `${escapeEmailHtml(row.currentModel)} &rarr;<br>${escapeEmailHtml(row.replacementModel)}`,
      escapeEmailHtml(row.harness),
      `${escapeEmailHtml(formatDateOnly(row.migrationDate))}${row.daysLeft !== null ? `<br>${escapeEmailHtml(timingLabel(row.timing, row.daysLeft))}` : ''}`,
      escapeEmailHtml(formatCredits(row.usageCredits)),
      escapeEmailHtml(row.lastUsedOn ? formatDateOnly(toDateOnly(row.lastUsedOn)) : 'No usage recorded'),
      link ? emailLink('Test in Model Assessment', link) : 'Open Model Assessment in the Kit and select this agent.',
    ];
    return `<tr data-impact-id="${escapeEmailHtml(row.id.toLowerCase())}">${cells.map((cell) => `<td style="${cellStyle}">${cell}</td>`).join('')}</tr>`;
  }).join('');
  const details = rows.map((row) => `<li style="margin-bottom:12px">
    <strong>${escapeEmailHtml(row.agentName)} (${escapeEmailHtml(environmentLabel(row))})</strong><br>
    Continue using retired AI models: ${escapeEmailHtml(row.extension || 'Not specified; verify the source announcement.')}<br>
    Exceptions: ${escapeEmailHtml(row.exceptions || 'None recorded; verify the source announcement.')}<br>
    ${row.sourceUrl ? emailLink(`Message Center post: ${row.sourceId || 'Source announcement'}`, row.sourceUrl) : `Message Center post: ${escapeEmailHtml(row.sourceId || 'Not recorded')}`}
  </li>`).join('');
  const agentCount = new Set(rows.map((row) => `${row.environmentId || row.environment}|${row.copilotAgentId || row.agentName}`)).size;
  const nextRetirement = rows.filter((row) => row.migrationDate && row.daysLeft !== null)
    .sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity))[0];
  const impacts = `<p><strong>${agentCount} impacted ${agentCount === 1 ? 'agent' : 'agents'}</strong>${nextRetirement
    ? ` &mdash; next retirement: <strong>${escapeEmailHtml(formatDateOnly(nextRetirement.migrationDate))}</strong> (${escapeEmailHtml(timingLabel(nextRetirement.timing, nextRetirement.daysLeft))})`
    : ' &mdash; retirement dates are shown below when announced.'}</p>
    <h2 style="${headingStyle}">Your impacted agents</h2>
    <table style="border-collapse:collapse;width:100%;font-size:13px">
      <thead><tr>${headers.map((header) => `<th scope="col" style="${cellStyle};background:#f3f2f1">${escapeEmailHtml(header)}</th>`).join('')}</tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
    <h2 style="${headingStyle}">What you need to do</h2>
    <ol style="padding-left:24px">
      <li style="margin-bottom:8px">Open each agent in Copilot Studio in the environment shown and confirm its replacement model is selectable.</li>
      <li style="margin-bottom:8px">Use <strong>Test in Model Assessment</strong> in the table (Kit access required). Set the current model as the baseline and the replacement as the candidate.</li>
      <li style="margin-bottom:8px">Test representative conversations: frequent tasks, business-critical flows, tool and knowledge use, and known edge cases. Compare answers, tool use and tone; adjust instructions if needed.</li>
      <li style="margin-bottom:8px">Publish the intended model or configuration change before the retirement date shown for each agent. Test before automatic migration so an untested model change does not reach production.</li>
      <li style="margin-bottom:8px">If an agent is no longer needed, follow your organization's agent retirement process.</li>
    </ol>
    <h2 style="${headingStyle}">Retirement notes and source announcements</h2>
    <p>On the retirement date, the platform is scheduled to migrate the published agent to the replacement model automatically.</p>
    <ul style="padding-left:24px">${details}</ul>
    <p>${emailLink('Official model lifecycle guidance (no Kit access needed)', MODEL_LIFECYCLE_GUIDANCE_URL)}</p>
    <p style="font-size:12px;color:#605e5c">Model Retirements provides notifications and the assessment hand-off. It does not run Model Assessment or change your agent's model. Impact is based on the published configuration; unpublished changes may not appear.</p>
    <p style="font-size:12px;color:#605e5c">You are receiving this because you own these agents in the Kit inventory. Questions? Contact your Power Platform environment administrator.</p>`;
  const replacements: Record<string, string> = {
    owner: escapeEmailHtml(first.owner || 'agent owner'),
    agent: escapeEmailHtml(first.agentName),
    impacts,
  };
  const content = escapeEmailHtml(template).replace(/\r\n|\r|\n/g, '<br>')
    .replace(/\{\{(owner|agent|impacts)\}\}/g, (_match, key: string) => replacements[key]);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:20px;background:#ffffff;color:#242424;font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5">${content}</body></html>`;
}

/**
 * Groups the selected impacts into one email per owner. Closed, owner-unknown, exception and
 * already-notified impacts are excluded with a reason.
 */
export function planNotifications(selected: ImpactRow[], assessmentBase = '', template = OWNER_EMAIL_TEMPLATE): NotificationPlan {
  const excluded: NotificationPlan['excluded'] = [];
  const byOwner = new Map<string, ImpactRow[]>();
  for (const row of selected) {
    if (!row.eligible || !row.ownerEmail) {
      excluded.push({ row, reason: exclusionReason(row) });
      continue;
    }
    const key = row.ownerEmail.toLowerCase();
    byOwner.set(key, [...(byOwner.get(key) ?? []), row]);
  }
  const groups = [...byOwner.entries()].map(([recipient, rows]): NotificationGroup => ({
    recipient,
    owner: rows[0].owner || recipient,
    rows,
    subject: `Action requested: Model retirement | ${rows.length === 1 ? rows[0].agentName : `${rows.length} agents`}`,
    body: buildOwnerEmail(rows, assessmentBase, template),
    htmlBody: buildOwnerEmailHtml(rows, assessmentBase, template),
    dedupeKey: `${recipient}|${EMAIL_TEMPLATE_VERSION}|${hashText(rows.map((r) => `${r.id}:${r.migrationDate}:${r.replacementModel}`).sort().join(';'))}`,
  }));
  return { groups, excluded };
}
