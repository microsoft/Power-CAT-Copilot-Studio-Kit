import { useId, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Link,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Spinner,
  Subtitle2,
  Title2,
  Toolbar,
  ToolbarButton,
  ToolbarDivider,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
  useRestoreFocusTarget,
} from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  ChevronDown20Regular,
  ChevronRight20Regular,
  Checkmark20Regular,
  Delete20Regular,
  Dismiss20Regular,
  DismissCircle20Regular,
  LockClosed20Regular,
  LockOpen20Regular,
  Mail20Regular,
} from '@fluentui/react-icons';
import { PageLoader } from '../../../shared/components/PageLoader';
import { useAgentQuarantineStatus } from '../../agent-inventory/hooks/useAgentQuarantineStatus';
import { useAgentInventorySurfaceStyles } from '../../agent-inventory/styles/surfaceStyles';
import { RiskBadge, StatusBadge } from '../components/CaseBadges';
import { ComplianceBreadcrumb } from '../components/ComplianceBreadcrumb';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DecisionDialog } from '../components/DecisionDialog';
import { useCompliancePageStyles } from '../components/pageStyles';
import type { CaseDecision, CaseNote, CaseViolation, ComplianceCase } from '../contracts/types';
import {
  useCaseAction,
  useCaseDecision,
  useCaseNotes,
  useComplianceCase,
  useRefreshCompliance,
  type CaseAction,
} from '../hooks/useCompliance';
import { CaseNotFoundError } from '../services/ComplianceService';
import {
  canDecide,
  canEnforce,
  canSendIntakeNotice,
  errorText,
  formatDate,
  formatDateTime,
  remainingDaysLabel,
  showUnquarantine,
} from '../services/complianceLogic';

const useStyles = makeStyles({
  badges: { display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap', alignItems: 'center' },
  layout: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)',
    gap: tokens.spacingHorizontalL,
    alignItems: 'start',
    '@media (max-width: 960px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  column: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, minWidth: 0 },
  facts: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    margin: 0,
  },
  fact: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0 },
  factLabel: { color: tokens.colorNeutralForeground3 },
  factValue: { margin: 0, overflowWrap: 'anywhere' },
  commandBar: { flexWrap: 'wrap', justifyContent: 'flex-end', gap: tokens.spacingHorizontalXS },
  justification: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  disclosure: { alignSelf: 'flex-start', paddingLeft: 0 },
  violations: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  violation: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalM,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    ':last-child': { borderBottom: 'none', paddingBottom: 0 },
  },
  violationHeader: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  notes: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  note: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    paddingInlineStart: tokens.spacingHorizontalM,
    borderLeft: `${tokens.strokeWidthThick} solid ${tokens.colorBrandStroke2}`,
  },
  noteText: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

type PendingAction = { kind: 'decision'; decision: CaseDecision } | { kind: 'action'; action: CaseAction } | null;

const ACTION_COPY: Record<CaseAction, { title: string; body: string; confirm: string }> = {
  'send-intake': {
    title: 'Send intake notice',
    body: 'Confirm to send the intake request to the maker and begin the SLA.',
    confirm: 'Send intake notice',
  },
  quarantine: {
    title: 'Quarantine agent',
    body: 'The agent is blocked from use until it is unquarantined.',
    confirm: 'Quarantine agent',
  },
  unquarantine: {
    title: 'Unquarantine agent',
    body: 'The agent can be used again.',
    confirm: 'Unquarantine agent',
  },
  delete: {
    title: 'Delete agent',
    body: 'The agent is permanently deleted from its environment. This can\'t be undone.',
    confirm: 'Delete agent',
  },
};

function successMessage(pending: NonNullable<PendingAction>, item: ComplianceCase): string {
  if (pending.kind === 'decision') return pending.decision === 'approve' ? 'Case approved successfully' : 'Case rejected successfully';
  switch (pending.action) {
    case 'send-intake': return 'Intake request sent successfully';
    case 'quarantine': return `Quarantined agent ${item.agentName}`;
    case 'unquarantine': return `Unquarantined agent ${item.agentName}`;
    case 'delete': return 'Agent deletion started successfully';
  }
}

export default function CaseDetailsScreen() {
  const page = useCompliancePageStyles();
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const navigate = useNavigate();
  const { caseId } = useParams<{ caseId: string }>();
  const details = useComplianceCase(caseId);
  const notes = useCaseNotes(caseId);
  const refresh = useRefreshCompliance();
  const decision = useCaseDecision();
  const caseAction = useCaseAction();
  const [pending, setPending] = useState<PendingAction>(null);
  const [message, setMessage] = useState<{ intent: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const restoreFocusTarget = useRestoreFocusTarget();

  const item = details.data?.complianceCase;
  const quarantine = useAgentQuarantineStatus(item?.agent?.agentId ?? item?.agentId, item?.agent?.environmentId);
  const agentQuarantined = quarantine.data?.state === 'quarantined';
  const today = useMemo(() => new Date(), []);

  if (details.isLoading) return <PageLoader ariaLabel="Loading the compliance case" />;

  const breadcrumb = (
    <ComplianceBreadcrumb
      items={[
        { label: 'Compliance Hub', onClick: () => navigate('/compliance-hub') },
        { label: 'Cases', onClick: () => navigate('/compliance-hub/cases') },
        { label: item?.caseNumber || 'Case' },
      ]}
    />
  );

  if (details.isError || !item) {
    const notFound = details.error instanceof CaseNotFoundError ? details.error : undefined;
    return (
      <div className={page.root}>
        {breadcrumb}
        <MessageBar intent="error">
          <MessageBarBody>
            {notFound
              ? notFound.message
              : `The compliance case couldn't be loaded. ${details.isError ? errorText(details.error) : ''}`}
          </MessageBarBody>
          <MessageBarActions>
            {notFound
              ? <Button onClick={() => navigate('/compliance-hub/cases')}>Back to cases</Button>
              : <Button onClick={() => void details.refetch()}>Retry</Button>}
          </MessageBarActions>
        </MessageBar>
      </div>
    );
  }

  const busy = decision.isPending || caseAction.isPending;
  const runPending = (comments?: string) => {
    if (!pending) return;
    const done = pending;
    const onError = (error: unknown) => {
      setPending(null);
      setMessage({ intent: 'error', text: errorText(error) });
    };
    if (done.kind === 'decision') {
      decision.mutate({ decision: done.decision, item, comments }, {
        onSuccess: (result) => {
          setPending(null);
          setMessage(result.approvalWarning
            ? { intent: 'warning', text: `${successMessage(done, item)}. ${result.approvalWarning}` }
            : { intent: 'success', text: successMessage(done, item) });
        },
        onError,
      });
    } else {
      caseAction.mutate({ action: done.action, caseId: item.id }, {
        onSuccess: ({ applied }) => {
          setPending(null);
          setMessage(applied
            ? { intent: 'success', text: successMessage(done, item) }
            : { intent: 'warning', text: `${successMessage(done, item)}. The case hasn't updated yet. Refresh the case in a few minutes to see the result.` });
        },
        onError,
      });
    }
  };

  const decide = canDecide(item);
  const enforce = canEnforce(item);
  const unquarantine = showUnquarantine(item, agentQuarantined);
  const actionCopy = pending?.kind === 'action' ? ACTION_COPY[pending.action] : undefined;

  return (
    <div className={page.root}>
      {breadcrumb}
      <header className={page.header}>
        <div className={page.headerCopy}>
          <h1 className={page.heading}><Title2 as="span">{item.agentName}</Title2></h1>
          <div className={styles.badges}>
            <Body1 className={page.secondary}>Case {item.caseNumber}</Body1>
            <RiskBadge level={item.riskLevel} />
            <StatusBadge status={item.status} />
          </div>
        </div>
        <Toolbar aria-label="Case actions" className={styles.commandBar}>
          {decide && (
            <>
              <ToolbarButton {...restoreFocusTarget} appearance="primary" icon={<Checkmark20Regular />} disabled={busy} onClick={() => setPending({ kind: 'decision', decision: 'approve' })}>
                Approve
              </ToolbarButton>
              <ToolbarButton {...restoreFocusTarget} icon={<DismissCircle20Regular />} disabled={busy} onClick={() => setPending({ kind: 'decision', decision: 'reject' })}>
                Reject
              </ToolbarButton>
            </>
          )}
          {canSendIntakeNotice(item) && (
            <ToolbarButton {...restoreFocusTarget} icon={<Mail20Regular />} disabled={busy} onClick={() => setPending({ kind: 'action', action: 'send-intake' })}>
              Send intake notice
            </ToolbarButton>
          )}
          {enforce && !unquarantine && (
            <ToolbarButton {...restoreFocusTarget} icon={<LockClosed20Regular />} disabled={busy} onClick={() => setPending({ kind: 'action', action: 'quarantine' })}>
              Quarantine
            </ToolbarButton>
          )}
          {unquarantine && (
            <ToolbarButton {...restoreFocusTarget} icon={<LockOpen20Regular />} disabled={busy} onClick={() => setPending({ kind: 'action', action: 'unquarantine' })}>
              Unquarantine
            </ToolbarButton>
          )}
          {enforce && (
            <>
              <ToolbarDivider />
              <ToolbarButton {...restoreFocusTarget} icon={<Delete20Regular />} disabled={busy} onClick={() => setPending({ kind: 'action', action: 'delete' })}>
                Delete agent
              </ToolbarButton>
            </>
          )}
          {(decide || canSendIntakeNotice(item) || enforce || unquarantine) && <ToolbarDivider />}
          <Tooltip content="Refresh the case" relationship="label">
            <ToolbarButton
              icon={details.isFetching ? <Spinner size="tiny" /> : <ArrowClockwise20Regular />}
              disabledFocusable={details.isFetching}
              onClick={() => void refresh()}
            />
          </Tooltip>
        </Toolbar>
      </header>

      {message && (
        <MessageBar intent={message.intent}>
          <MessageBarBody>{message.text}</MessageBarBody>
          <MessageBarActions
            containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => setMessage(null)} />}
          />
        </MessageBar>
      )}

      <div className={styles.layout}>
        <div className={styles.column}>
          <section className={mergeClasses(surface.section, page.section)} aria-labelledby="case-summary-heading">
            <h2 id="case-summary-heading" className={page.sectionTitle}><Subtitle2>Case summary</Subtitle2></h2>
            <dl className={styles.facts}>
              <Fact label="Agent">
                {item.agent?.detailsId
                  ? <Link onClick={() => navigate(`/agent-inventory/agents/${encodeURIComponent(item.agent!.detailsId!)}`)}>{item.agentName}</Link>
                  : item.agentName}
              </Fact>
              <Fact label="Environment">{item.agent?.environmentName ?? '—'}</Fact>
              <Fact label="Owner">{item.isOrphan ? 'Missing owner' : item.agent?.createdBy ?? item.ownerEmail ?? '—'}</Fact>
              <Fact label="Agent state">
                {quarantine.isLoading ? 'Checking…' : quarantineLabel(quarantine.data?.state)}
              </Fact>
              <Fact label="Days remaining">{remainingDaysLabel(item, today)}</Fact>
              <Fact label="Expiry date">{formatDate(item.expiryDate)}</Fact>
              <Fact label="Created">{formatDateTime(item.createdOn)}</Fact>
              <Fact label="Intake notice sent">{formatDateTime(item.intakeNoticeSent)}</Fact>
              <Fact label="Last submitted">{formatDateTime(item.lastSubmitDate)}</Fact>
              <Fact label="Outcome">{item.outcome ?? '—'}</Fact>
              <Fact label="Outcome date">{formatDateTime(item.outcomeDate)}</Fact>
              <Fact label="Decision by">{item.outcomeDecisionBy ?? '—'}</Fact>
            </dl>
          </section>

          <section className={mergeClasses(surface.section, page.section)} aria-labelledby="case-intake-heading">
            <h2 id="case-intake-heading" className={page.sectionTitle}><Subtitle2>Maker intake</Subtitle2></h2>
            <div className={styles.fact}>
              <Caption1 className={styles.factLabel}>Business justification</Caption1>
              <Body1 className={styles.justification}>
                {item.businessJustification || 'Business justification not yet provided by agent maker'}
              </Body1>
            </div>
            <dl className={styles.facts}>
              <Fact label="Data classification">{item.dataClassification ?? '—'}</Fact>
              <Fact label="Expected users">{item.expectedUsers == null ? '—' : item.expectedUsers.toLocaleString()}</Fact>
              <Fact label="Intake completed">{item.intakeCompleted ? 'Yes' : 'No'}</Fact>
            </dl>
          </section>

          <ViolationsSection violations={details.data?.violations ?? []} summary={item.violations} />
        </div>

        <NotesSection notes={notes.data ?? []} loading={notes.isLoading} error={notes.isError ? errorText(notes.error) : undefined} onRetry={() => void notes.refetch()} />
      </div>

      <DecisionDialog
        open={pending?.kind === 'decision'}
        decision={pending?.kind === 'decision' ? pending.decision : 'approve'}
        title={pending?.kind === 'decision' && pending.decision === 'reject' ? 'Reject case' : 'Approve case'}
        confirmLabel={pending?.kind === 'decision' && pending.decision === 'reject' ? 'Reject' : 'Approve'}
        summary={`Case ${item.caseNumber} for ${item.agentName}`}
        busy={decision.isPending}
        onConfirm={(comments) => runPending(comments)}
        onDismiss={() => setPending(null)}
      />
      <ConfirmDialog
        open={Boolean(actionCopy)}
        title={actionCopy?.title ?? ''}
        confirmLabel={actionCopy?.confirm ?? ''}
        destructive={pending?.kind === 'action' && pending.action === 'delete'}
        busy={caseAction.isPending}
        onConfirm={() => runPending()}
        onDismiss={() => setPending(null)}
      >
        {actionCopy?.body}
      </ConfirmDialog>
    </div>
  );
}

function quarantineLabel(state: string | undefined): string {
  switch (state) {
    case 'quarantined': return 'Quarantined';
    case 'active': return 'Active';
    default: return 'Unavailable';
  }
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <div className={styles.fact}>
      <dt><Caption1 className={styles.factLabel}>{label}</Caption1></dt>
      <dd className={styles.factValue}><Body1>{children}</Body1></dd>
    </div>
  );
}

function ViolationsSection({ violations, summary }: { violations: CaseViolation[]; summary?: string }) {
  const styles = useStyles();
  const page = useCompliancePageStyles();
  const surface = useAgentInventorySurfaceStyles();
  const [expanded, setExpanded] = useState(true);
  const regionId = useId();
  const count = violations.length;

  return (
    <section className={mergeClasses(surface.section, page.section)} aria-labelledby={`${regionId}-heading`}>
      <h2 id={`${regionId}-heading`} className={page.sectionTitle}><Subtitle2>Violations ({count})</Subtitle2></h2>
      {count === 0 ? (
        <Body1 className={page.secondary}>{summary || 'No threshold violations recorded for this case.'}</Body1>
      ) : (
        <>
          <Button
            className={styles.disclosure}
            appearance="subtle"
            icon={expanded ? <ChevronDown20Regular /> : <ChevronRight20Regular />}
            aria-expanded={expanded}
            aria-controls={regionId}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? 'Hide violations' : 'Show violations'}
          </Button>
          <ul id={regionId} className={styles.violations} hidden={!expanded}>
            {violations.map((violation) => (
              <li key={violation.id} className={styles.violation}>
                <div className={styles.violationHeader}>
                  <Body1Strong>{violation.ruleName}</Body1Strong>
                  <RiskBadge level={violation.riskLevel} />
                  {violation.category && <Caption1 className={page.secondary}>{violation.category}</Caption1>}
                </div>
                {violation.description && <Body1>{violation.description}</Body1>}
                {violation.mitigation && <Caption1>Mitigation: {violation.mitigation}</Caption1>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function NotesSection({ notes, loading, error, onRetry }: { notes: CaseNote[]; loading: boolean; error?: string; onRetry: () => void }) {
  const styles = useStyles();
  const page = useCompliancePageStyles();
  const surface = useAgentInventorySurfaceStyles();
  return (
    <section className={mergeClasses(surface.section, page.section)} aria-labelledby="case-notes-heading">
      <h2 id="case-notes-heading" className={page.sectionTitle}><Subtitle2>Notes</Subtitle2></h2>
      {loading && <Spinner size="small" label="Loading notes" />}
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>Notes couldn&apos;t be loaded. {error}</MessageBarBody>
          <MessageBarActions><Button onClick={onRetry}>Retry</Button></MessageBarActions>
        </MessageBar>
      )}
      {!loading && !error && notes.length === 0 && <Body1 className={page.secondary}>No notes for this case.</Body1>}
      {notes.length > 0 && (
        <ol className={styles.notes} aria-label="Case notes, newest first">
          {notes.map((note) => (
            <li key={note.id} className={styles.note}>
              <Caption1 className={page.secondary}>{formatDateTime(note.createdOn)}</Caption1>
              {note.subject && <Body1Strong>{note.subject}</Body1Strong>}
              {note.text && <Body1 className={styles.noteText}>{note.text}</Body1>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
