import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Body1,
  Button,
  Checkbox,
  Dropdown,
  Field,
  InfoLabel,
  Input,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Option,
  Spinner,
  SpinButton,
  Subtitle2,
  Switch,
  Tab,
  TabList,
  Title2,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
  useRestoreFocusTarget,
} from '@fluentui/react-components';
import { Add20Regular, Dismiss20Regular, Edit20Regular } from '@fluentui/react-icons';
import { PageLoader } from '../../../shared/components/PageLoader';
import { BasicDataGrid, type BasicDataGridColumn } from '../../agent-inventory/components/shared/BasicDataGrid';
import { useAgentInventorySurfaceStyles } from '../../agent-inventory/styles/surfaceStyles';
import { RiskBadge } from '../components/CaseBadges';
import { ComplianceBreadcrumb } from '../components/ComplianceBreadcrumb';
import { EmailTemplatesSection } from '../components/EmailTemplatesSection';
import { infoFieldLabel } from '../components/infoFieldLabel';
import { useCompliancePageStyles } from '../components/pageStyles';
import { ThresholdRuleDrawer } from '../components/ThresholdRuleDrawer';
import { CASE_SETTING_VARIABLES, COMPLIANCE_HUB_SETUP, type CaseSettingKey } from '../contracts/setupConfig';
import type { ActionPolicy, EnforcementAction, RiskLevel, ThresholdRule } from '../contracts/types';
import {
  useCaseSettings,
  useInitializeRules,
  usePolicies,
  useSaveCaseSettings,
  useThresholds,
  useUpdatePolicy,
  useUpdateThreshold,
} from '../hooks/useCompliance';
import { EDITABLE_RISK_LEVELS, ENFORCEMENT_VALUE, errorText } from '../services/complianceLogic';
import {
  changedSettings,
  MAX_POLICY_SLA_DAYS,
  parsePolicySlaDays,
  validateCaseSetting,
  type CaseSettings,
  type CaseSettingsSnapshot,
  type CaseSettingValue,
} from '../services/settingsLogic';

const FeatureSetupScreen = lazy(() => import('../../../shared/components/FeatureSetupScreen'));

type SettingsTab = 'thresholds' | 'policies' | 'case-settings' | 'setup';

const ENFORCEMENT_OPTIONS = Object.keys(ENFORCEMENT_VALUE) as Exclude<EnforcementAction, 'Unknown'>[];
const DIGEST_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'None', label: 'None' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
];

const useStyles = makeStyles({
  cellControl: { minWidth: 0, width: '100%' },
  settingsSections: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  fields: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
    gap: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalXL}`,
  },
  sectionActions: { display: 'flex', gap: tokens.spacingHorizontalM, flexWrap: 'wrap' },
});

export default function ComplianceSettingsScreen() {
  const page = useCompliancePageStyles();
  const navigate = useNavigate();
  const [tab, setTab] = useState<SettingsTab>('thresholds');

  return (
    <div className={page.root}>
      <ComplianceBreadcrumb items={[{ label: 'Compliance Hub', onClick: () => navigate('/compliance-hub') }, { label: 'Settings' }]} />
      <header className={page.header}>
        <div className={page.headerCopy}>
          <h1 className={page.heading}><Title2 as="span">Compliance Hub settings</Title2></h1>
          <Body1>Set the threshold rules, the actions for each risk level, how cases are created and sent to makers, and the flows and connections that Compliance Hub uses.</Body1>
        </div>
      </header>

      <TabList selectedValue={tab} onTabSelect={(_event, data) => setTab(data.value as SettingsTab)}>
        <Tab value="thresholds">Threshold rules</Tab>
        <Tab value="policies">Action policies</Tab>
        <Tab value="case-settings">Case settings</Tab>
        <Tab value="setup">Setup</Tab>
      </TabList>

      {tab === 'thresholds' && <ThresholdRulesTab />}
      {tab === 'policies' && <ActionPoliciesTab />}
      {tab === 'case-settings' && <CaseSettingsTab />}
      {tab === 'setup' && (
        <Suspense fallback={<PageLoader ariaLabel="Loading setup" />}>
          <FeatureSetupScreen config={COMPLIANCE_HUB_SETUP} embedded />
        </Suspense>
      )}
    </div>
  );
}

function ErrorBar({ text, onRetry, onDismiss }: { text: string; onRetry?: () => void; onDismiss?: () => void }) {
  return (
    <MessageBar intent="error">
      <MessageBarBody>{text}</MessageBarBody>
      <MessageBarActions
        containerAction={onDismiss
          ? <Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={onDismiss} />
          : undefined}
      >
        {onRetry && <Button onClick={onRetry}>Retry</Button>}
      </MessageBarActions>
    </MessageBar>
  );
}

function InitializeRulesState({ subject }: { subject: string }) {
  const page = useCompliancePageStyles();
  const surface = useAgentInventorySurfaceStyles();
  const initialize = useInitializeRules();
  return (
    <div className={mergeClasses(surface.section, page.emptyState)}>
      <Subtitle2>No {subject} yet</Subtitle2>
      <Body1 className={page.secondary}>Load the default threshold rules and action policies, then adjust them for your organization.</Body1>
      <Button
        appearance="primary"
        disabledFocusable={initialize.isPending}
        icon={initialize.isPending ? <Spinner size="tiny" /> : undefined}
        onClick={() => initialize.mutate()}
      >
        Load default rules
      </Button>
      {initialize.isError && <ErrorBar text={`The default rules couldn't be loaded. ${errorText(initialize.error)}`} />}
    </div>
  );
}

function ThresholdRulesTab() {
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const thresholds = useThresholds();
  const update = useUpdateThreshold();
  const [error, setError] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ rule?: ThresholdRule } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const restoreFocusTarget = useRestoreFocusTarget();
  const pendingId = update.isPending ? update.variables?.id : undefined;
  const knownColumns = useMemo(
    () => (thresholds.data ?? []).flatMap((rule) => (rule.filterColumn ? [rule.filterColumn] : [])),
    [thresholds.data],
  );

  const save = (id: string, changes: { riskLevel?: RiskLevel; enabled?: boolean }) => {
    setError(null);
    update.mutate({ id, ...changes }, { onError: (err) => setError(`The rule couldn't be updated. ${errorText(err)}`) });
  };

  const openDrawer = (rule?: ThresholdRule) => {
    setNotice(null);
    setDrawer({ rule });
  };

  const columns = useMemo<BasicDataGridColumn<ThresholdRule>[]>(() => [
    { key: 'name', label: 'Rule', width: '200px', sortable: true },
    { key: 'category', label: 'Category', width: '160px', sortable: true, render: (rule) => rule.category ?? '—' },
    { key: 'description', label: 'Description', width: '360px', render: (rule) => <span title={rule.description}>{rule.description ?? '—'}</span> },
    {
      key: 'riskLevel',
      label: 'Risk level',
      width: '160px',
      truncate: false,
      focusMode: 'none',
      render: (rule) => (
        <Dropdown
          className={styles.cellControl}
          aria-label={`Risk level for ${rule.name}`}
          value={rule.riskLevel}
          selectedOptions={[rule.riskLevel]}
          disabled={pendingId === rule.id}
          onOptionSelect={(_event, data) => {
            if (data.optionValue && data.optionValue !== rule.riskLevel) save(rule.id, { riskLevel: data.optionValue as RiskLevel });
          }}
        >
          {EDITABLE_RISK_LEVELS.map((level) => <Option key={level} value={level}>{level}</Option>)}
        </Dropdown>
      ),
    },
    {
      key: 'enabled',
      label: 'Enabled',
      width: '110px',
      truncate: false,
      focusMode: 'none',
      sortable: true,
      sortValue: (rule) => (rule.enabled ? 0 : 1),
      render: (rule) => (
        <Switch
          aria-label={`Enable ${rule.name}`}
          checked={rule.enabled}
          disabled={pendingId === rule.id}
          onChange={(_event, data) => save(rule.id, { enabled: data.checked })}
        />
      ),
    },
    {
      key: 'edit',
      label: 'Edit',
      width: '80px',
      truncate: false,
      focusMode: 'none',
      render: (rule) => (
        <Tooltip content="Edit rule" relationship="label">
          <Button {...restoreFocusTarget} appearance="subtle" icon={<Edit20Regular />} aria-label={`Edit ${rule.name}`} onClick={() => openDrawer(rule)} />
        </Tooltip>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [styles, pendingId, restoreFocusTarget]);

  if (thresholds.isLoading) return <PageLoader ariaLabel="Loading threshold rules" />;
  if (thresholds.isError) {
    return <ErrorBar text={`Threshold rules couldn't be loaded. ${errorText(thresholds.error)}`} onRetry={() => void thresholds.refetch()} />;
  }
  if ((thresholds.data ?? []).length === 0) return <InitializeRulesState subject="threshold rules" />;

  return (
    <>
      {error && <ErrorBar text={error} onDismiss={() => setError(null)} />}
      {notice && (
        <MessageBar intent="success">
          <MessageBarBody>{notice}</MessageBarBody>
          <MessageBarActions
            containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => setNotice(null)} />}
          />
        </MessageBar>
      )}
      <BasicDataGrid
        title="Threshold rules"
        titleInfo="A compliance scan opens a case when an agent breaks an enabled rule. The highest risk level of the broken rules sets the case risk."
        actions={<Button {...restoreFocusTarget} appearance="primary" icon={<Add20Regular />} onClick={() => openDrawer()}>Add threshold</Button>}
        columns={columns}
        records={thresholds.data ?? []}
        getRecordId={(rule) => rule.id}
        pageSize={25}
        searchPlaceholder="Search rules"
        searchEmptyMessage="No rules match your search."
        cardClassName={surface.card}
        minimumGridWidth="1070px"
      />
      {drawer && (
        <ThresholdRuleDrawer
          rule={drawer.rule}
          knownColumns={knownColumns}
          onClose={() => setDrawer(null)}
          onSaved={(added) => setNotice(added
            ? 'Rule added. Turn it on in the Enabled column to include it in compliance scans.'
            : 'Rule updated.')}
        />
      )}
    </>
  );
}

function ActionPoliciesTab() {
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const policies = usePolicies();
  const update = useUpdatePolicy();
  const [error, setError] = useState<string | null>(null);
  // Remounts the SLA boxes so an invalid entry is replaced by the saved value.
  const [slaResetCount, setSlaResetCount] = useState(0);
  const pendingId = update.isPending ? update.variables?.id : undefined;

  const save = (id: string, changes: { slaDays?: number; enforcementAction?: EnforcementAction }) => {
    setError(null);
    update.mutate({ id, ...changes }, { onError: (err) => setError(`The policy couldn't be updated. ${errorText(err)}`) });
  };

  const columns = useMemo<BasicDataGridColumn<ActionPolicy>[]>(() => [
    { key: 'riskLevel', label: 'Risk level', width: '130px', render: (policy) => <RiskBadge level={policy.riskLevel} /> },
    { key: 'description', label: 'Description', width: '360px', render: (policy) => <span title={policy.description}>{policy.description ?? '—'}</span> },
    {
      key: 'slaDays',
      label: 'SLA (days)',
      width: '140px',
      truncate: false,
      focusMode: 'group',
      render: (policy) => (
        <SpinButton
          key={`${policy.id}-${policy.slaDays ?? ''}-${slaResetCount}`}
          className={styles.cellControl}
          aria-label={`SLA in days for ${policy.riskLevel} risk`}
          min={0}
          max={MAX_POLICY_SLA_DAYS}
          defaultValue={policy.slaDays}
          disabled={pendingId === policy.id}
          onChange={(_event, data) => {
            const next = parsePolicySlaDays(data.value, data.displayValue);
            if (next === null) {
              setError(`Enter a whole number of days from 0 to ${MAX_POLICY_SLA_DAYS} for the ${policy.riskLevel} risk SLA.`);
              setSlaResetCount((count) => count + 1);
              return;
            }
            if (next !== policy.slaDays) save(policy.id, { slaDays: next });
          }}
        />
      ),
    },
    {
      key: 'enforcementAction',
      label: 'Enforcement action',
      width: '190px',
      truncate: false,
      focusMode: 'none',
      render: (policy) => (
        <Dropdown
          className={styles.cellControl}
          aria-label={`Enforcement action for ${policy.riskLevel} risk`}
          value={policy.enforcementAction === 'Unknown' ? '' : policy.enforcementAction}
          placeholder="Select an action"
          selectedOptions={[policy.enforcementAction]}
          disabled={pendingId === policy.id}
          onOptionSelect={(_event, data) => {
            if (data.optionValue && data.optionValue !== policy.enforcementAction) {
              save(policy.id, { enforcementAction: data.optionValue as EnforcementAction });
            }
          }}
        >
          {ENFORCEMENT_OPTIONS.map((action) => <Option key={action} value={action}>{action}</Option>)}
        </Dropdown>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [styles, pendingId, slaResetCount]);

  if (policies.isLoading) return <PageLoader ariaLabel="Loading action policies" />;
  if (policies.isError) {
    return <ErrorBar text={`Action policies couldn't be loaded. ${errorText(policies.error)}`} onRetry={() => void policies.refetch()} />;
  }
  if ((policies.data ?? []).length === 0) return <InitializeRulesState subject="action policies" />;

  return (
    <>
      {error && <ErrorBar text={error} onDismiss={() => setError(null)} />}
      <BasicDataGrid
        title="Action policies"
        titleInfo="The SLA and the enforcement action that apply when a case of each risk level isn't resolved in time."
        columns={columns}
        records={policies.data ?? []}
        getRecordId={(policy) => policy.id}
        showSearch={false}
        showPagination={false}
        cardClassName={surface.card}
        minimumGridWidth="820px"
      />
    </>
  );
}

const SECTIONS: readonly { id: string; title: string; description: string; keys: readonly CaseSettingKey[] }[] = [
  {
    id: 'service-levels',
    title: 'Service levels',
    description: 'Business days that admins have to review a case.',
    keys: ['reviewSla'],
  },
  {
    id: 'case-creation',
    title: 'Case creation and approval',
    description: 'Which agents get a case, and whether an admin approves the intake notice before it is sent.',
    keys: ['createCaseForAllAgents', 'adminApprovalBeforeNotice'],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    description: 'Who receives approvals and notifications, and how makers are notified.',
    keys: ['adminGroup', 'makersGroup', 'emailNotifications', 'teamsNotifications', 'digestFrequency'],
  },
];

const HINTS: Partial<Record<CaseSettingKey, string>> = {
  reviewSla: 'Business days that admins have to review a submitted case.',
  createCaseForAllAgents: 'Open a case for every agent, not only for agents that break a threshold rule.',
  adminApprovalBeforeNotice: 'An admin confirms each intake notice before it is sent to the maker.',
  adminGroup: 'Microsoft Entra object ID of the security group of compliance admins. The compliance scan doesn\'t run until this is set.',
  makersGroup: 'Optional. Microsoft Entra object ID of the group of agent makers.',
  emailNotifications: 'Send case alerts to makers by email.',
  teamsNotifications: 'Send case alerts to makers in Microsoft Teams.',
  digestFrequency: 'How often admins get a summary email of open cases.',
};

// The case settings save with Save changes, so on/off values use a checkbox instead of a switch.
const CHECKBOX_LABELS: Partial<Record<CaseSettingKey, string>> = {
  emailNotifications: 'Send case alerts by email',
  teamsNotifications: 'Send case alerts in Teams',
};

function CaseSettingsTab() {
  const settings = useCaseSettings();
  if (settings.isLoading) return <PageLoader ariaLabel="Loading case settings" />;
  if (settings.isError || !settings.data) {
    return <ErrorBar text={`Case settings couldn't be loaded. ${errorText(settings.error)}`} onRetry={() => void settings.refetch()} />;
  }
  return <CaseSettingsForm snapshot={settings.data} />;
}

function CaseSettingsForm({ snapshot }: { snapshot: CaseSettingsSnapshot }) {
  const styles = useStyles();
  // Keep only the admin's edits so values reloaded from Dataverse show through everywhere else.
  const [edits, setEdits] = useState<Partial<CaseSettings>>({});
  const values = useMemo<CaseSettings>(() => ({ ...snapshot.values, ...edits }), [snapshot.values, edits]);

  const setValue = (key: CaseSettingKey, value: CaseSettingValue) => setEdits((current) => ({ ...current, [key]: value }));

  return (
    <div className={styles.settingsSections}>
      {SECTIONS.map((section) => (
        <SettingsSection
          key={section.id}
          section={section}
          snapshot={snapshot}
          values={values}
          onReset={() => setEdits((current) => {
            const next = { ...current };
            for (const key of section.keys) delete next[key];
            return next;
          })}
        >
          {section.keys.map((key) => (
            <SettingField
              key={key}
              settingKey={key}
              value={values[key]}
              installed={Boolean(snapshot.records[key])}
              onChange={(value) => setValue(key, value)}
            />
          ))}
        </SettingsSection>
      ))}
      <EmailTemplatesSection />
    </div>
  );
}

function SettingsSection({ section, snapshot, values, onReset, children }: {
  section: (typeof SECTIONS)[number];
  snapshot: CaseSettingsSnapshot;
  values: CaseSettings;
  onReset: () => void;
  children: ReactNode;
}) {
  const page = useCompliancePageStyles();
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const save = useSaveCaseSettings();
  const [saved, setSaved] = useState(false);
  const changes = changedSettings(snapshot.values, values, section.keys);
  const invalid = section.keys.some((key) => snapshot.records[key] && validateCaseSetting(key, values[key]));
  const headingId = `${section.id}-heading`;

  return (
    <section className={mergeClasses(surface.section, page.section)} aria-labelledby={headingId}>
      <h2 className={page.sectionTitle}>
        <InfoLabel size="large" weight="semibold" label={{ id: headingId }} info={section.description}>{section.title}</InfoLabel>
      </h2>
      <div className={styles.fields}>{children}</div>
      {save.isError && <ErrorBar text={`The settings couldn't be saved. ${errorText(save.error)}`} onDismiss={() => save.reset()} />}
      {saved && changes.length === 0 && (
        <MessageBar intent="success">
          <MessageBarBody>Settings saved</MessageBarBody>
          <MessageBarActions
            containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => setSaved(false)} />}
          />
        </MessageBar>
      )}
      <div className={styles.sectionActions}>
        <Button
          appearance="primary"
          disabledFocusable={changes.length === 0 || invalid || save.isPending}
          icon={save.isPending ? <Spinner size="tiny" /> : undefined}
          onClick={() => {
            setSaved(false);
            save.mutate({ changes, records: snapshot.records }, { onSuccess: () => setSaved(true) });
          }}
        >
          Save changes
        </Button>
        <Button disabled={changes.length === 0 || save.isPending} onClick={onReset}>Discard changes</Button>
      </div>
    </section>
  );
}

function SettingField({ settingKey, value, installed, onChange }: {
  settingKey: CaseSettingKey;
  value: CaseSettingValue;
  installed: boolean;
  onChange: (value: CaseSettingValue) => void;
}) {
  const name = CASE_SETTING_VARIABLES[settingKey].displayName;
  const label = infoFieldLabel(name, HINTS[settingKey] ?? name);
  const validation = installed ? validateCaseSetting(settingKey, value) : null;
  const status = installed
    ? { validationState: validation ? 'error' as const : 'none' as const, validationMessage: validation ?? undefined }
    : { validationState: 'warning' as const, validationMessage: 'This environment variable isn\'t installed in this environment.' };

  if (typeof value === 'boolean') {
    return (
      <Field label={label} {...status}>
        <Checkbox checked={value} disabled={!installed} onChange={(_event, data) => onChange(data.checked === true)} label={CHECKBOX_LABELS[settingKey] ?? name} />
      </Field>
    );
  }

  if (settingKey === 'digestFrequency') {
    const selected = DIGEST_OPTIONS.find((option) => option.value.toLowerCase() === value.toLowerCase());
    return (
      <Field label={label} {...status}>
        <Dropdown
          value={selected?.label ?? value}
          selectedOptions={selected ? [selected.value] : []}
          disabled={!installed}
          onOptionSelect={(_event, data) => onChange(data.optionValue ?? value)}
        >
          {DIGEST_OPTIONS.map((option) => <Option key={option.value} value={option.value}>{option.label}</Option>)}
        </Dropdown>
      </Field>
    );
  }

  const numeric = settingKey === 'reviewSla';
  return (
    <Field label={label} {...status}>
      <Input
        type={numeric ? 'number' : 'text'}
        inputMode={numeric ? 'numeric' : undefined}
        min={numeric ? 1 : undefined}
        value={value}
        disabled={!installed}
        onChange={(_event, data) => onChange(data.value)}
      />
    </Field>
  );
}
