/**
 * Model Retirements — Dataverse access through the existing connector.
 *
 * Choice columns are read and written through the generated choice maps, matched by label,
 * so the code does not depend on the numeric option values chosen in the maker portal.
 */

import type { IOperationResult } from '@microsoft/power-apps/data';
import { MicrosoftDataverseService } from '../../../../generated/services/MicrosoftDataverseService';
import { extractSkiptokenFromNextLink } from '../../../conversation-analyzer/utils/dataversePagination';
import {
  Cat_modelretirementscat_confirmedby,
  Cat_modelretirementscat_harnesscode,
  Cat_modelretirementscat_modeltypecode,
  Cat_modelretirementscat_status,
} from '../../../../generated/models/Cat_modelretirementsModel';
import {
  Cat_modelretirementimpactscat_impactstatuscode,
  Cat_modelretirementimpactscat_notificationstatuscode,
} from '../../../../generated/models/Cat_modelretirementimpactsModel';
import {
  Cat_modelretirementnotificationscat_audience,
  Cat_modelretirementnotificationscat_resultcode,
} from '../../../../generated/models/Cat_modelretirementnotificationsModel';
import {
  Cat_modelretirementscanscat_statuscode,
  Cat_modelretirementscanscat_triggercode,
} from '../../../../generated/models/Cat_modelretirementscansModel';
import { paginatedFetchAll } from '../../../../shared/services/paginatedFetchAll';
import type {
  ImpactNotificationStatus,
  ImpactStatus,
  NotificationAudience,
  NotificationResult,
  RetirementAgentInfo,
  RetirementCatalogEntry,
  RetirementHarness,
  RetirementImpact,
  RetirementModelType,
  RetirementNotification,
  RetirementScan,
  RetirementStatus,
  ScanStatus,
  ScanTrigger,
} from '../contracts/types';
import { toDateOnly } from './retirementLogic';

type Row = Record<string, unknown>;
type ChoiceMap = Readonly<Record<number, string>>;

// ---------------------------------------------------------------------------
// Choice helpers — match by label, ignoring case, spaces and punctuation.
// ---------------------------------------------------------------------------

const normalize = (value: string) => value.replace(/[^a-z0-9]/gi, '').toLowerCase();

function choiceLabel(map: ChoiceMap, value: unknown): string | undefined {
  if (typeof value === 'number') return map[value];
  if (typeof value === 'string' && /^\d+$/.test(value)) return map[Number(value)];
  return undefined;
}

function readChoice<T extends string>(
  map: ChoiceMap,
  value: unknown,
  labels: ReadonlyArray<readonly [T, ...string[]]>,
  fallback: T,
): T {
  const label = choiceLabel(map, value);
  if (!label) return fallback;
  const key = normalize(label);
  const found = labels.find(([, ...aliases]) => aliases.some((alias) => normalize(alias) === key));
  return found ? found[0] : fallback;
}

function choiceValue(map: ChoiceMap, ...aliases: string[]): number {
  const keys = aliases.map(normalize);
  for (const [value, label] of Object.entries(map)) {
    if (keys.includes(normalize(label))) return Number(value);
  }
  throw new Error(`Choice option "${aliases[0]}" was not found. Check the column's options in Dataverse.`);
}

/**
 * "Confirmed By" (Person / AI auto) is optional: if the column is not in the table, or the data
 * source was generated before it was added, the page still works and simply does not show it.
 */
const confirmedByChoices = Cat_modelretirementscat_confirmedby;

const STATUS_LABELS = [
  ['Proposed', 'Proposed'],
  ['Confirmed', 'Confirmed'],
  ['Review required', 'Review required', 'Reviewrequired'],
  ['Dismissed', 'Dismissed'],
] as const;

const HARNESS_LABELS = [
  ['Standard', 'Standard'],
  // Shown as "Microsoft Copilot". The Dataverse label can still be "GitHub Copilot".
  ['Microsoft Copilot', 'Microsoft Copilot', 'GitHub Copilot', 'GithubCopilot'],
  ['Copilot Chat', 'Copilot Chat', 'Declarative'],
  ['Not stated', 'Not stated'],
] as const;

const MODEL_TYPE_LABELS = [
  ['Agent model', 'Agent model'],
  ['Tool model', 'Tool model'],
  ['Prompt model', 'Prompt model'],
] as const;

const NOTIFICATION_STATUS_LABELS = [
  ['New', 'New'],
  ['Ready to notify', 'Ready to notify'],
  ['Notified', 'Notified'],
  ['Owner unknown', 'Owner unknown'],
  ['Check exception', 'Check exception'],
] as const;

const IMPACT_STATUS_LABELS = [['Active', 'Active'], ['Resolved', 'Resolved']] as const;
const SCAN_STATUS_LABELS = [['Running', 'Running'], ['Succeeded', 'Succeeded'], ['Failed', 'Failed']] as const;
const SCAN_TRIGGER_LABELS = [['Scheduled', 'Scheduled'], ['Manual', 'Manual']] as const;
const AUDIENCE_LABELS = [['Operator', 'Operator'], ['Owner', 'Owner']] as const;
const RESULT_LABELS = [['Simulated', 'Simulated'], ['Sent', 'Sent'], ['Failed', 'Failed']] as const;

// ---------------------------------------------------------------------------
// Column lists — documentation of the columns this feature reads. Requests do
// NOT pass them as $select: a single missing optional column would make
// Dataverse reject the whole query, so all columns are read and mapped
// defensively instead. These tables are small (one row per retirement / impact).
// ---------------------------------------------------------------------------

export const CATALOG_SELECT = [
  'cat_modelretirementid', 'cat_name', 'cat_retiringmodel', 'cat_modeltypecode', 'cat_harnesscode',
  'cat_replacementmodel', 'cat_migrationdate', 'cat_status', 'cat_manualcheckrequired',
  'cat_catalogversion', 'cat_changecount', 'cat_sourceid', 'cat_sourcetitle', 'cat_sourceurl',
  'cat_pendingreplacementmodel', 'cat_pendingmigrationdate', 'cat_dismissreason', 'modifiedon',
  'cat_confirmedby',
];

export const IMPACT_SELECT = [
  'cat_modelretirementimpactid', 'cat_name', '_cat_retirement_value', 'cat_agentid', 'cat_environmentid',
  'cat_environment', 'cat_agentstate', 'cat_owner', 'cat_owneremail', 'cat_ownerunknown', 'cat_currentmodel',
  'cat_replacementmodel', 'cat_migrationdate', 'cat_usagecredits180d', 'cat_lastusedon',
  'cat_notificationstatuscode', 'cat_exceptionrequired', 'cat_impactstatuscode', 'cat_lastmatchedon',
];

export const NOTIFICATION_SELECT = [
  'cat_modelretirementnotificationid', 'cat_name', 'cat_recipient', 'cat_audience', 'cat_subject',
  'cat_templateversion', 'cat_senton', 'cat_resultcode', 'cat_impactcount', 'createdon',
];

export const SCAN_SELECT = [
  'cat_modelretirementscanid', 'cat_name', 'cat_triggercode', 'cat_statuscode', 'cat_startedon', 'cat_completedon',
  'cat_agentsscanned', 'cat_impactsfound', 'cat_error', 'createdon',
];

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const num = (value: unknown): number | undefined => {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : undefined;
};

const bool = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 'true';

function mapCatalog(row: Row): RetirementCatalogEntry {
  return {
    id: String(row.cat_modelretirementid ?? ''),
    name: text(row.cat_name) ?? '',
    retiringModel: text(row.cat_retiringmodel) ?? 'Unknown model',
    modelType: readChoice<RetirementModelType>(Cat_modelretirementscat_modeltypecode, row.cat_modeltypecode, MODEL_TYPE_LABELS, 'Unknown'),
    harness: readChoice<RetirementHarness>(Cat_modelretirementscat_harnesscode, row.cat_harnesscode, HARNESS_LABELS, 'Not stated'),
    replacementModel: text(row.cat_replacementmodel),
    migrationDate: toDateOnly(text(row.cat_migrationdate)),
    status: readChoice<RetirementStatus>(Cat_modelretirementscat_status, row.cat_status, STATUS_LABELS, 'Unknown'),
    confirmedByAi: confirmedByChoices
      ? ['ai', 'aiauto'].includes(normalize(choiceLabel(confirmedByChoices, row.cat_confirmedby) ?? ''))
      : false,
    manualCheckRequired: bool(row.cat_manualcheckrequired),
    catalogVersion: num(row.cat_catalogversion) ?? 1,
    changeCount: num(row.cat_changecount) ?? 0,
    sourceId: text(row.cat_sourceid),
    sourceTitle: text(row.cat_sourcetitle),
    sourceUrl: text(row.cat_sourceurl),
    pendingReplacementModel: text(row.cat_pendingreplacementmodel),
    pendingMigrationDate: toDateOnly(text(row.cat_pendingmigrationdate)),
    dismissReason: text(row.cat_dismissreason),
    exceptions: text(row.cat_exceptions),
    extension: text(row.cat_extension),
    modifiedOn: text(row.modifiedon),
  };
}

/** First non-empty text value among the given columns. */
function firstText(row: Row, ...columns: string[]): string | undefined {
  for (const column of columns) {
    const value = text(row[column]);
    if (value) return value;
  }
  return undefined;
}

/** A lookup's GUID, found by its expected name or by a name pattern (lookup names vary). */
function lookupId(row: Row, expected: string, pattern: RegExp, exclude?: RegExp): string | undefined {
  const direct = text(row[expected]);
  if (direct) return direct;
  const key = Object.keys(row).find((k) =>
    /^_.*_value$/.test(k) && pattern.test(k) && !(exclude && exclude.test(k)));
  return key ? text(row[key]) : undefined;
}

function mapImpact(row: Row): RetirementImpact {
  return {
    id: String(row.cat_modelretirementimpactid ?? ''),
    name: text(row.cat_name) ?? '',
    retirementId: lookupId(row, '_cat_retirement_value', /retire?ment|retirment/i, /impact/i),
    agentId: text(row.cat_agentid),
    environmentId: text(row.cat_environmentid),
    environment: firstText(row, 'cat_environment', 'cat_enivronment', 'cat_environmentname'),
    agentState: firstText(row, 'cat_agentstate', 'cat_agentstatus'),
    owner: firstText(row, 'cat_owner', 'cat_agentowner'),
    ownerEmail: firstText(row, 'cat_owneremail', 'cat_agentowneremail'),
    ownerUnknown: bool(row.cat_ownerunknown),
    currentModel: text(row.cat_currentmodel),
    replacementModel: text(row.cat_replacementmodel),
    migrationDate: toDateOnly(text(row.cat_migrationdate)),
    usageCredits180d: num(row.cat_usagecredits180d),
    lastUsedOn: toDateOnly(text(row.cat_lastusedon)),
    notificationStatus: readChoice<ImpactNotificationStatus>(
      Cat_modelretirementimpactscat_notificationstatuscode, row.cat_notificationstatuscode, NOTIFICATION_STATUS_LABELS, 'Unknown'),
    exceptionRequired: bool(row.cat_exceptionrequired),
    impactStatus: readChoice<ImpactStatus>(
      Cat_modelretirementimpactscat_impactstatuscode, row.cat_impactstatuscode, IMPACT_STATUS_LABELS, 'Unknown'),
    lastMatchedOn: text(row.cat_lastmatchedon),
  };
}

function mapNotification(row: Row): RetirementNotification {
  return {
    id: String(row.cat_modelretirementnotificationid ?? ''),
    name: text(row.cat_name) ?? '',
    impactId: lookupId(row, '_cat_impact_value', /impact/i),
    recipient: text(row.cat_recipient),
    audience: readChoice<NotificationAudience>(Cat_modelretirementnotificationscat_audience, row.cat_audience, AUDIENCE_LABELS, 'Unknown'),
    subject: text(row.cat_subject),
    templateVersion: text(row.cat_templateversion),
    sentOn: text(row.cat_senton) ?? text(row.createdon),
    result: readChoice<NotificationResult>(Cat_modelretirementnotificationscat_resultcode, row.cat_resultcode, RESULT_LABELS, 'Queued'),
    impactCount: num(row.cat_impactcount) ?? 0,
    body: text(row.cat_body),
  };
}

function mapScan(row: Row): RetirementScan {
  return {
    id: String(row.cat_modelretirementscanid ?? ''),
    name: text(row.cat_name) ?? '',
    trigger: readChoice<ScanTrigger>(Cat_modelretirementscanscat_triggercode, row.cat_triggercode, SCAN_TRIGGER_LABELS, 'Unknown'),
    status: readChoice<ScanStatus>(Cat_modelretirementscanscat_statuscode, row.cat_statuscode, SCAN_STATUS_LABELS, 'Unknown'),
    startedOn: text(row.cat_startedon),
    completedOn: text(row.cat_completedon),
    createdOn: text(row.createdon),
    agentsScanned: num(row.cat_agentsscanned),
    impactsFound: num(row.cat_impactsfound),
    error: text(row.cat_error),
  };
}

/** Agent Details columns present in older and newer Kit versions alike. */
const FALLBACK_AGENT_SELECT = [
  'cat_agentdetailsid', 'cat_agentid', 'cat_name', 'cat_environmentid', 'cat_environmentname',
  'cat_location', 'cat_lastusagedate', 'cat_model',
];

function ensureSuccess<T>(result: IOperationResult<T>, action: string): T | undefined {
  if (!result.success) {
    console.error(`[ModelRetirements] Unable to ${action}`, result.error);
    throw new Error((result.error as Error | undefined)?.message ?? `Unable to ${action}.`);
  }
  return result.data;
}

/** Wraps a load so the console and the page say which table failed and why. */
async function loadTable<T>(table: string, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    console.error(`[ModelRetirements] Loading ${table} failed`, error);
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${table}: ${message}`);
  }
}

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function listRows(
  entity: string,
  options: { select?: string[]; orderBy?: string[]; top?: number; skipToken?: string } = {},
): Promise<IOperationResult<Row[]>> {
  const result = await MicrosoftDataverseService.ListRecordsWithOrganization(
    'current',
    entity,
    undefined,
    undefined,
    undefined,
    undefined,
    options.select?.join(','),
    undefined,
    options.orderBy?.join(','),
    undefined,
    undefined,
    options.top,
    options.skipToken,
  );
  const data = ensureSuccess(result, `load ${entity}`);
  const rows: unknown = data?.value;
  if (!Array.isArray(rows) || !rows.every(isRow)) {
    throw new Error(`The Dataverse connector returned an invalid ${entity} response.`);
  }
  const nextLink = text(data?.['@odata.nextLink']) ?? text(data?.nextLink);
  const skipToken = result.skipToken ?? extractSkiptokenFromNextLink(nextLink);
  if (nextLink && !skipToken) {
    throw new Error(`The Dataverse connector returned an invalid continuation link for ${entity}.`);
  }
  return { success: true, data: rows, skipToken };
}

function createRow(entity: string, item: Row): Promise<IOperationResult<void>> {
  return MicrosoftDataverseService.CreateRecordWithOrganization(
    'return=minimal', 'application/json', 'current', entity, item,
  );
}

function updateRow(entity: string, id: string, item: Row): Promise<IOperationResult<Row>> {
  return MicrosoftDataverseService.UpdateRecordWithOrganization(
    'return=minimal', 'application/json', 'current', entity, id, item,
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export class ModelRetirementService {
  /** All catalog entries. */
  static async listCatalog(): Promise<RetirementCatalogEntry[]> {
    const rows = await loadTable('Model Retirement', () => paginatedFetchAll<Row>(
      (options) => listRows('cat_modelretirements', options),
      {},
    ));
    return rows.map(mapCatalog);
  }

  /**
   * Fallback inventory read, used only when the main Agent Inventory query fails (for example in
   * an environment with an older Kit whose Agent Details table lacks newer columns). Selects only
   * columns that exist in every Kit version (the generated schema is from the latest Kit, so an
   * empty $select would still ask for the newer columns), and maps only what the page needs.
   */
  static async listAgentsFallback(): Promise<RetirementAgentInfo[]> {
    const rows = await loadTable('Agent Details', () => paginatedFetchAll<Row>(
      (options) => listRows('cat_agentdetailses', options),
      { select: FALLBACK_AGENT_SELECT },
    ));
    const agents = rows
      .map((row): RetirementAgentInfo => ({
        id: String(row.cat_agentdetailsid ?? ''),
        agentId: text(row.cat_agentid),
        environmentId: text(row.cat_environmentid),
        location: text(row.cat_location),
        name: text(row.cat_name) ?? 'Unnamed agent',
        environmentName: text(row.cat_environmentname),
        // No owner here: older Kits only have the creator fields, which are not the current owner.
        // The owner the scan stored on the impact (cat_agentowner / cat_agentowneremail) is used instead.
        lastUsageDate: text(row.cat_lastusagedate),
      }))
      .filter((agent) => agent.id);
    console.info(`[ModelRetirements] Fallback inventory read: ${agents.length} agents`);
    return agents;
  }

  /** All impacts (active and resolved); the page filters them. */
  static async listImpacts(): Promise<RetirementImpact[]> {
    const rows = await loadTable('Model Retirement Impact', () => paginatedFetchAll<Row>(
      (options) => listRows('cat_modelretirementimpacts', options),
      {},
    ));
    return rows.map(mapImpact);
  }

  /** The most recent notifications, newest first. */
  static async listNotifications(top = 200): Promise<RetirementNotification[]> {
    const result = await listRows('cat_modelretirementnotifications', {
      orderBy: ['createdon desc'],
      top,
    });
    return (ensureSuccess(result, 'load notification history') ?? []).map(mapNotification);
  }

  /** The most recent scans, newest first. */
  static async listRecentScans(top = 10): Promise<RetirementScan[]> {
    const result = await listRows('cat_modelretirementscans', {
      orderBy: ['createdon desc'],
      top,
    });
    return (ensureSuccess(result, 'load scans') ?? []).map(mapScan);
  }

  /** Starts a scan: the "Model Retirement | Scan" flow runs when a scan row is added. */
  static async startScan(): Promise<void> {
    const payload: Row = {
      cat_name: `Manual ${new Date().toISOString()}`,
      cat_triggercode: choiceValue(Cat_modelretirementscanscat_triggercode, 'Manual'),
    };
    ensureSuccess(
      await createRow('cat_modelretirementscans', payload),
      'start a scan',
    );
  }

  /**
   * Confirms a Proposed or Review required entry. Pending values (from a changed
   * Message Center post) are applied, and the catalog version goes up when they are.
   */
  static async confirm(entry: RetirementCatalogEntry): Promise<void> {
    const hasPending = Boolean(entry.pendingReplacementModel || entry.pendingMigrationDate);
    const changes: Row = {
      cat_status: choiceValue(Cat_modelretirementscat_status, 'Confirmed'),
    };
    if (confirmedByChoices) changes.cat_confirmedby = choiceValue(confirmedByChoices, 'Person');
    if (hasPending) {
      if (entry.pendingReplacementModel) changes.cat_replacementmodel = entry.pendingReplacementModel;
      if (entry.pendingMigrationDate) changes.cat_migrationdate = entry.pendingMigrationDate;
      changes.cat_pendingreplacementmodel = null;
      changes.cat_pendingmigrationdate = null;
      changes.cat_catalogversion = entry.catalogVersion + 1;
    }
    ensureSuccess(
      await updateRow('cat_modelretirements', entry.id, changes),
      'confirm the retirement',
    );
  }

  /**
   * Records owner notifications: one row per email (owner digest) and marks each included
   * impact as Notified. Result is left empty ("Queued"): the "Model Retirement | Send
   * notification" flow sends the email (or marks it Simulated, per MR Notification Mode).
   */
  static async recordNotifications(groups: {
    recipient: string;
    subject: string;
    body: string;
    dedupeKey: string;
    templateVersion: string;
    impactIds: string[];
  }[]): Promise<number> {
    const ownerAudience = choiceValue(Cat_modelretirementnotificationscat_audience, 'Owner');
    // Queued, not Notified: Flow 4 sets Notified after a successful send (and New again if it fails).
    const queuedValue = choiceValue(Cat_modelretirementimpactscat_notificationstatuscode, 'Ready to notify', 'Readytonotify');
    let created = 0;
    for (const group of groups) {
      const payload: Row = {
        cat_name: group.subject.slice(0, 100),
        cat_recipient: group.recipient,
        cat_audience: ownerAudience,
        cat_subject: group.subject.slice(0, 500),
        cat_body: group.body,
        cat_templateversion: group.templateVersion,
        cat_senton: new Date().toISOString(),
        cat_impactcount: group.impactIds.length,
        cat_dedupekey: group.dedupeKey.slice(0, 300),
      };
      const create = (row: Row) => createRow('cat_modelretirementnotifications', row);
      // Link the first impact when the lookup exists; retry without it if the binding is rejected.
      let result = await create({
        ...payload,
        'cat_Impact@odata.bind': `/cat_modelretirementimpacts(${group.impactIds[0]})`,
      });
      if (!result.success) result = await create(payload);
      ensureSuccess(result, 'record the notification');
      created += 1;

      for (const impactId of group.impactIds) {
        ensureSuccess(
          await updateRow('cat_modelretirementimpacts', impactId, { cat_notificationstatuscode: queuedValue }),
          'mark the impact as queued for notification',
        );
      }
    }
    return created;
  }

  /** Dismisses an entry (it is no longer matched); the reason is kept for audit. */
  static async dismiss(entry: RetirementCatalogEntry, reason: string): Promise<void> {
    const changes: Row = {
      cat_status: choiceValue(Cat_modelretirementscat_status, 'Dismissed'),
      cat_dismissreason: reason.trim() || null,
      cat_pendingreplacementmodel: null,
      cat_pendingmigrationdate: null,
    };
    ensureSuccess(
      await updateRow('cat_modelretirements', entry.id, changes),
      'dismiss the retirement',
    );
  }
}
