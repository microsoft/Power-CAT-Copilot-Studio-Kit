import { useState } from 'react';
import {
  Body1,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Subtitle2,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { Copy16Regular } from '@fluentui/react-icons';
import type { AnalysisRunErrorDetails } from '../../utils/analysisRunNotification';
import { CopyIdButton } from './CopyIdButton';

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, maxHeight: '60vh', overflowY: 'auto' },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, margin: 0, padding: 0, listStyleType: 'none' },
  item: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    padding: tokens.spacingVerticalS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  idRow: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, wordBreak: 'break-all' },
  message: { whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
});

interface AnalysisRunErrorsDialogProps {
  details?: AnalysisRunErrorDetails;
  onClose: () => void;
}

function toPlainText(details: AnalysisRunErrorDetails): string {
  const lines: string[] = [];
  if (details.runError) lines.push(`Run error: ${details.runError}`);
  for (const f of details.failures) lines.push(`${f.conversationId}: ${f.message}`);
  return lines.join('\n');
}

/** Full error text for a finished analysis run, for hosts that don't write to the logs table. */
export function AnalysisRunErrorsDialog({ details, onClose }: AnalysisRunErrorsDialogProps) {
  const styles = useStyles();
  const [copied, setCopied] = useState(false);

  const copyAll = () => {
    if (!details) return;
    void navigator.clipboard?.writeText(toPlainText(details)).then(() => setCopied(true)).catch(() => setCopied(false));
  };

  return (
    <Dialog open={Boolean(details)} onOpenChange={(_, data) => { if (!data.open) { setCopied(false); onClose(); } }}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Analysis errors</DialogTitle>
          <DialogContent className={styles.content}>
            {details?.runError && (
              <div>
                <Subtitle2 as="h3">Run error</Subtitle2>
                <Body1 as="p" className={styles.message}>{details.runError}</Body1>
              </div>
            )}
            {details && details.failures.length > 0 && (
              <div>
                <Subtitle2 as="h3">
                  {details.failures.length.toLocaleString()} {details.failures.length === 1 ? 'conversation' : 'conversations'} failed
                </Subtitle2>
                <ul className={styles.list}>
                  {details.failures.map((f, i) => (
                    <li key={`${f.conversationId}-${i}`} className={styles.item}>
                      <span className={styles.idRow}>
                        <Caption1>{f.conversationId}</Caption1>
                        <CopyIdButton value={f.conversationId} label="Copy conversation ID" />
                      </span>
                      <Body1 className={styles.message}>{f.message}</Body1>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </DialogContent>
          <DialogActions>
            <Button icon={<Copy16Regular />} onClick={copyAll}>{copied ? 'Copied' : 'Copy all'}</Button>
            <Button appearance="primary" onClick={() => { setCopied(false); onClose(); }}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
