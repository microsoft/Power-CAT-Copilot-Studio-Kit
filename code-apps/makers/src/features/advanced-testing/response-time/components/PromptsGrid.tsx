import { useState } from "react";
import { Button, MessageBar, MessageBarBody, Toolbar, makeStyles, tokens, useRestoreFocusTarget } from "@fluentui/react-components";
import { Add20Regular, Delete20Regular, Edit20Regular } from "@fluentui/react-icons";
import type { CandidatePrompt } from "../models/types";
import type { usePromptList } from "../hooks/usePromptList";
import { PromptDrawer, type PromptDrawerMode } from "./PromptDrawer";
import { ClampedText, ConfirmDialog, ToolbarAction } from "./shared";
import { SelectableTable } from "./SelectableTable";
import type { TableColumn } from "./SelectableTable";

interface PromptsGridProps {
  list: ReturnType<typeof usePromptList>;
  emptyText: string;
  showPersonalDataWarning: boolean;
  /** Number of runs, for the info text. */
  runCount: number;
  /** Show "Seen (30 days)": only prompts from conversation transcripts have a count. */
  showSeenCount: boolean;
  /** True while the prompts load (a spinner with `loadingLabel` inside the card). */
  loading?: boolean;
  /** Where the prompts are being read from, e.g. "Loading prompts from conversation transcripts". */
  loadingLabel?: string;
}

// The prompt text opens its editor: an action, so a low-emphasis transparent Button (Fluent Link usage: links navigate).
// It's content, so neutral text (Fluent: brand colour marks controls); an underline on hover and focus shows it can be
// selected. "Show more" keeps the brand colour, so the two don't read as one link.
const useStyles = makeStyles({
  // The text and Show more stacked: 2 lines of the prompt, Show more always on the line below.
  promptCell: { display: "flex", flexDirection: "column", alignItems: "flex-start", minWidth: 0 },
  promptButton: {
    display: "flex", width: "100%", minWidth: 0, maxWidth: "100%", height: "auto", padding: 0, justifyContent: "flex-start", textAlign: "left",
    whiteSpace: "normal", overflowWrap: "anywhere", fontWeight: tokens.fontWeightRegular, color: tokens.colorNeutralForeground1,
    ":hover": { color: tokens.colorNeutralForeground1, textDecorationLine: "underline" },
    ":hover:active": { color: tokens.colorNeutralForeground1 },
    ":focus-visible": { textDecorationLine: "underline" },
  },
});

/** Editable prompt list: select up to the "Prompts per test" setting, add (one per line), edit, delete. */
export function PromptsGrid({ list, emptyText, showPersonalDataWarning, runCount, showSeenCount, loading = false, loadingLabel = "Loading prompts" }: PromptsGridProps) {
  const styles = useStyles();
  const restoreFocus = useRestoreFocusTarget();
  const [drawer, setDrawer] = useState<PromptDrawerMode | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const maxPrompts = list.maxPrompts;
  const overLimit = list.selected.size > maxPrompts;
  const selectedOne = list.selected.size === 1 ? list.prompts.find((p) => list.selected.has(p.id)) : undefined;

  const columns: TableColumn<CandidatePrompt>[] = [
    {
      // Takes the width the other columns leave.
      key: "text", label: "Prompt", width: "auto",
      // Long prompts show 2 lines and "Show more" below them; selecting the text opens the editor with the whole prompt.
      render: (p) => (
        <span className={styles.promptCell}>
          <ClampedText text={p.text} lines={2} lineHeight={tokens.lineHeightBase200} renderText={(clamped) => (
            <Button {...restoreFocus} appearance="transparent" size="small" className={styles.promptButton}
              aria-label={`Edit prompt: ${p.text}`} onClick={() => setDrawer({ kind: "edit", id: p.id, text: p.text })}>{clamped}</Button>
          )} />
        </span>
      ),
      sortValue: (p) => p.text, searchText: (p) => p.text,
    },
    // The prompt input chosen in Run settings already says where prompts come from (no Source / Context turns columns).
    ...(showSeenCount
      ? [{ key: "seenCount", label: "Seen (30 days)", width: "130px", align: "end" as const, render: (p: CandidatePrompt) => p.seenCount ?? "—", sortValue: (p: CandidatePrompt) => p.seenCount ?? null }]
      : []),
  ];

  return (
    <>
      {overLimit && (
        <MessageBar intent="warning">
          <MessageBarBody>Select at most {maxPrompts} prompts. {list.selected.size} are selected.</MessageBarBody>
        </MessageBar>
      )}
      {showPersonalDataWarning && list.prompts.length > 0 && (
        <MessageBar intent="warning">
          <MessageBarBody>Prompts from real conversations may contain personal data. Review them before starting.</MessageBarBody>
        </MessageBar>
      )}
      <SelectableTable<CandidatePrompt>
        title={`Prompts (${list.selected.size} of ${maxPrompts} selected)`}
        info={`Selected prompts are sent to the agent in each of the ${runCount} runs. Select a prompt's text to edit it.`}
        columns={columns}
        rows={list.prompts}
        rowKey={(p) => p.id}
        rowLabel={(p) => `prompt "${p.text}"`}
        selected={list.selected}
        onSelectionChange={list.setSelected}
        minWidth={showSeenCount ? "560px" : "420px"}
        headingLevel="h2"
        emptyText={emptyText}
        searchPlaceholder="Search prompts"
        itemName={["prompt", "prompts"]}
        loading={loading}
        loadingLabel={loadingLabel}
        actions={
          <Toolbar aria-label="Prompt actions" size="small">
            <ToolbarAction appearance="primary" label="Add prompts" icon={<Add20Regular />} onClick={() => setDrawer({ kind: "add" })} />
            <ToolbarAction label="Edit" icon={<Edit20Regular />} disabled={!selectedOne}
              onClick={() => selectedOne && setDrawer({ kind: "edit", id: selectedOne.id, text: selectedOne.text })} />
            <ToolbarAction label="Delete" icon={<Delete20Regular />} disabled={list.selected.size === 0} onClick={() => setConfirmDelete(true)} />
          </Toolbar>
        }
      />

      <PromptDrawer
        mode={drawer}
        onClose={() => setDrawer(null)}
        onEdit={(id, text) => { list.edit(id, text); setDrawer(null); }}
        onAdd={(texts) => {
          list.add(texts);
          setDrawer(null);
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete selected prompts?"
        message={`${list.selected.size === 1 ? "1 prompt" : `${list.selected.size} prompts`} will be removed from this run. Source data isn't changed.`}
        confirmText="Delete"
        onConfirm={() => {
          list.remove(list.selected);
          setConfirmDelete(false);
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
