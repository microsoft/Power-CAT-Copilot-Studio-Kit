import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
  DrawerHeaderTitle,
  Link,
  OverlayDrawer,
  Subtitle2,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import {
  Beaker20Regular,
  Checkmark16Regular,
  Clock20Regular,
  Copy16Regular,
  Dismiss24Regular,
  Info20Regular,
  Mail20Regular,
  Open12Regular,
  People20Regular,
  Shield20Regular,
} from '@fluentui/react-icons';
import type { ImpactRow, RetirementNotification } from '../contracts/types';
import {
  MODEL_LIFECYCLE_GUIDANCE_URL,
  SELECT_AGENT_MODEL_URL,
} from '../retirementConfig';
import { useModelAssessmentBase } from '../hooks/useModelRetirements';
import { assessmentFields, assessmentLink, formatCredits, formatDateOnly, notificationsForImpact, notifyBlockReason } from '../services/retirementLogic';

const useStyles = makeStyles({
  drawer: { width: 'min(520px, 100vw)' },
  headerMeta: { color: tokens.colorNeutralForeground3 },
  body: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, paddingBottom: tokens.spacingVerticalXL },
  badges: { display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  card: {
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalL,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  eyebrow: {
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    fontWeight: tokens.fontWeightSemibold,
  },
  transition: { fontSize: tokens.fontSizeBase400, fontWeight: tokens.fontWeightSemibold },
  muted: { color: tokens.colorNeutralForeground3 },
  nextStep: {
    display: 'flex',
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalL,
    borderLeft: `3px solid ${tokens.colorBrandStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
  },
  notice: {
    display: 'flex',
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalM,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
  },
  noticeIcon: { flexShrink: 0, color: tokens.colorNeutralForeground3, display: 'flex' },
  grid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    rowGap: tokens.spacingVerticalM,
    columnGap: tokens.spacingHorizontalL,
    margin: 0,
  },
  dt: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  dd: { margin: 0 },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  fieldTable: {
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    overflow: 'hidden',
  },
  fieldRow: {
    display: 'grid',
    gridTemplateColumns: '150px 1fr auto',
    gap: tokens.spacingHorizontalS,
    alignItems: 'center',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    ':first-child': { borderTop: 'none' },
  },
  fieldValue: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, minWidth: 0 },
  check: { color: tokens.colorPaletteGreenForeground1, display: 'flex' },
  param: { fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase100, color: tokens.colorNeutralForeground3 },
  linkBox: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: tokens.spacingHorizontalS,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
  },
  linkText: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  steps: { display: 'flex', flexDirection: 'column', margin: 0, padding: 0, listStyle: 'none' },
  step: {
    display: 'grid',
    gridTemplateColumns: '24px 1fr auto',
    gap: tokens.spacingHorizontalS,
    alignItems: 'start',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderTop: 'none',
    ':first-child': { borderTop: `1px solid ${tokens.colorNeutralStroke2}` },
  },
  stepNumber: {
    width: '20px',
    height: '20px',
    borderRadius: '50%',
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: tokens.fontSizeBase100,
  },
  historyEntry: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS },
  footer: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, width: '100%' },
  footerSpacer: { flexGrow: 1 },
  footerButton: { whiteSpace: 'nowrap' },
  nextStepIcon: { flexShrink: 0, display: 'flex', color: tokens.colorBrandForeground1, paddingTop: '2px' },
});

function statusColor(row: ImpactRow) {
  if (row.displayStatus === 'Notified') return 'success' as const;
  if (row.displayStatus === 'Queued') return 'informative' as const;
  if (row.displayStatus === 'Closed' || row.displayStatus === 'Resolved') return 'subtle' as const;
  return 'brand' as const;
}

interface ImpactDetailsDrawerProps {
  row?: ImpactRow;
  notifications: RetirementNotification[];
  onClose: () => void;
  onReviewNotification: (row: ImpactRow) => void;
  /** Set while previewing another date: sending is turned off and this is shown as the reason. */
  notifyDisabledReason?: string;
}

type View = 'details' | 'assessment';

/** Side panel for one impacted agent, with the Model Assessment hand-off view. */
export function ImpactDetailsDrawer({ row, notifications, onClose, onReviewNotification, notifyDisabledReason }: ImpactDetailsDrawerProps) {
  const styles = useStyles();
  const assessmentBase = useModelAssessmentBase();
  const navigate = useNavigate();
  const [view, setView] = useState<View>('details');
  const [copied, setCopied] = useState(false);

  useEffect(() => { setView('details'); setCopied(false); }, [row?.id]);

  const history = useMemo(
    () => (row ? notificationsForImpact(row, notifications) : []),
    [notifications, row],
  );

  if (!row) {
    return <OverlayDrawer open={false} position="end" className={styles.drawer} />;
  }

  const link = assessmentLink(row, assessmentBase.data ?? '');
  const canOpenAssessment = Boolean(link);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch (error) {
      console.error('[ModelRetirements] Could not copy the assessment link', error);
    }
  };

  const header = view === 'details'
    ? { title: row.agentName, meta: row.environment }
    : { title: 'Test with Model Assessment', meta: 'Opens Model Assessment with this agent selected. The owner sets the baseline and candidate models and runs the test.' };

  return (
    <OverlayDrawer
      open
      position="end"
      className={styles.drawer}
      onOpenChange={(_e, data) => { if (!data.open) onClose(); }}
    >
      <DrawerHeader>
        <DrawerHeaderTitle
          action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} onClick={onClose} />}
        >
          {header.title}
        </DrawerHeaderTitle>
        <Caption1 className={styles.headerMeta}>{header.meta}</Caption1>
      </DrawerHeader>

      {view === 'details' ? (
        <DrawerBody className={styles.body}>
          <div className={styles.badges}>
            <Badge appearance="tint" color={statusColor(row)}>{row.displayStatus}</Badge>
            {row.gate && <Badge appearance="tint" color="informative">{row.gate}</Badge>}
            {!row.closed && row.timing === 'urgent' && <Badge appearance="tint" color="danger">Urgent</Badge>}
          </div>

          <div className={styles.card}>
            <span className={styles.eyebrow}>Planned model transition</span>
            <span className={styles.transition}>{row.currentModel} → {row.replacementModel}</span>
            <Caption1 className={styles.muted}>{row.harness} · {formatDateOnly(row.migrationDate)}</Caption1>
          </div>

          {!row.closed && (
            <div className={styles.nextStep}>
              <span className={styles.nextStepIcon}><Beaker20Regular aria-hidden="true" /></span>
              <div className={styles.section}>
                <Body1Strong>Owner next step: test in Model Assessment</Body1Strong>
                <Body1>
                  Before publishing, the owner tests <strong>{row.replacementModel}</strong> with representative
                  conversations. The link opens Model Assessment with this agent selected; the owner sets the
                  baseline and candidate models. It does not run the test.
                </Body1>
                <Link as="button" onClick={() => setView('assessment')}>Review assessment link</Link>
              </div>
            </div>
          )}

          <dl className={styles.grid}>
            <div><dt className={styles.dt}>Owner of record</dt><dd className={styles.dd}>{row.owner || 'Not in the inventory'}</dd></div>
            <div><dt className={styles.dt}>Environment</dt><dd className={styles.dd}>{row.environment}</dd></div>
            <div><dt className={styles.dt}>Owner email</dt><dd className={styles.dd}>{row.ownerEmail || 'Not available'}</dd></div>
            <div><dt className={styles.dt}>Agent status</dt><dd className={styles.dd}>{row.agentState ? `${row.agentState} · Published` : 'Published'}</dd></div>
            <div><dt className={styles.dt}>Usage</dt><dd className={styles.dd}>{formatCredits(row.usageCredits)}</dd></div>
            <div><dt className={styles.dt}>Last used</dt><dd className={styles.dd}>{row.lastUsedOn ? formatDateOnly(row.lastUsedOn) : 'Not used recently'}</dd></div>
            <div><dt className={styles.dt}>Notification count</dt><dd className={styles.dd}>{history.length}</dd></div>
          </dl>

          {row.closed && (
            <div className={styles.notice}>
              <span className={styles.noticeIcon}><Clock20Regular aria-hidden="true" /></span>
              <div className={styles.section}>
                <Body1Strong>Closed by schedule, not verified migration</Body1Strong>
                <Body1>
                  The announced migration date has passed. No owner notices are sent. The published configuration may
                  be stale; confirm the actual model in Copilot Studio.
                </Body1>
              </div>
            </div>
          )}
          {!row.closed && row.ownerUnknown && (
            <div className={styles.notice}>
              <span className={styles.noticeIcon}><People20Regular aria-hidden="true" /></span>
              <div className={styles.section}>
                <Body1Strong>Owner unknown: routed to the operator</Body1Strong>
                <Body1>The inventory has no owner email for this agent, so the owner cannot be notified. Assign an owner in the inventory, then scan again.</Body1>
              </div>
            </div>
          )}
          {row.exception && (
            <div className={styles.notice}>
              <span className={styles.noticeIcon}><Shield20Regular aria-hidden="true" /></span>
              <div className={styles.section}>
                <Body1Strong>Check exception before contacting the owner</Body1Strong>
                <Body1>Region, cloud and data-movement eligibility are not exposed by the inventory. Notifications are held rather than assuming this migration applies.</Body1>
              </div>
            </div>
          )}

          <div className={styles.section}>
            <Subtitle2>Exceptions and extensions</Subtitle2>
            <Body1>{row.exceptions || 'No exceptions recorded. Verify the announcement.'}</Body1>
            <Body1><strong>Extension:</strong> {row.extension || 'Not specified; verify the source announcement'}. The agent's extension setting is not available.</Body1>
            {row.sourceUrl && (
              <Link href={row.sourceUrl} target="_blank" rel="noopener noreferrer">
                {row.sourceId ?? 'Source'} · view announcement <Open12Regular aria-hidden="true" />
              </Link>
            )}
          </div>

          <div className={styles.section}>
            <Subtitle2>Notification history</Subtitle2>
            {history.length === 0 && <Caption1 className={styles.muted}>No owner notifications for this impact.</Caption1>}
            {history.map((n) => (
              <div key={n.id} className={styles.historyEntry}>
                <Body1>{n.subject}</Body1>
                <Caption1 className={styles.muted}>
                  {n.recipient} · {n.sentOn ? new Date(n.sentOn).toLocaleString() : ''} · {n.result}
                </Caption1>
              </div>
            ))}
          </div>

          <div className={styles.notice}>
            <span className={styles.noticeIcon}><Info20Regular aria-hidden="true" /></span>
            <Body1>Results reflect the published configuration only. Default-model agents and Microsoft 365 Copilot are not flagged as retiring.</Body1>
          </div>
        </DrawerBody>
      ) : (
        <DrawerBody className={styles.body}>
          <div className={styles.card}>
            <span className={styles.eyebrow}>{row.agentName} · {row.environment}</span>
            <span className={styles.transition}>{row.currentModel} → {row.replacementModel}</span>
            <Caption1 className={styles.muted}>
              Publish a tested change before {formatDateOnly(row.migrationDate)}
              {row.daysLeft !== null && row.daysLeft >= 0 ? ` · ${row.daysLeft} days remaining` : ''}
            </Caption1>
          </div>

          <div className={styles.section}>
            <Subtitle2>Filled in for the owner</Subtitle2>
            <div className={styles.fieldTable}>
              {assessmentFields(row).map((field) => (
                <div key={field.label} className={styles.fieldRow}>
                  <Caption1>{field.label}</Caption1>
                  <span className={styles.fieldValue}>
                    <span className={styles.check}><Checkmark16Regular aria-hidden="true" /></span>
                    <Body1>{field.value}</Body1>
                  </span>
                  <span className={styles.param}>{field.parameter || 'shown to owner'}</span>
                </div>
              ))}
            </div>
            <div className={styles.linkBox}>
              <span className={styles.linkText} title={link}>
                {link || (assessmentBase.isLoading ? 'Finding Model Assessment in this environment…' : 'No link: Model Assessment app not found')}
              </span>
              <Tooltip content={copied ? 'Copied' : 'Copy link'} relationship="label">
                <Button appearance="subtle" size="small" icon={<Copy16Regular />} disabled={!link} onClick={() => void copyLink()} />
              </Tooltip>
            </div>
          </div>

          <div className={styles.section}>
            <Subtitle2>Owner steps</Subtitle2>
            <ol className={styles.steps}>
              <li className={styles.step}>
                <span className={styles.stepNumber}>1</span>
                <Body1>Open the link. <strong>{row.agentName}</strong> is selected. Set <strong>{row.currentModel}</strong> as the baseline and <strong>{row.replacementModel}</strong> as the candidate.</Body1>
                <Badge appearance="tint" color="brand" size="small">Model Assessment</Badge>
              </li>
              <li className={styles.step}>
                <span className={styles.stepNumber}>2</span>
                <Body1>Run representative conversations, compare answers, tool use and tone, and adjust instructions if needed.</Body1>
                <Badge appearance="tint" color="brand" size="small">Model Assessment</Badge>
              </li>
              <li className={styles.step}>
                <span className={styles.stepNumber}>3</span>
                <Body1>Publish the intended model or configuration change before {formatDateOnly(row.migrationDate)}.</Body1>
                <Badge appearance="tint" color="informative" size="small">Copilot Studio</Badge>
              </li>
            </ol>
          </div>

          <div className={styles.notice}>
            <span className={styles.noticeIcon}><Info20Regular aria-hidden="true" /></span>
            <Body1>Model Retirements only fills in Model Assessment. It does not start the run, read results or change the agent's model.</Body1>
          </div>
          <div className={styles.notice}>
            <span className={styles.noticeIcon}><Info20Regular aria-hidden="true" /></span>
            <div className={styles.section}>
              <Body1Strong>Replacement not selectable?</Body1Strong>
              <Body1>Check rollout, region and admin settings, or test the closest available model. Model Assessment validates the values when it opens.</Body1>
            </div>
          </div>
          {!canOpenAssessment && (
            <Caption1 className={styles.muted}>The Copilot Studio Kit app with Model Assessment was not found in this environment, so it can't be opened from here. The values above can still be used in Model Assessment.</Caption1>
          )}
          <Caption1>
            No Kit access?{' '}
            <Link href={MODEL_LIFECYCLE_GUIDANCE_URL} target="_blank" rel="noopener noreferrer">Model lifecycle guidance <Open12Regular aria-hidden="true" /></Link>
            {' · '}
            <Link href={SELECT_AGENT_MODEL_URL} target="_blank" rel="noopener noreferrer">Select an agent model <Open12Regular aria-hidden="true" /></Link>
          </Caption1>
        </DrawerBody>
      )}

      <DrawerFooter>
        <div className={styles.footer}>
          {view === 'details' ? (
            <>
              {row.agentDetailsId && (
                <Button
                  className={styles.footerButton}
                  appearance="subtle"
                  onClick={() => navigate(`/agent-inventory/agents/${row.agentDetailsId}`)}
                >
                  Open agent
                </Button>
              )}
              <span className={styles.footerSpacer} />
              <Button
                className={styles.footerButton}
                icon={<Beaker20Regular />}
                disabled={row.closed}
                onClick={() => setView('assessment')}
              >
                Test in Model Assessment
              </Button>
              <Tooltip
                content={notifyDisabledReason ?? notifyBlockReason(row) ?? 'Review the owner notification'}
                relationship="description"
              >
                <Button
                  className={styles.footerButton}
                  appearance="primary"
                  icon={<Mail20Regular />}
                  disabledFocusable={!row.eligible || Boolean(notifyDisabledReason)}
                  onClick={() => onReviewNotification(row)}
                >
                  Notify owner
                </Button>
              </Tooltip>
            </>
          ) : (
            <>
              <Button onClick={() => setView('details')}>Back</Button>
              <Button icon={<Copy16Regular />} disabled={!link} onClick={() => void copyLink()}>{copied ? 'Copied' : 'Copy link'}</Button>
              <Button
                appearance="primary"
                icon={<Beaker20Regular />}
                disabled={!canOpenAssessment}
                onClick={() => window.open(link, '_blank', 'noopener,noreferrer')}
              >
                Open in Model Assessment
              </Button>
            </>
          )}
        </div>
      </DrawerFooter>
    </OverlayDrawer>
  );
}
