import { describe, expect, it } from 'vitest';
import type { EnvironmentVariableSlot } from '../../../shared/types/featureSetup';
import { changedSettings, parsePolicySlaDays, readCaseSettings, validateCaseSetting } from '../services/settingsLogic';

function slot(schemaName: string, defaultValue: string | null, value: string | null = null): EnvironmentVariableSlot {
  return {
    key: schemaName,
    schemaName,
    displayName: schemaName,
    usedBy: [],
    record: {
      definitionId: `${schemaName}-definition`,
      schemaName,
      displayName: schemaName,
      description: '',
      type: 'text',
      defaultValue,
      valueId: value === null ? null : `${schemaName}-value`,
      value,
    },
  };
}

describe('readCaseSettings', () => {
  it('prefers the current value, falls back to the default and reads yes/no as booleans', () => {
    const { values, records } = readCaseSettings([
      slot('cat_CaseReviewSLA', '10', '5'),
      slot('cat_casesummaryemailfrequency', 'WEEKLY'),
      slot('cat_SendCaseAlertsToMakerViaEmail', 'no', 'Yes'),
      slot('cat_SendCaseAlertsToMakerViaTeams', 'no'),
    ]);

    expect(values.reviewSla).toBe('5');
    expect(values.digestFrequency).toBe('WEEKLY');
    expect(values.emailNotifications).toBe(true);
    expect(values.teamsNotifications).toBe(false);
    expect(values.adminGroup).toBe('');
    expect(records.reviewSla?.valueId).toBe('cat_CaseReviewSLA-value');
    expect(records.adminGroup).toBeUndefined();
  });
});

describe('changedSettings', () => {
  it('returns only changed settings in the section, as the text the flows read', () => {
    const { values: saved } = readCaseSettings([
      slot('cat_CaseReviewSLA', '10'),
      slot('cat_SendCaseAlertsToMakerViaEmail', 'yes'),
      slot('cat_GovernanceAdminAlias', '1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f'),
    ]);
    const current = { ...saved, reviewSla: ' 12 ', emailNotifications: false, adminGroup: '1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f ' };

    expect(changedSettings(saved, current, ['reviewSla', 'emailNotifications', 'adminGroup'])).toEqual([
      { key: 'reviewSla', value: '12' },
      { key: 'emailNotifications', value: 'no' },
    ]);
    expect(changedSettings(saved, current, ['digestFrequency'])).toEqual([]);
  });
});

describe('validateCaseSetting', () => {
  it('requires a whole number of business days of 1 or more for SLAs', () => {
    expect(validateCaseSetting('reviewSla', '')).toBe('Enter a number of business days.');
    expect(validateCaseSetting('reviewSla', '0')).toBe('Enter a whole number of 1 or more.');
    expect(validateCaseSetting('reviewSla', '2.5')).toBe('Enter a whole number of 1 or more.');
    expect(validateCaseSetting('reviewSla', '14')).toBeNull();
    expect(validateCaseSetting('digestFrequency', '')).toBeNull();
  });

  it('requires a group object ID for the admin group, which the compliance scan checks', () => {
    for (const value of ['', 'admin@contoso.com', '00000000-0000-0000-0000-000000000000', '1a2b3c4d-1a2b-1a2b-1a2b']) {
      expect(validateCaseSetting('adminGroup', value)).toMatch(/object ID of a Microsoft Entra group/);
    }
    expect(validateCaseSetting('adminGroup', ' 1A2B3C4D-1a2b-1a2b-1a2b-1a2b3c4d5e6f ')).toBeNull();
    expect(validateCaseSetting('makersGroup', '')).toBeNull();
    expect(validateCaseSetting('makersGroup', 'makers@contoso.com')).toMatch(/or leave it empty/);
  });
});

describe('parsePolicySlaDays', () => {
  it('accepts whole numbers of days from 0 to 365', () => {
    expect(parsePolicySlaDays(11, undefined)).toBe(11);
    expect(parsePolicySlaDays(undefined, ' 0 ')).toBe(0);
    expect(parsePolicySlaDays(null, '365')).toBe(365);
  });

  it('rejects an empty box instead of saving 0 days, and values out of range or not whole', () => {
    for (const text of ['', '  ', '-1', '1.5', 'abc', '366']) {
      expect(parsePolicySlaDays(undefined, text)).toBeNull();
    }
    expect(parsePolicySlaDays(undefined, undefined)).toBeNull();
  });
});
