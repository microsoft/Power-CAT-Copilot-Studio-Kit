import { useState, type ReactNode } from 'react';
import {
  Body1,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Spinner,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import type { CaseDecision } from '../contracts/types';
import { infoFieldLabel } from './infoFieldLabel';

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
});

interface DecisionDialogProps {
  open: boolean;
  decision: CaseDecision;
  title: string;
  confirmLabel: string;
  summary?: ReactNode;
  busy?: boolean;
  onConfirm: (comments: string) => void;
  onDismiss: () => void;
}

/** Collects the admin's comments before a case is approved or rejected. */
export function DecisionDialog({ open, decision, title, confirmLabel, summary, busy, onConfirm, onDismiss }: DecisionDialogProps) {
  const styles = useStyles();
  const [comments, setComments] = useState('');
  const [wasOpen, setWasOpen] = useState(open);

  // Start each decision with empty comments.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setComments('');
  }

  return (
    <Dialog open={open} modalType="alert" onOpenChange={(_event, data) => { if (!data.open && !busy) onDismiss(); }}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent className={styles.content}>
            {summary && <Body1>{summary}</Body1>}
            <Field
              label={infoFieldLabel('Comments', decision === 'approve'
                ? 'Optional. Shared with the agent maker with the decision.'
                : 'Optional. Explain to the agent maker why the case is rejected.')}
            >
              <Textarea
                value={comments}
                resize="vertical"
                maxLength={2000}
                onChange={(_event, data) => setComments(data.value)}
              />
            </Field>
          </DialogContent>
          <DialogActions>
            <Button
              appearance="primary"
              disabledFocusable={busy}
              icon={busy ? <Spinner size="tiny" /> : undefined}
              onClick={() => onConfirm(comments.trim())}
            >
              {confirmLabel}
            </Button>
            <Button appearance="secondary" disabled={busy} onClick={onDismiss}>Cancel</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
