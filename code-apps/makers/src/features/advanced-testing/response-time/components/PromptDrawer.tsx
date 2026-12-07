import { useState } from "react";
import {
  Button,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
  DrawerHeaderTitle,
  Field,
  InfoButton,
  OverlayDrawer,
  Textarea,
  makeStyles,
  tokens,
  useRestoreFocusTarget,
} from "@fluentui/react-components";
import { Dismiss24Regular } from "@fluentui/react-icons";
import { MAX_PROMPT_LENGTH, parsePastedPrompts } from "../utils/promptList";
import { useKeepNavInPlace } from "../hooks/useKeepNavInPlace";
import { NARROW_QUERY, useMediaQuery } from "../hooks/useMediaQuery";
import { ConfirmDialog } from "./shared";

const useStyles = makeStyles({
  textarea: { minHeight: "240px" },
  // Drawer.md: 360–480 px standard width on desktop; footer buttons 12 px apart.
  drawer: { width: "480px" },
  footer: { display: "flex", justifyContent: "flex-end", gap: tokens.spacingHorizontalM },
  title: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
});

export type PromptDrawerMode = { kind: "add" } | { kind: "edit"; id: string; text: string };

interface PromptDrawerProps {
  mode: PromptDrawerMode | null;
  onAdd: (texts: string[]) => void;
  onEdit: (id: string, text: string) => void;
  onClose: () => void;
}

/** Add several prompts (one per line, pasted from Excel is fine) or edit one prompt. */
export function PromptDrawer({ mode, onAdd, onEdit, onClose }: PromptDrawerProps) {
  return mode ? <PromptDrawerContent key={mode.kind === "edit" ? mode.id : "add"} mode={mode} onAdd={onAdd} onEdit={onEdit} onClose={onClose} /> : null;
}

function PromptDrawerContent({ mode, onAdd, onEdit, onClose }: PromptDrawerProps & { mode: PromptDrawerMode }) {
  const styles = useStyles();
  const isNarrow = useMediaQuery(NARROW_QUERY);
  useKeepNavInPlace();
  const restoreFocus = useRestoreFocusTarget();
  const initial = mode.kind === "edit" ? mode.text : "";
  const [text, setText] = useState(initial);
  const [touched, setTouched] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirty = text !== initial;
  const lines = mode.kind === "add" ? parsePastedPrompts(text) : text.trim() ? [text.trim()] : [];
  const tooLong = lines.filter((l) => l.length > MAX_PROMPT_LENGTH).length;
  const error = touched && lines.length === 0
    ? "Enter at least one prompt."
    : tooLong > 0 ? `Each prompt can be at most ${MAX_PROMPT_LENGTH.toLocaleString()} characters (${tooLong} too long).` : undefined;

  const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose());

  const handleSave = () => {
    setTouched(true);
    if (lines.length === 0 || tooLong > 0) return;
    if (mode.kind === "edit") onEdit(mode.id, lines[0]);
    else onAdd(lines);
  };

  const title = mode.kind === "edit" ? "Edit prompt" : "Add prompts";

  return (
    <>
      <OverlayDrawer open position="end" size={isNarrow ? "full" : "small"} className={isNarrow ? undefined : styles.drawer} onOpenChange={(_, d) => !d.open && requestClose()}>
        <DrawerHeader>
          <DrawerHeaderTitle action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} onClick={requestClose} />}>
            {mode.kind === "add"
              ? (
                <span className={styles.title}>
                  {title}
                  <InfoButton aria-label="About adding prompts" info="One prompt per line. You can paste a column from Excel. Duplicates are skipped." />
                </span>
              )
              : title}
          </DrawerHeaderTitle>
        </DrawerHeader>
        <DrawerBody>
          <Field
            label={mode.kind === "edit" ? "Prompt" : "Prompts"}
            required
            validationMessage={error}
            // How to add prompts is in the title's info button; the hint only counts the lines.
            hint={mode.kind === "add" && lines.length ? `${lines.length} line(s) detected.` : undefined}
          >
            <Textarea {...restoreFocus} className={styles.textarea} resize="vertical" value={text} onChange={(_, d) => setText(d.value)} onBlur={() => setTouched(true)} />
          </Field>
        </DrawerBody>
        <DrawerFooter className={styles.footer}>
          <Button appearance="primary" disabled={lines.length === 0 || tooLong > 0} onClick={handleSave}>Save</Button>
          <Button {...restoreFocus} appearance="secondary" onClick={requestClose}>Cancel</Button>
        </DrawerFooter>
        <ConfirmDialog
          open={confirmDiscard}
          title="Discard changes?"
          message="Your prompt changes haven't been saved."
          confirmText="Discard"
          cancelText="Keep editing"
          onConfirm={() => { setConfirmDiscard(false); onClose(); }}
          onCancel={() => setConfirmDiscard(false)}
        />
      </OverlayDrawer>
    </>
  );
}
