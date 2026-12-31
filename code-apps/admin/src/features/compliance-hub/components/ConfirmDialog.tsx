import { useEffect, useRef, type ReactNode } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { Dismiss24Regular } from '@fluentui/react-icons';

const useStyles = makeStyles({
  destructive: {
    backgroundColor: tokens.colorStatusDangerBackground3,
    color: tokens.colorNeutralForegroundOnBrand,
    ':hover': {
      backgroundColor: tokens.colorStatusDangerBackground3Hover,
      color: tokens.colorNeutralForegroundOnBrand,
    },
    ':hover:active': {
      backgroundColor: tokens.colorStatusDangerBackground3Pressed,
      color: tokens.colorNeutralForegroundOnBrand,
    },
  },
});

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** For actions that can't be undone: Cancel is the primary action and gets the focus, and the confirm button is red. */
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}

/** Confirmation for an action that changes the agent or notifies its maker. */
export function ConfirmDialog({ open, title, children, confirmLabel, destructive, busy, onConfirm, onDismiss }: ConfirmDialogProps) {
  const styles = useStyles();
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Fluent focuses the first focusable element (the Close button) when the dialog opens,
  // so move the focus to the safe option after that.
  useEffect(() => {
    if (!open || !destructive) return undefined;
    const frame = requestAnimationFrame(() => cancelRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, destructive]);

  const confirm = (
    <Button
      appearance={destructive ? 'secondary' : 'primary'}
      className={destructive ? styles.destructive : undefined}
      disabledFocusable={busy}
      icon={busy ? <Spinner size="tiny" /> : undefined}
      onClick={onConfirm}
    >
      {confirmLabel}
    </Button>
  );
  const cancel = (
    <Button ref={cancelRef} appearance={destructive ? 'primary' : 'secondary'} disabled={busy} onClick={onDismiss}>Cancel</Button>
  );

  return (
    <Dialog open={open} modalType="alert" onOpenChange={(_event, data) => { if (!data.open && !busy) onDismiss(); }}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle
            action={destructive
              ? <Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} disabled={busy} onClick={onDismiss} />
              : undefined}
          >
            {title}
          </DialogTitle>
          <DialogContent>{children}</DialogContent>
          <DialogActions>
            {destructive ? <>{cancel}{confirm}</> : <>{confirm}{cancel}</>}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}