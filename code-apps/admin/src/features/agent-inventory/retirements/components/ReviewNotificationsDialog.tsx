import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  MessageBar,
  MessageBarBody,
  Tab,
  TabList,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { Mail20Regular } from '@fluentui/react-icons';
import type { ImpactRow } from '../contracts/types';
import { useModelAssessmentBase, useSendRetirementNotifications } from '../hooks/useModelRetirements';
import { planNotifications } from '../services/retirementLogic';

const useStyles = makeStyles({
  surface: { maxWidth: 'min(1200px, 96vw)', width: '1200px' },
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  summary: { display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap', alignItems: 'center' },
  layout: {
    display: 'grid', gridTemplateColumns: '200px minmax(0, 1fr)', gap: tokens.spacingHorizontalL,
    minHeight: '320px',
    '@media (max-width: 600px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  preview: {
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalL,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    minWidth: 0,
  },
  body: {
    width: '100%',
    height: '420px',
    border: 'none',
  },
  muted: { color: tokens.colorNeutralForeground3 },
  excluded: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS },
});

interface ReviewNotificationsDialogProps {
  open: boolean;
  rows: ImpactRow[];
  onClose: () => void;
  onSent: () => void;
}

/** Preview formatted owner emails before sending them. */
export function ReviewNotificationsDialog({ open, rows, onClose, onSent }: ReviewNotificationsDialogProps) {
  const styles = useStyles();
  const assessmentBase = useModelAssessmentBase();
  const plan = useMemo(() => planNotifications(rows, assessmentBase.data ?? ''), [rows, assessmentBase.data]);
  const [selectedGroup, setSelectedGroup] = useState(0);
  const send = useSendRetirementNotifications();

  useEffect(() => { if (open) { setSelectedGroup(0); send.reset(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const group = plan.groups[Math.min(selectedGroup, plan.groups.length - 1)];

  return (
    <Dialog open={open} onOpenChange={(_e, data) => { if (!data.open) onClose(); }}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <DialogTitle>Review owner notifications</DialogTitle>
          <DialogContent className={styles.content}>
            <div className={styles.summary}>
              <Badge appearance="tint" color="brand">{plan.groups.length} {plan.groups.length === 1 ? 'email' : 'emails'}</Badge>
              <Badge appearance="tint" color="informative">
                {plan.groups.reduce((sum, g) => sum + g.rows.length, 0)} impacts
              </Badge>
              {plan.excluded.length > 0 && (
                <Badge appearance="tint" color="warning">{plan.excluded.length} excluded from sending</Badge>
              )}
              <Caption1 className={styles.muted}>One email per owner. The send flow delivers it, or records it as Simulated.</Caption1>
            </div>

            {send.isError && (
              <MessageBar intent="error">
                <MessageBarBody>{send.error instanceof Error ? send.error.message : 'The notifications could not be recorded.'}</MessageBarBody>
              </MessageBar>
            )}

            {plan.groups.length === 0 ? (
              <MessageBar intent="info">
                <MessageBarBody>
                  No new notices to send. Closed records, owner-unknown agents, exceptions and already notified impacts are excluded.
                </MessageBarBody>
              </MessageBar>
            ) : (
              <div className={styles.layout}>
                <TabList
                  vertical
                  size="small"
                  selectedValue={String(Math.min(selectedGroup, plan.groups.length - 1))}
                  onTabSelect={(_e, data) => setSelectedGroup(Number(data.value))}
                  aria-label="Emails"
                >
                  {plan.groups.map((g, index) => (
                    <Tab key={g.recipient} value={String(index)}>
                      {g.owner} ({g.rows.length})
                    </Tab>
                  ))}
                </TabList>
                {group && (
                  <div className={styles.preview}>
                    <Caption1 className={styles.muted}>To: {group.recipient}</Caption1>
                    <Body1Strong>{group.subject}</Body1Strong>
                    <iframe
                      className={styles.body}
                      title={`Email preview for ${group.owner}`}
                      sandbox="allow-popups allow-popups-to-escape-sandbox"
                      srcDoc={group.htmlBody}
                    />
                  </div>
                )}
              </div>
            )}

            {plan.excluded.length > 0 && (
              <div className={styles.excluded}>
                <Body1Strong>Excluded</Body1Strong>
                {plan.excluded.map(({ row, reason }) => (
                  <Body1 key={row.id}>{row.agentName} · {row.currentModel} — {reason}</Body1>
                ))}
              </div>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>Cancel</Button>
            <Button
              appearance="primary"
              icon={<Mail20Regular />}
              disabled={plan.groups.length === 0 || send.isPending}
              onClick={() => send.mutate(plan.groups, { onSuccess: () => { onSent(); onClose(); } })}
            >
              {send.isPending ? 'Sending…' : `Send ${plan.groups.length} ${plan.groups.length === 1 ? 'email' : 'emails'}`}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
