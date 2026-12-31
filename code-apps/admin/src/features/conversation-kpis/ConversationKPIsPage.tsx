/**
 * ConversationKPIsPage - Root shell for the Conversation KPIs feature.
 *
 * Mirrors AgentInsightsHub's shell: FilterProvider -> header -> FilterBar
 * -> persistent 9-KPI sidebar -> TabList with 9 tabs -> lazy tab content
 * inside ErrorBoundary + Suspense.
 *
 * Tab order matches the legacy Conversation KPI report:
 *   1. Summary
 *   2. Conversations
 *   3. User Prompts
 *   4. Topics
 *   5. Tools          (backed by cat_toolexecutions)
 *   6. Knowledge Files
 *   7. Feedback
 *   8. Fallback
 *   9. Generative Answers
 */

import React, { lazy, Suspense, useCallback, useMemo, useState, useTransition } from "react";
import {
  makeStyles,
  tokens,
  Title3,
  Body1,
  Button,
  Tooltip,
  Spinner,
} from "@fluentui/react-components";
import { QuestionCircle20Regular } from "@fluentui/react-icons";
import { FilterProvider } from "./context/FilterContext";
import FilterBar from "./components/FilterBar";
import KpiSidebar from "./components/KpiSidebar";
import KpiTabList from "./components/KpiTabList";
import DataverseFallbackBanner from "./components/DataverseFallbackBanner";
import ErrorBoundary from "./components/ErrorBoundary";
import LoadingSpinner from "./components/LoadingSpinner";
import { useFilterContext } from "./context/FilterContext";
import { useConversationKpis } from "./hooks/useConversationKpis";
import { useConversationKpiPreload } from "./hooks/useConversationKpiPreload";
import ProgressiveLoadStatus from "./components/ProgressiveLoadStatus";
import { ProgressiveLoadControlProvider } from "./context/ProgressiveLoadControlContext";
import { useFeatureTelemetry } from "../../shared/hooks/useFeatureTelemetry";

// Lazy tab imports (module-level)
const SummaryTab = lazy(() => import("./components/tabs/SummaryTab"));
const ConversationsTab = lazy(() => import("./components/tabs/ConversationsTab"));
const TopicsTab = lazy(() => import("./components/tabs/TopicsTab"));
const ToolsTab = lazy(() => import("./components/tabs/ToolsTab"));
const FallbackTab = lazy(() => import("./components/tabs/FallbackTab"));
const GenerativeAnswersTab = lazy(() => import("./components/tabs/GenerativeAnswersTab"));
const FeedbackTab = lazy(() => import("./components/tabs/FeedbackTab"));
const UserPromptsTab = lazy(() => import("./components/tabs/UserPromptsTab"));
const KnowledgeFilesTab = lazy(() => import("./components/tabs/KnowledgeFilesTab"));

const TAB_IDS = [
  "summary",
  "conversations",
  "user-prompts",
  "topics",
  "tools",
  "knowledge-files",
  "feedback",
  "fallback",
  "generative-answers",
] as const;

type TabId = (typeof TAB_IDS)[number];

const TAB_LABELS: Record<TabId, string> = {
  "summary": "Summary",
  "conversations": "Conversations",
  "user-prompts": "User Prompts",
  "topics": "Topics",
  "tools": "Tools",
  "knowledge-files": "Knowledge Files",
  "feedback": "Feedback",
  "fallback": "Fallback",
  "generative-answers": "Generative Answers",
};

const TABS = TAB_IDS.map((id) => ({ id, label: TAB_LABELS[id] }));

const TAB_COMPONENTS: Record<TabId, React.LazyExoticComponent<React.ComponentType>> = {
  "summary": SummaryTab,
  "conversations": ConversationsTab,
  "user-prompts": UserPromptsTab,
  "topics": TopicsTab,
  "tools": ToolsTab,
  "knowledge-files": KnowledgeFilesTab,
  "feedback": FeedbackTab,
  "fallback": FallbackTab,
  "generative-answers": GenerativeAnswersTab,
};

// Styles (Fluent v9 makeStyles)
const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100%",
    backgroundColor: tokens.colorNeutralBackground2,
  },
  header: {
    display: "flex",
    flexDirection: "column",
    maxWidth: "1440px",
    width: "100%",
    marginLeft: "auto",
    marginRight: "auto",
    paddingTop: tokens.spacingVerticalM,
    paddingRight: tokens.spacingHorizontalXL,
    paddingBottom: tokens.spacingVerticalNone,
    paddingLeft: tokens.spacingHorizontalXL,
  },
  titleRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { margin: 0 },
  description: {
    color: tokens.colorNeutralForeground3,
    marginBottom: tokens.spacingVerticalL,
  },
  tabRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
    marginBottom: tokens.spacingVerticalM,
  },
  visuallyHidden: {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0, 0, 0, 0)",
    whiteSpace: "nowrap",
    border: 0,
  },
  content: {
    flex: "1 1 auto",
    backgroundColor: tokens.colorNeutralBackground2,
    maxWidth: "1440px",
    width: "100%",
    marginLeft: "auto",
    marginRight: "auto",
    paddingTop: tokens.spacingVerticalM,
    paddingRight: tokens.spacingHorizontalXL,
    paddingBottom: tokens.spacingVerticalXL,
    paddingLeft: tokens.spacingHorizontalXL,
  },
});

/** Renders the active tab inside an ErrorBoundary + Suspense. */
function TabContent({ activeTab }: { activeTab: TabId }) {
  const ActiveComponent = TAB_COMPONENTS[activeTab];
  return (
    <ErrorBoundary key={activeTab}>
      <Suspense fallback={<LoadingSpinner label="Loading tab..." />}>
        <ActiveComponent />
      </Suspense>
    </ErrorBoundary>
  );
}

/** Inner shell that consumes the FilterProvider. */
function ConversationKpisShell() {
  const styles = useStyles();
  // Two pieces of tab state on purpose:
  //   - `selectedTab` is updated SYNCHRONOUSLY on click. It drives the
  //     TabList visual selection so the user gets immediate feedback that
  //     their click was registered.
  //   - `activeTab` is updated inside a `startTransition` and drives the
  //     tab CONTENT (which can be expensive to mount — lazy-loaded chunk,
  //     Fluent chart ResizeObservers, parser memos over 10k+ rows).
  // Without this split, clicking during a pending tab transition felt
  // like nothing was happening: the TabList visual stayed on the old tab
  // for hundreds of ms / seconds until the deferred state finally caught
  // up, so the user repeatedly clicked thinking the app had hung.
  const [selectedTab, setSelectedTab] = useState<TabId>("summary");
  const [activeTab, setActiveTab] = useState<TabId>("summary");
  const [isPending, startTransition] = useTransition();
  const filters = useFilterContext();
  const { isMock, progress: summaryKpisProgress } = useConversationKpis(filters);
  const { progress, phase } = useConversationKpiPreload(summaryKpisProgress);
  const selectedRange = useMemo(() => filters.getDateFilter(), [filters]);

  // Always-mounted polite status so screen readers hear when loading (including
  // a manual refresh) starts and finishes; the message bar itself mounts and
  // unmounts and is not a reliable live region.
  let loadAnnouncement = "Conversation KPI data loaded.";
  if (progress.error) {
    loadAnnouncement = "Some conversation KPI data could not be loaded.";
  } else if (progress.isCancelled) {
    loadAnnouncement = "Conversation KPI loading stopped.";
  } else if (phase === "tabs") {
    loadAnnouncement = "Summary is ready. Loading the remaining tabs.";
  } else if (!progress.isComplete) {
    loadAnnouncement = "Loading conversation KPI data.";
  }

  const handleTabSelect = useCallback(
    (nextTab: TabId) => {
      // Sync update keeps the TabList responsive even if the heavy
      // render work below takes a beat to materialise.
      setSelectedTab(nextTab);
      startTransition(() => {
        setActiveTab(nextTab);
      });
    },
    []
  );

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <Title3 as="h1" className={styles.title}>Conversation KPIs</Title3>
          <Tooltip content="About this page" relationship="label">
            <Button
              appearance="subtle"
              icon={<QuestionCircle20Regular />}
              aria-label="About this page"
              onClick={() =>
                window.open(
                  "https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit",
                  "_blank",
                  "noopener,noreferrer"
                )
              }
            />
          </Tooltip>
        </div>
        <Body1 className={styles.description}>
          Daily-aggregated conversation quality across Copilot Studio agents.
        </Body1>

        <FilterBar />

        <div role="status" aria-live="polite" className={styles.visuallyHidden}>
          {loadAnnouncement}
        </div>

        <ProgressiveLoadStatus
          progress={progress}
          isCustomRange={filters.dateRange === "custom"}
          selectedRange={selectedRange}
          phase={phase}
        />

        <DataverseFallbackBanner isMock={isMock} />

        <KpiSidebar />

        <div className={styles.tabRow}>
          <KpiTabList tabs={TABS} selectedTab={selectedTab} onTabSelect={handleTabSelect} />
          {/* Inline indicator: while a tab transition is queued the new
              tab's heavy render work runs off the main click handler, so
              we surface a small spinner so the user knows the click was
              registered and the new tab is materialising. */}
          {isPending ? (
            <Spinner size="tiny" aria-label="Switching tab" />
          ) : null}
        </div>
      </div>

      <div className={styles.content}>
        <TabContent activeTab={activeTab} />
      </div>
    </div>
  );
}

/** Root entry point. Wraps the shell in FilterProvider. */
export default function ConversationKPIsPage() {
  useFeatureTelemetry("conversation-kpis", "Conversation KPI");

  return (
    <FilterProvider>
      <ProgressiveLoadControlProvider>
        <ConversationKpisShell />
      </ProgressiveLoadControlProvider>
    </FilterProvider>
  );
}
