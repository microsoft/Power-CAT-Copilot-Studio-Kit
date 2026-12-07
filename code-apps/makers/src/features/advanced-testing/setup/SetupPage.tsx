/**
 * Shared Setup page layout (Advanced Testing, Response Analyzer): Back, title and
 * description, then a Fluent v9 Accordion with one section per entry in
 * `sections` (Connections / Flows / Environment Variables), all open by default
 * and independently collapsible. One Refresh in the top bar reloads every section
 * and the connection pickers; section toolbars (Turn on all, Save) stay scoped
 * to their panel; `scope` says which connection references,
 * flows and environment variables the sections show.
 *
 * Backward compatibility for legacy deep links: `?tab=<section id>` on mount
 * scrolls that section into view, then the param is stripped from the URL.
 *
 * Section headers show a status Badge derived from the same React Query caches
 * the section components consume (dedup is automatic by query key).
 */

import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Body1,
  Button,
  Title1,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { ArrowClockwiseRegular, ArrowLeft24Regular, Warning16Filled } from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { ConnectionsTab } from "./components/ConnectionsTab";
import { FlowsTab } from "./components/FlowsTab";
import { EnvironmentVariablesTab } from "./components/EnvironmentVariablesTab";
import { AVAILABLE_CONNECTIONS_KEY, CR_QUERY_KEY, useConnectionReferences } from "./hooks/useConnectionReferences";
import { TEST_AUTOMATION_PROCESSES_KEY, useTestAutomationProcesses } from "./hooks/useTestAutomationProcesses";
import { ENVIRONMENT_VARIABLES_KEY, useEnvironmentVariables } from "./hooks/useEnvironmentVariables";
import type { SetupScope } from "./contracts/types";
import { ADVANCED_TESTING_SETUP_SCOPE } from "./scope";
import { type BadgeState, deriveConnectionsBadge, deriveEnvVarsBadge, deriveFlowsBadge } from "./utils/setupStatus";

export type SetupSectionId = "connections" | "flows" | "environment-variables";

export interface SetupSection {
  id: SetupSectionId;
  title: string;
}

const useStyles = makeStyles({
  page: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalXXL,
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
    maxWidth: "1280px",
    width: "100%",
    minHeight: "100%",
    marginLeft: "auto",
    marginRight: "auto",
  },
  topBar: {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  refresh: {
    marginLeft: "auto",
  },
  pageHeader: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    marginBottom: tokens.spacingVerticalL,
  },
  subtitleText: {
    color: tokens.colorNeutralForeground2,
  },
  headerLabel: {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flex: 1,
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  // Layout.md: sections are grouped by spacing, not divider lines.
  sections: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXXL,
  },
  panelBody: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    paddingTop: tokens.spacingVerticalS,
  },
});

function SectionHeader({ title, badge }: { title: string; badge: BadgeState }) {
  const styles = useStyles();
  return (
    <span className={styles.headerLabel}>
      <span className={styles.headerTitle}>{title}</span>
      {badge.kind === "warn" ? (
        <Badge appearance="tint" color="warning" icon={<Warning16Filled />} aria-label={`${title} status: ${badge.label}`}>
          {badge.label}
        </Badge>
      ) : null}
    </span>
  );
}

export interface SetupPageProps {
  scope?: SetupScope;
  /** Sections in display order. */
  sections: readonly SetupSection[];
  description: string;
  /** Feature the Back button returns to, e.g. "Advanced Testing". */
  backName: string;
  backTo: string;
  /** Called after environment variable values were saved. */
  onEnvironmentVariablesSaved?: () => void;
}

export function SetupPage({ scope = ADVANCED_TESTING_SETUP_SCOPE, sections, description, backName, backTo, onEnvironmentVariablesSaved }: SetupPageProps) {
  const styles = useStyles();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // ─── Backward-compat: ?tab=X on mount → scroll target section into view, then strip param.
  const sectionRefs = useRef<Partial<Record<SetupSectionId, HTMLDivElement | null>>>({});
  const handledLegacyParamRef = useRef(false);

  useEffect(() => {
    if (handledLegacyParamRef.current) return;
    handledLegacyParamRef.current = true;
    const raw = searchParams.get("tab");
    const target = sections.find((s) => s.id === raw)?.id;
    if (!target) return;
    // Defer one tick so the Accordion has mounted and laid out.
    window.requestAnimationFrame(() => {
      sectionRefs.current[target]?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    const next = new URLSearchParams(searchParams);
    next.delete("tab");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, sections]);

  // ─── Badge data. React Query dedups by key; the section components re-use
  // the same hooks internally, so this adds no extra network calls.
  const crQuery = useConnectionReferences(true, scope);
  const flowsQuery = useTestAutomationProcesses(true, scope);
  const evQuery = useEnvironmentVariables(true, scope);

  const badges: Record<SetupSectionId, BadgeState> = {
    connections: deriveConnectionsBadge(crQuery.data, { isLoading: crQuery.isLoading, isError: crQuery.isError, isSuccess: crQuery.isSuccess }),
    flows: deriveFlowsBadge(flowsQuery.data, flowsQuery.isLoading, flowsQuery.isError),
    "environment-variables": deriveEnvVarsBadge(evQuery.data?.variables, evQuery.isLoading, evQuery.isError, scope.environmentVariables.length),
  };

  const handleBack = useCallback(() => navigate(backTo), [navigate, backTo]);
  const queryClient = useQueryClient();

  const renderSection = (id: SetupSectionId) => {
    if (id === "connections") return <ConnectionsTab enabled scope={scope} showRefresh={false} />;
    if (id === "flows") return <FlowsTab enabled scope={scope} showRefresh={false} />;
    return <EnvironmentVariablesTab enabled scope={scope} onSaved={onEnvironmentVariablesSaved} showRefresh={false} />;
  };

  // One Refresh for the whole page: every section and the connection pickers.
  const refreshing = crQuery.isFetching || flowsQuery.isFetching || evQuery.isFetching;
  const refreshAll = () => {
    for (const queryKey of [CR_QUERY_KEY, AVAILABLE_CONNECTIONS_KEY, TEST_AUTOMATION_PROCESSES_KEY, ENVIRONMENT_VARIABLES_KEY]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  return (
    <main className={styles.page} aria-label={`${backName} setup`}>
      <div className={styles.topBar}>
        <Button appearance="subtle" icon={<ArrowLeft24Regular />} onClick={handleBack} aria-label={`Back to ${backName}`}>
          Back
        </Button>
        <Button appearance="subtle" icon={<ArrowClockwiseRegular />} onClick={refreshAll} disabled={refreshing}
          className={styles.refresh}>
          Refresh
        </Button>
      </div>

      <div className={styles.pageHeader}>
        <Title1>Setup</Title1>
        <Body1 className={styles.subtitleText}>{description}</Body1>
      </div>

      <Accordion multiple collapsible defaultOpenItems={sections.map((s) => s.id)} aria-label={`${backName} setup sections`}
        className={styles.sections}>
        {sections.map((section) => (
          <AccordionItem key={section.id} value={section.id} ref={(el: HTMLDivElement | null) => { sectionRefs.current[section.id] = el; }}>
            <AccordionHeader>
              <SectionHeader title={section.title} badge={badges[section.id]} />
            </AccordionHeader>
            <AccordionPanel>
              <div className={styles.panelBody}>{renderSection(section.id)}</div>
            </AccordionPanel>
          </AccordionItem>
        ))}
      </Accordion>
    </main>
  );
}
