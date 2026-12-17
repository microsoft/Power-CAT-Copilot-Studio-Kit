import { createContext, useContext } from "react";
import type { ConversationDigest, SavedAnalysis } from "../models/AgentAnalysis";
import type { Filter, ToolStat } from "../lib/analysis";
import type { Issue, Stage } from "../lib/diagnose";
import type { GridCounts } from "../lib/counts";
import type { Review } from "../lib/review";
import type { AgentScan, Period } from "../hooks/useAgentAnalysis";
import type { Crumb, DateRange, Place, Scope, Screen, TabKey } from "../lib/navigation";

export interface AnalysisView extends Place {
  environment: string;
  agent: string | null;
  screen: Screen;
  range: DateRange;
  period: Period;
  hideGreeting: boolean;
  /** Skip test-pane (design mode) conversations. */
  prodOnly: boolean;
  scan: AgentScan;
  /** Conversations read but left out: too few turns, or test-pane when prodOnly. */
  skipped: { short: number; test: number };
  /** Every analyzed conversation. */
  all: ConversationDigest[];
  /** Analyzed conversations minus greeting-only ones when hidden. */
  visible: ConversationDigest[];
  tools: ToolStat[];
  /** Shared review computation for the ReviewScreen and SummaryCard. */
  review: Review;
  issues: Issue[];
  /** The agents grid's counts for this analysis (see gridCounts). */
  counts: GridCounts;
  caveats: string[];
  /** Fix steps ticked off, per issue. */
  done: Record<string, number[]>;
  /** Places the user can go back to, oldest first. */
  trail: Crumb[];
  /** Changes whenever the page (not a drawer) changes, to key the enter transition. */
  pageKey: string;
  /** Label of the current page, ignoring drawers. */
  here: string;
  back: () => void;
  /** Returns to trail[index], dropping everything after it. */
  backTo: (index: number) => void;
  setStage: (s: Stage | null) => void;
  setIssueId: (id: string | null) => void;
  toggleStep: (issue: string, step: number) => void;
  setEnvironment: (id: string) => void;
  setAgent: (a: string | null) => void;
  setScreen: (s: Screen) => void;
  openAnalysis: (agent: string, range: DateRange, saved?: SavedAnalysis) => void;
  /** Picks the agent and period, opens its analysis and starts reading. */
  analyze: (agent: string, range: DateRange) => void;
  setHideGreeting: (v: boolean) => void;
  setProdOnly: (v: boolean) => void;
  setScope: (s: Scope) => void;
  setTab: (t: TabKey) => void;
  /** Filters the conversation list and switches to it. */
  showConversations: (f: Filter, bin?: [number, number] | null) => void;
  setFilter: (f: Filter) => void;
  clearBin: () => void;
  /** Opens a conversation in the full single-conversation view. */
  openWorkspace: (id: string | null) => void;
}

export const AnalysisCtx = createContext<AnalysisView | null>(null);

export function useAnalysis(): AnalysisView {
  const v = useContext(AnalysisCtx);
  if (!v) throw new Error("useAnalysis must be used inside AnalysisProvider");
  return v;
}
