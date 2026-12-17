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
  ArrowRight20Regular,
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
import { assessmentFields, assessmentLink, environmentLabel, formatCredits, formatDateOnly, notificationsForImpact, notifyBlockReason } from '../services/retirementLogic';

const useStyles = makeStyles({
  drawer: { width: 'min(760px, 100vw)', maxWidth: '100vw' },
  header: {
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    gap: tokens.spacingVerticalXS,
    '@media (max-width: 600px)': { padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}` },
  },
  titleRow: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spacingHorizontalM, minWidth: 0 },
  titleText: { minWidth: 0, overflowWrap: 'anywhere' },
  headerMeta: { color: tokens.colorNeutralForeground3 },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXXL}`,
    '@media (max-width: 600px)': { padding: tokens.spacingHorizontalL },
  },
  badges: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  card: {
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalXL,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  eyebrow: {
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    fontWeight: tokens.fontWeightSemibold,
  },
  transition: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) 24px minmax(0, 1fr)',
    alignItems: 'center',
    gap: tokens.spacingHorizontalL,
    '@media (max-width: 480px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  model: {
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: 'anywhere',
  },
  transitionArrow: {
    color: tokens.colorBrandForeground1,
    '@media (max-width: 480px)': { transform: 'rotate(90deg)' },
  },
  transitionMeta: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, flexWrap: 'wrap' },
  muted: { color: tokens.colorNeutralForeground3 },
  nextStep: {
    display: 'flex',
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalL,
    borderLeft: `3px solid ${tokens.colorBrandStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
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
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
    rowGap: tokens.spacingVerticalM,
    columnGap: tokens.spacingHorizontalL,
    margin: 0,
    '& > div': { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, minWidth: 0 },
    '@media (max-width: 480px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  dt: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  dd: { margin: 0, overflowWrap: 'anywhere' },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  sectionCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingHorizontalL,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
  },
  fieldTable: {
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    overflow: 'hidden',
  },
  fieldRow: {
    display: 'grid',
    gridTemplateColumns: '150px minmax(0, 1fr) auto',
    gap: tokens.spacingHorizontalS,
    alignItems: 'center',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    ':first-child': { borderTop: 'none' },
    '@media (max-width: 600px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  fieldValue: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, minWidth: 0, overflowWrap: 'anywhere' },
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
    gridTemplateColumns: '24px minmax(0, 1fr) auto',
    gap: tokens.spacingHorizontalS,
    alignItems: 'start',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderTop: 'none',
    ':first-child': { borderTop: `1px solid ${tokens.colorNeutralStroke2}` },
    '@media (max-width: 600px)': {
      gridTemplateColumns: '24px minmax(0, 1fr)',
      '& > .fui-Badge': { gridColumn: '2', justifySelf: 'start' },
    },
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
  drawerFooter: {
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXXL}`,
    backgroundColor: tokens.colorNeutralBackground1,
    '@media (max-width: 600px)': { padding: tokens.spacingHorizontalL },
  },
  footer: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, width: '100%', flexWrap: 'wrap' },
  footerSpacer: { flexGrow: 1, '@media (max-width: 600px)': { display: 'none' } },
  footerButton: { whiteSpace: 'nowrap' },
  assessmentActions: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
    marginLeft: 'auto',
  },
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
    : { title: 'Test with Model Assessment', meta: 'Opens Model Assessment for the selected agent to compare baseline and replacement models.' };

  const transitionCard = (
    <div className={styles.card}>
      <span className={styles.eyebrow}>{view === 'details' ? 'Planned model transition' : `${row.agentName} · ${row.environment}`}</span>
      <div className={styles.transition}>
        <div className={styles.section}>
          <Caption1 className={styles.muted}>Current model</Caption1>
          <span className={styles.model}>{row.currentModel}</span>
        </div>
        <ArrowRight20Regular className={styles.transitionArrow} aria-hidden="true" />
        <div className={styles.section}>
          <Caption1 className={styles.muted}>Replacement model</Caption1>
          <span className={styles.model}>{row.replacementModel}</span>
        </div>
      </div>
      <div className={styles.transitionMeta}>
        <Badge appearance="tint" color="subtle" shape="rounded">{row.harness}</Badge>
        <Body1>Retirement date: <strong>{formatDateOnly(row.migrationDate)}</strong></Body1>
        {view === 'assessment' && row.daysLeft !== null && row.daysLeft >= 0 && (
          <Caption1 className={styles.muted}>{row.daysLeft} days remaining</Caption1>
        )}
      </div>
    </div>
  );

  return (
    <OverlayDrawer
      open
      position="end"
      className={styles.drawer}
      onOpenChange={(_e, data) => { if (!data.open) onClose(); }}
    >
      <DrawerHeader className={styles.header}>
        <DrawerHeaderTitle
          action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} onClick={onClose} />}
        >
          <span className={styles.titleRow}>
            <span className={styles.titleText}>{header.title}</span>
            {view === 'details' && (
              <span className={styles.badges}>
                <Badge appearance="tint" color={statusColor(row)}>{row.displayStatus}</Badge>
                {row.gate && <Badge appearance="tint" color="informative">{row.gate}</Badge>}
                {!row.closed && row.timing === 'urgent' && <Badge appearance="tint" color="danger">Urgent</Badge>}
              </span>
            )}
          </span>
        </DrawerHeaderTitle>
        <Body1 className={styles.headerMeta}>{header.meta}</Body1>
      </DrawerHeader>

      {view === 'details' ? (
        <DrawerBody className={styles.body}>
          {transitionCard}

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

          <section className={styles.sectionCard} aria-label="Agent details">
            <Subtitle2>Agent details</Subtitle2>
            <dl className={styles.grid}>
              <div><dt className={styles.dt}>Owner of record</dt><dd className={styles.dd}>{row.owner || 'Not in the inventory'}</dd></div>
              <div><dt className={styles.dt}>Environment</dt><dd className={styles.dd}>{environmentLabel(row)}</dd></div>
              <div><dt className={styles.dt}>Owner email</dt><dd className={styles.dd}>{row.ownerEmail || 'Not available'}</dd></div>
              <div><dt className={styles.dt}>Agent status</dt><dd className={styles.dd}>{row.agentState ? `${row.agentState} · Published` : 'Published'}</dd></div>
              <div><dt className={styles.dt}>Usage</dt><dd className={styles.dd}>{formatCredits(row.usageCredits)}</dd></div>
              <div><dt className={styles.dt}>Last used</dt><dd className={styles.dd}>{row.lastUsedOn ? formatDateOnly(row.lastUsedOn) : 'Last used unavailable'}</dd></div>
              <div><dt className={styles.dt}>Notification count</dt><dd className={styles.dd}>{history.length}</dd></div>
            </dl>
          </section>

          {row.closed && (
            <div className={styles.notice}>
              <span className={styles.noticeIcon}><Clock20Regular aria-hidden="true" /></span>
              <div className={styles.section}>
                <Body1Strong>Closed by schedule, not verified migration</Body1Strong>
                <Body1>
                  The announced retirement date has passed. No owner notices are sent. The published configuration may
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
                <Body1>Region, cloud and data-movement eligibility are not exposed by the inventory. Notifications are held rather than assuming this retirement applies.</Body1>
              </div>
            </div>
          )}

          <section className={styles.sectionCard} aria-label="Exceptions and extensions">
            <Subtitle2>Exceptions and extensions</Subtitle2>
            <Body1>{row.exceptions || 'No exceptions recorded. Verify the announcement.'}</Body1>
            <Body1><strong>Extension:</strong> {row.extension || 'Not specified; verify the source announcement'}. The agent's extension setting is not available.</Body1>
            {row.sourceUrl && (
              <Link href={row.sourceUrl} target="_blank" rel="noopener noreferrer">
                {row.sourceId ?? 'Source'} · view announcement <Open12Regular aria-hidden="true" />
              </Link>
            )}
          </section>

          <section className={styles.sectionCard} aria-label="Notification history">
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
          </section>

          <div className={styles.notice}>
            <span className={styles.noticeIcon}><Info20Regular aria-hidden="true" /></span>
            <Body1>Results reflect the published configuration only. Default-model agents and Microsoft 365 Copilot are not flagged as retiring.</Body1>
          </div>
        </DrawerBody>
      ) : (
        <DrawerBody className={styles.body}>
          {transitionCard}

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

      <DrawerFooter className={styles.drawerFooter}>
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
              <div className={styles.assessmentActions} role="group" aria-label="Model Assessment actions">
                <Button icon={<Copy16Regular />} disabled={!link} onClick={() => void copyLink()}>{copied ? 'Copied' : 'Copy link'}</Button>
                <Button
                  appearance="primary"
                  icon={<Beaker20Regular />}
                  disabled={!canOpenAssessment}
                  onClick={() => window.open(link, '_blank', 'noopener,noreferrer')}
                >
                  Open in Model Assessment
                </Button>
              </div>
            </>
          )}
        </div>
      </DrawerFooter>
    </OverlayDrawer>
  );
}
