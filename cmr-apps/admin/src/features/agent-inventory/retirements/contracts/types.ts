/**
 * Model Retirements — view contracts.
 *
 * These types are what the UI works with. The Dataverse rows are mapped into them in
 * services/ModelRetirementService.ts, so UI code never touches src/generated directly.
 */

export type RetirementStatus = 'Proposed' | 'Confirmed' | 'Review required' | 'Dismissed' | 'Unknown';

export type RetirementHarness = 'Standard' | 'Microsoft Copilot' | 'Copilot Chat' | 'Not stated';

export type RetirementModelType = 'Agent model' | 'Tool model' | 'Prompt model' | 'Unknown';

/** How close a migration date is, relative to the "as of" date. */
export type RetirementTiming = 'past' | 'urgent' | 'upcoming' | 'noDate';

export type ImpactNotificationStatus =
  | 'New'
  | 'Ready to notify'
  | 'Notified'
  | 'Owner unknown'
  | 'Check exception'
  | 'Unknown';

export type ImpactStatus = 'Active' | 'Resolved' | 'Unknown';

export type ScanStatus = 'Running' | 'Succeeded' | 'Failed' | 'Unknown';

export type ScanTrigger = 'Scheduled' | 'Manual' | 'Unknown';

export type NotificationAudience = 'Operator' | 'Owner' | 'Unknown';

export type NotificationResult = 'Simulated' | 'Sent' | 'Failed' | 'Queued';

/** One row of the Retirement catalog (table cat_modelretirement). */
export interface RetirementCatalogEntry {
  id: string;
  name: string;
  retiringModel: string;
  modelType: RetirementModelType;
  harness: RetirementHarness;
  replacementModel?: string;
  /** yyyy-mm-dd */
  migrationDate?: string;
  status: RetirementStatus;
  confirmedByAi: boolean;
  manualCheckRequired: boolean;
  catalogVersion: number;
  changeCount: number;
  sourceId?: string;
  sourceTitle?: string;
  sourceUrl?: string;
  pendingReplacementModel?: string;
  /** yyyy-mm-dd */
  pendingMigrationDate?: string;
  dismissReason?: string;
  /** Optional columns (read when the table has them). */
  exceptions?: string;
  extension?: string;
  modifiedOn?: string;
}

/** One impacted agent for one retirement (table cat_modelretirementimpact). */
export interface RetirementImpact {
  id: string;
  name: string;
  retirementId?: string;
  /** Copilot Studio agent (bot) id: cat_agentid. With environmentId it identifies the agent. */
  agentId?: string;
  /** Power Platform environment id: cat_environmentid. */
  environmentId?: string;
  environment?: string;
  agentState?: string;
  owner?: string;
  ownerEmail?: string;
  ownerUnknown: boolean;
  currentModel?: string;
  replacementModel?: string;
  /** yyyy-mm-dd */
  migrationDate?: string;
  usageCredits180d?: number;
  /** yyyy-mm-dd */
  lastUsedOn?: string;
  notificationStatus: ImpactNotificationStatus;
  exceptionRequired: boolean;
  impactStatus: ImpactStatus;
  lastMatchedOn?: string;
}

/** One row of the Notification history (table cat_modelretirementnotification). */
export interface RetirementNotification {
  id: string;
  name: string;
  impactId?: string;
  recipient?: string;
  audience: NotificationAudience;
  subject?: string;
  templateVersion?: string;
  sentOn?: string;
  result: NotificationResult;
  impactCount: number;
  body?: string;
}

/** One scan run (table cat_modelretirementscan). */
export interface RetirementScan {
  id: string;
  name: string;
  trigger: ScanTrigger;
  status: ScanStatus;
  startedOn?: string;
  completedOn?: string;
  createdOn?: string;
  agentsScanned?: number;
  impactsFound?: number;
  error?: string;
}

/** The inventory fields the page needs about an agent (joined live from Agent Details). */
export interface RetirementAgentInfo {
  id: string;
  /** Copilot Studio agent (bot) id. */
  agentId?: string;
  environmentId?: string;
  location?: string;
  published?: boolean;
  name: string;
  environmentName?: string;
  environmentType?: string;
  status?: string;
  owner?: string;
  ownerEmail?: string;
  credits?: number;
  lastUsageDate?: string;
  poweredBy?: string;
}

/** An impact joined with its catalog entry and live agent data, ready for display. */
/** Why an impact is not sent to its owner. */
export type ImpactGate = 'Past retirement date' | 'Owner unknown' | 'Check exception' | '';

/** Status shown for an impact. Past impacts are closed by schedule (not verified migration). */
/** Queued: an owner email was recorded and Flow 4 has not confirmed delivery yet. */
export type ImpactDisplayStatus = 'New' | 'Queued' | 'Notified' | 'Closed' | 'Resolved';

export interface ImpactRow {
  id: string;
  retirementId?: string;
  /** Current Agent Details row id, found live by agent id + environment id (only used to open the agent). */
  agentDetailsId?: string;
  copilotAgentId?: string;
  environmentId?: string;
  location?: string;
  agentName: string;
  environment: string;
  /** Environment type from Agent Details (for example Production); unavailable on older inventories. */
  environmentType?: string;
  agentState?: string;
  owner?: string;
  ownerEmail?: string;
  ownerUnknown: boolean;
  currentModel: string;
  replacementModel: string;
  harness: RetirementHarness;
  sourceId?: string;
  sourceUrl?: string;
  migrationDate?: string;
  daysLeft: number | null;
  timing: RetirementTiming;
  usageCredits?: number;
  lastUsedOn?: string;
  notificationStatus: ImpactNotificationStatus;
  exceptionRequired: boolean;
  impactStatus: ImpactStatus;
  /** Past the migration date: closed by schedule. */
  closed: boolean;
  /** Has an exceptions note that may not apply to this agent (region, cloud, Microsoft Copilot). */
  exception: boolean;
  gate: ImpactGate;
  displayStatus: ImpactDisplayStatus;
  /** Can be included in an owner notification now. */
  eligible: boolean;
  exceptions?: string;
  extension?: string;
  sourceTitle?: string;
}

/** Catalog entry plus the computed timing and impact count. */
export interface CatalogRow extends RetirementCatalogEntry {
  daysLeft: number | null;
  timing: RetirementTiming;
  activeImpactCount: number;
}

export interface RetirementSummary {
  /** Active (not closed, not resolved) impacts. */
  activeImpacts: number;
  impactedAgents: number;
  impactedModels: number;
  impactedEnvironments: number;
  urgentImpacts: number;
  pastImpacts: number;
  ownerUnknown: number;
  manualChecks: number;
  needsReview: number;
  exceptionChecks: number;
  readyToNotify: number;
  closedImpacts: number;
  /** The nearest migration date among active impacts, yyyy-mm-dd. */
  nextMigrationDate?: string;
  nextMigrationDaysLeft: number | null;
}
