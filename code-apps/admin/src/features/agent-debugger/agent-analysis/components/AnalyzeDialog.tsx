import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, MessageBar, MessageBarActions, MessageBarBody, MessageBarTitle,
  Spinner, Text, makeStyles, tokens,
} from "@fluentui/react-components";
import { DatePicker } from "@fluentui/react-datepicker-compat";
import { useState } from "react";
import { busyText, useFlowOff, useOthersRunning, useScanPreview } from "../hooks/useAgentAnalysis";
import { ANALYSIS } from "../models/AgentAnalysis";
import { n0, plural } from "../lib/format";
import { periodOf, type DateRange } from "../lib/navigation";
import { useAnalysis } from "./useAnalysis";

const useStyles = makeStyles({
  surface: { maxWidth: "560px", "@media (pointer: coarse)": { "& button, & input": { minHeight: "44px" }, "& button": { minWidth: "44px" } } },
  content: { display: "flex", flexDirection: "column", rowGap: tokens.spacingVerticalL, paddingTop: tokens.spacingVerticalXL },
  fields: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: tokens.spacingHorizontalL, "@media (max-width: 479px)": { gridTemplateColumns: "1fr" } },
  count: { display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: tokens.spacingHorizontalS, rowGap: tokens.spacingVerticalXS,
    minHeight: "20px", marginTop: `calc(-1 * ${tokens.spacingVerticalS})`, color: tokens.colorNeutralForeground2 },
});

const DATE = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
/** The DatePicker's text-input result as a field message. An unreadable date is reset to the previous one, so it doesn't block. */
const rejection = (error?: string) =>
  error === "out-of-bounds" ? "Pick a date no later than today." : error === "required-input" ? "Enter a date." : undefined;

interface AnalyzeDialogProps {
  open: boolean;
  environment: string;
  agent: string | null;
  again?: boolean;
  defaultRange: DateRange;
  onClose: () => void;
  onAnalyze: (range: DateRange) => void;
  restoreFocusTo?: HTMLElement | null;
}

/** Centered modal (as in the mockup): pick the period, see how many conversations it covers, then analyze. */
export function AnalyzeDialog({ open, environment, agent, again, defaultRange, onClose, onAnalyze, restoreFocusTo }: AnalyzeDialogProps) {
  const s = useStyles();
  const [start, setStart] = useState<Date | null>(defaultRange.start);
  const [end, setEnd] = useState<Date | null>(defaultRange.end);

  // A typed date the picker rejects never reaches onSelectDate, so the field would show it while the old date is kept.
  const [startRejected, setStartRejected] = useState<string>();
  const [endRejected, setEndRejected] = useState<string>();

  // Reset the dates whenever the dialog opens, or its default dates change while it's open.
  const resetKey = open ? `${defaultRange.start.getTime()}|${defaultRange.end.getTime()}` : null;
  const [resetFor, setResetFor] = useState(resetKey);
  if (resetFor !== resetKey) {
    setResetFor(resetKey);
    if (open) { setStart(new Date(defaultRange.start.getTime())); setEnd(new Date(defaultRange.end.getTime())); setStartRejected(undefined); setEndRejected(undefined); }
  }

  const max = today();
  const startError = startRejected;
  const endError = endRejected ?? (start && end && end < start ? "The end date can't be before the start date." : undefined);
  const valid = !!start && !!end && !startError && !endError && start <= max && end <= max;
  const count = useScanPreview(environment, open && valid ? agent : null, valid ? periodOf({ start: start!, end: end! }) : null);
  const total = count.isSuccess && !count.isFetching ? count.data.recordsInRange : undefined;
  // Only one analysis of an agent runs at a time; someone else's holds it until it finishes.
  const busy = useOthersRunning(open ? environment : "").data?.get(agent ?? "");
  const v = useAnalysis();
  const flowOff = useFlowOff();
  const canAnalyze = valid && !count.isError && !count.isFetching && !!total && total.total > 0 && !busy && !flowOff;
  const fmt = (d?: Date | null) => (d ? DATE.format(d) : "");

  return (
    <Dialog open={open} modalType="modal" onOpenChange={(_, d) => { if (!d.open) onClose(); }}
      surfaceMotion={{ onMotionFinish: (_, { direction }) => {
        if (direction === "exit" && restoreFocusTo?.isConnected) restoreFocusTo.focus();
      } }}>
      <DialogSurface className={s.surface}>
        <DialogBody>
          <DialogTitle>{again ? `Analyze ${agent ?? "agent"} again?` : `Analyze ${agent ?? "agent"}?`}</DialogTitle>
          <DialogContent className={s.content}>
            <div className={s.fields}>
              <Field label="Start date" required validationState={startError ? "error" : "none"} validationMessage={startError}>
                <DatePicker allowTextInput value={start} onSelectDate={(d) => setStart(d ?? null)} maxDate={max} formatDate={fmt}
                  onValidationResult={({ error }) => setStartRejected(rejection(error))} placeholder="Select a date" aria-label="Start date" />
              </Field>
              <Field label="End date" required validationState={endError ? "error" : "none"} validationMessage={endError}>
                <DatePicker allowTextInput value={end} onSelectDate={(d) => setEnd(d ?? null)} maxDate={max} formatDate={fmt}
                  onValidationResult={({ error }) => setEndRejected(rejection(error))} placeholder="Select a date" aria-label="End date" />
              </Field>
            </div>
            <div className={s.count} aria-live="polite">
              {!valid ? null : count.isFetching ? <Spinner size="extra-tiny" label="Counting conversations" />
                : count.isError ? <><Text>Couldn't count conversations.</Text><Button size="small" onClick={() => void count.refetch()}>Try again</Button></>
                : total && total.total === 0 ? <Text>No conversations in these dates.</Text>
                : total ? <Text>About {plural(total.total, "conversation")}{total.isCapped ? " or more" : ""}</Text> : null}
            </div>
            {flowOff && (
              <MessageBar intent="warning">
                <MessageBarBody><MessageBarTitle>Analysis is off</MessageBarTitle>Turn on the Analyze agent flow in Setup.</MessageBarBody>
                <MessageBarActions><Button onClick={() => { onClose(); v.setScreen("settings"); }}>Open Setup</Button></MessageBarActions>
              </MessageBar>
            )}
            {busy && (
              <MessageBar intent="warning">
                <MessageBarBody>{busyText(busy)}</MessageBarBody>
              </MessageBar>
            )}
            {total && total.total > ANALYSIS.maxConversations && (
              <MessageBar intent="info">
                <MessageBarBody>
                  <MessageBarTitle>The newest {n0(ANALYSIS.maxConversations)} are analyzed first.</MessageBarTitle>
                  You can analyze older ones after.
                </MessageBarBody>
              </MessageBar>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!canAnalyze} onClick={() => onAnalyze({ start: start!, end: end! })}>Analyze</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
