import { useMemo } from "react";
import type {
  ActiveKnowledgeByAgentRow,
  ComponentsPerformanceRow,
  ConversationRow,
  FeedbackRow,
  GenerativeAnswerRow,
  IntentCandidateRow,
  KnowledgeSourceRow,
  ToolExecutionRow,
  TrackedVariableRow,
  TraversedComponentRow,
  UnrecognizedUtteranceRow,
  UserPromptRow,
} from "../contracts/types";
import type { ProgressiveLoadState } from "./useProgressiveRows";
import { usePluginRows } from "./usePluginRows";

export type ConversationKpiLoadPhase = "summary" | "tabs" | "complete";

export interface ConversationKpiPreloadState {
  /** Progress of the phase currently loading (or of everything once complete). */
  progress: ProgressiveLoadState;
  phase: ConversationKpiLoadPhase;
}

/**
 * Merges dataset progress into one page-level state. The percentage is the
 * average across datasets; the loaded days/range come from `displayState`
 * (the dataset whose results are on screen) when given, otherwise from the
 * least-loaded dataset.
 */
function combineProgress(
  states: ProgressiveLoadState[],
  displayState?: ProgressiveLoadState,
): ProgressiveLoadState {
  const leastLoaded = states.reduce((least, state) =>
    state.progressPercent < least.progressPercent ? state : least,
  );
  const shown = displayState ?? leastLoaded;
  const errorStates = states.filter((state) => state.error);
  const progressPercent = Math.round(
    states.reduce((sum, state) => sum + state.progressPercent, 0) /
      states.length,
  );

  return {
    loadedDays: shown.loadedDays,
    totalDays: Math.max(...states.map((state) => state.totalDays)),
    progressPercent,
    loadedRange: shown.loadedRange,
    isInitialLoading: states.some((state) => state.isInitialLoading),
    isUpdating: states.some((state) => state.isUpdating),
    isLoadingMore: states.some((state) => state.isLoadingMore),
    isComplete: states.every((state) => state.isComplete),
    isCancelled: states.some((state) => state.isCancelled),
    error: errorStates[0]?.error ?? null,
    cancel: leastLoaded.cancel,
    retry: () => {
      for (const state of errorStates) state.retry();
    },
  };
}

/**
 * Loads the Conversation KPI data in two phases and reports one progress
 * state for the page:
 *   1. Summary — sidebar KPIs, components performance, tracked variables.
 *   2. Tabs — every other tab's dataset, started only after the Summary is
 *      complete so it never competes with the Summary for request slots.
 * Most tab datasets reuse the chunk batches already downloaded in phase 1,
 * so phase 2 mainly parses cached rows plus a few column-filtered reads.
 * A tab the user opens during phase 1 still loads immediately through its
 * own hook; the phase-2 preload then resolves from the shared caches.
 */
export function useConversationKpiPreload(
  summaryKpisProgress: ProgressiveLoadState,
): ConversationKpiPreloadState {
  const componentsPerformance =
    usePluginRows<ComponentsPerformanceRow>("listComponentsPerformance");
  const trackedVariables =
    usePluginRows<TrackedVariableRow>("listTrackedVariables");

  // The KPI cards update after every chunk while other Summary sections
  // only refresh at checkpoints, so report the range the cards show.
  const summaryProgress = useMemo(
    () =>
      combineProgress(
        [
          summaryKpisProgress,
          componentsPerformance.progress,
          trackedVariables.progress,
        ],
        summaryKpisProgress,
      ),
    [
      summaryKpisProgress,
      componentsPerformance.progress,
      trackedVariables.progress,
    ],
  );
  const tabOptions = { enabled: summaryProgress.isComplete };

  const conversations = usePluginRows<ConversationRow>(
    "listConversations",
    tabOptions,
  );
  const intentCandidates = usePluginRows<IntentCandidateRow>(
    "listIntentCandidates",
    tabOptions,
  );
  const traversedComponents = usePluginRows<TraversedComponentRow>(
    "listTraversedComponents",
    tabOptions,
  );
  const unrecognizedUtterances = usePluginRows<UnrecognizedUtteranceRow>(
    "listUnrecognizedUtterances",
    tabOptions,
  );
  const generativeAnswers = usePluginRows<GenerativeAnswerRow>(
    "listGenerativeAnswers",
    tabOptions,
  );
  const feedback = usePluginRows<FeedbackRow>("listFeedback", tabOptions);
  const userPrompts = usePluginRows<UserPromptRow>(
    "listUserPrompts",
    tabOptions,
  );
  const knowledgeSources = usePluginRows<KnowledgeSourceRow>(
    "listKnowledgeSources",
    tabOptions,
  );
  const activeKnowledgeByAgent = usePluginRows<ActiveKnowledgeByAgentRow>(
    "listActiveKnowledgeByAgent",
    tabOptions,
  );
  const toolExecutions = usePluginRows<ToolExecutionRow>(
    "listToolExecutions",
    tabOptions,
  );

  const tabsProgress = useMemo(
    () =>
      combineProgress([
        conversations.progress,
        intentCandidates.progress,
        traversedComponents.progress,
        unrecognizedUtterances.progress,
        generativeAnswers.progress,
        feedback.progress,
        userPrompts.progress,
        knowledgeSources.progress,
        activeKnowledgeByAgent.progress,
        toolExecutions.progress,
      ]),
    [
      activeKnowledgeByAgent.progress,
      conversations.progress,
      feedback.progress,
      generativeAnswers.progress,
      intentCandidates.progress,
      knowledgeSources.progress,
      toolExecutions.progress,
      traversedComponents.progress,
      unrecognizedUtterances.progress,
      userPrompts.progress,
    ],
  );

  return useMemo(() => {
    if (!summaryProgress.isComplete) {
      return { progress: summaryProgress, phase: "summary" };
    }
    if (!tabsProgress.isComplete) {
      return { progress: tabsProgress, phase: "tabs" };
    }
    return { progress: tabsProgress, phase: "complete" };
  }, [summaryProgress, tabsProgress]);
}
