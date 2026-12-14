import { useMemo } from "react";
import { outcomeOf, type Source } from "../lib/analysis";
import { isRealPrompt, sessionOf } from "../lib/focus";
import { hasSignedInUsers } from "../lib/users";
import type { TabKey } from "../lib/navigation";
import { useAnalysis } from "./useAnalysis";

export const PROBLEM = new Set(["fail", "consent", "slow"]);
/** The kinds the Tools tab lists together; the Filter button narrows to some of them. */
export const KINDS: Source[] = ["tool", "agent", "skill"];

/** Views with something to show, by the same data each view reads; the tab bar hides the rest. */
export function useViewsWithData(): Set<TabKey> {
  const v = useAnalysis();
  return useMemo(() => {
    const has = new Set<TabKey>();
    const add = (k: TabKey, ok: boolean) => { if (ok) has.add(k); };
    add("conversations", v.visible.some((c) => PROBLEM.has(outcomeOf(c))));
    add("tools", v.tools.some((t) => KINDS.includes(t.source)));
    add("topics", v.visible.some((c) =>
      c.topics.length > 0
      || (c.turns ?? []).some((t) => !!t.unrecognized && !!t.text)
      || (c.ambiguous ?? []).length > 0,
    ));
    add("usage", true);
    add("users", hasSignedInUsers(v.prodOnly ? v.scan.conversations.filter((c) => !c.design) : v.scan.conversations));
    add("sessions", v.all.some((c) => sessionOf(c) !== "open"));
    add("prompts", v.visible.some((c) => (c.turns ?? []).some(isRealPrompt)));
    return has;
  }, [v.visible, v.all, v.tools, v.scan.conversations, v.prodOnly]);
}
