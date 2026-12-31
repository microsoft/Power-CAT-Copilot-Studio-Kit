import type { EnvironmentVariableRecord, EnvironmentVariableSlot } from '../../../shared/types/featureSetup';
import { isTruthyEnvironmentValue } from '../../../shared/utils/featureSetupDependencies';
import { CASE_SETTING_VARIABLES, type CaseSettingKey } from '../contracts/setupConfig';

export type CaseSettingValue = string | boolean;
export type CaseSettings = Record<CaseSettingKey, CaseSettingValue>;

export const BOOLEAN_SETTINGS: readonly CaseSettingKey[] = [
  'createCaseForAllAgents',
  'adminApprovalBeforeNotice',
  'emailNotifications',
  'teamsNotifications',
];

export const NUMBER_SETTINGS: readonly CaseSettingKey[] = ['reviewSla'];

const GROUP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_GROUP_ID = '00000000-0000-0000-0000-000000000000';

function isGroupId(value: string): boolean {
  return GROUP_ID.test(value) && value !== EMPTY_GROUP_ID;
}

export interface CaseSettingsSnapshot {
  values: CaseSettings;
  records: Partial<Record<CaseSettingKey, EnvironmentVariableRecord>>;
}

/** Current case settings from the environment variable slots; the default value applies when no value is set. */
export function readCaseSettings(slots: readonly EnvironmentVariableSlot[]): CaseSettingsSnapshot {
  const values = {} as CaseSettings;
  const records: Partial<Record<CaseSettingKey, EnvironmentVariableRecord>> = {};
  for (const [key, variable] of Object.entries(CASE_SETTING_VARIABLES) as [CaseSettingKey, (typeof CASE_SETTING_VARIABLES)[CaseSettingKey]][]) {
    const record = slots.find((slot) => slot.schemaName?.toLowerCase() === variable.schemaName.toLowerCase())?.record ?? undefined;
    if (record) records[key] = record;
    const raw = record?.value ?? record?.defaultValue ?? '';
    values[key] = BOOLEAN_SETTINGS.includes(key) ? isTruthyEnvironmentValue(raw) : raw;
  }
  return { values, records };
}

/** Text saved for a setting: booleans use the yes/no values the compliance flows read. */
export function toEnvironmentValue(value: CaseSettingValue): string {
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return value.trim();
}

export function validateCaseSetting(key: CaseSettingKey, value: CaseSettingValue): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  // The compliance flows stop when the admin group isn't a group object ID.
  if (key === 'adminGroup') {
    return isGroupId(text) ? null : 'Enter the object ID of a Microsoft Entra group, for example 1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f.';
  }
  if (key === 'makersGroup') {
    return text === '' || isGroupId(text) ? null : 'Enter the object ID of a Microsoft Entra group, or leave it empty.';
  }
  if (!NUMBER_SETTINGS.includes(key)) return null;
  if (text === '') return 'Enter a number of business days.';
  const days = Number(text);
  if (!Number.isInteger(days) || days < 1) return 'Enter a whole number of 1 or more.';
  return null;
}

export const MAX_POLICY_SLA_DAYS = 365;

/**
 * Days typed in a policy SLA box, or null when the text isn't a whole number from 0 to 365.
 * An empty box is null rather than 0: 0 days makes the next scan enforce the policy at once.
 */
export function parsePolicySlaDays(value: number | null | undefined, displayValue: string | undefined): number | null {
  const days = typeof value === 'number' ? value : displayValue?.trim() ? Number(displayValue) : NaN;
  return Number.isInteger(days) && days >= 0 && days <= MAX_POLICY_SLA_DAYS ? days : null;
}

/** Settings in `keys` whose value differs from the saved value. */
export function changedSettings(
  saved: CaseSettings,
  current: CaseSettings,
  keys: readonly CaseSettingKey[],
): { key: CaseSettingKey; value: string }[] {
  return keys
    .filter((key) => toEnvironmentValue(saved[key]) !== toEnvironmentValue(current[key]))
    .map((key) => ({ key, value: toEnvironmentValue(current[key]) }));
}
