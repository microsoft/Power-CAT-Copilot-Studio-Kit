import { useMemo, useState } from "react";
import type { CandidatePrompt } from "../models/types";
import { addPrompts, preselect } from "../utils/promptList";

interface ListState {
  prompts: CandidatePrompt[];
  selected: Set<string>;
}

const EMPTY: ListState = { prompts: [], selected: new Set() };

/**
 * Editable prompt list for one prompt source. The loaded list (recent activity or an
 * evaluation set) is the starting point; edits are kept per source key so switching
 * source and back keeps the user's changes. At most `maxPrompts` (the "Prompts per test" setting) are pre-selected.
 */
export function usePromptList(sourceKey: string, loaded: CandidatePrompt[] | undefined, maxPrompts: number) {
  const [edits, setEdits] = useState<Record<string, ListState>>({});
  const base = useMemo<ListState>(() => (loaded ? { prompts: loaded, selected: preselect(loaded, maxPrompts) } : EMPTY), [loaded, maxPrompts]);
  const current = edits[sourceKey] ?? base;

  const update = (next: ListState) => setEdits((prev) => ({ ...prev, [sourceKey]: next }));

  return {
    maxPrompts,
    prompts: current.prompts,
    selected: current.selected,
    selectedPrompts: current.prompts.filter((p) => current.selected.has(p.id)),
    toggle(id: string, checked: boolean) {
      const selected = new Set(current.selected);
      if (checked) selected.add(id);
      else selected.delete(id);
      update({ prompts: current.prompts, selected });
    },
    setSelected(selected: Set<string>) {
      update({ prompts: current.prompts, selected });
    },
    /** Adds prompts (skipping duplicates) and selects them while under the limit. Returns duplicates skipped. */
    add(texts: string[]): number {
      const { prompts, duplicates } = addPrompts(current.prompts, texts, "manual");
      const selected = new Set(current.selected);
      for (const p of prompts.slice(current.prompts.length)) if (selected.size < maxPrompts) selected.add(p.id);
      update({ prompts, selected });
      return duplicates;
    },
    edit(id: string, text: string) {
      update({ prompts: current.prompts.map((p) => (p.id === id ? { ...p, text } : p)), selected: current.selected });
    },
    remove(ids: Set<string>) {
      const selected = new Set([...current.selected].filter((id) => !ids.has(id)));
      update({ prompts: current.prompts.filter((p) => !ids.has(p.id)), selected });
    },
  };
}
