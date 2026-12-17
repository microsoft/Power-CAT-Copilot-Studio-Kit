import { Component, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import {
  Badge, Body1, Breadcrumb, BreadcrumbDivider, BreadcrumbItem, Button, Caption1, Dropdown, Field, FluentProvider, Link, Option, ProgressBar,
  Skeleton, SkeletonItem, Switch, Tab, TabList, Text, Title2, Toaster, Toolbar, Tooltip, makeStyles, tokens,
} from "@fluentui/react-components";
import { ArrowClockwise20Regular, ArrowLeft16Regular, BotSparkle20Regular, CalendarLtr20Regular, DataUsage20Regular } from "@fluentui/react-icons";
import { useFeatureTelemetry } from "../../../shared/hooks/useFeatureTelemetry";
import { copilotTheme } from "./theme/theme";
import { AnalysisProvider } from "./components/AnalysisContext";
import { useAnalysis } from "./components/useAnalysis";
import type { TabKey } from "./lib/navigation";
import { AgentIcon, AgentsScreen as AgentsGrid } from "./components/AgentsScreen";
import { AnalyzeDialog } from "./components/AnalyzeDialog";
import { BackBar, PageTransition } from "./components/Navigation";
import { ScanStatus } from "./components/ScanStatus";
import { SettingsScreen } from "./components/SettingsScreen";
import { GeneralView, ReviewScreen } from "./components/ReviewScreen";
import { LENSES, type ReviewLens } from "./lib/review";
import { DiagnoseScreen } from "./components/DiagnoseScreen";
import { TOASTER_ID } from "./components/common";
import {
  ConversationsView, PromptsView, SessionsView, ToolsView, TopicsView, UsersView,
} from "./components/Views";
import { ConversationDetail, DebuggerButton } from "./components/Drawers";
import { AGENTS_HREF, CrumbButton, EmptyState, OutcomeDot, SectionCard } from "./components/common";
import { scrollParent } from "./lib/dom";
import { busyText, expired, useAgentIcons, useAgents, useConversationList, useOthersRunning, useScanPreview } from "./hooks/useAgentAnalysis";
import { MIN_TURNS, OUTCOME, OUTCOMES, outcomeOf, type Outcome } from "./lib/analysis";
import { dateTime, n0, plural, shortDate } from "./lib/format";
import { ANALYSIS } from "./models/AgentAnalysis";

/** The views behind "More views"; the review lenses (diagnose, errors, latency, knowledge, feedback) render the review page. */
const VIEWS: Partial<Record<TabKey, ComponentType>> = {
  usage: GeneralView, users: UsersView, tools: ToolsView, agents: ToolsView, skills: ToolsView, conversations: ConversationsView,
  topics: TopicsView, sessions: SessionsView, prompts: PromptsView, ambiguous: TopicsView, unrecognized: TopicsView,
};

const useStyles = makeStyles({
  header: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalL, flexWrap: "wrap", rowGap: tokens.spacingVerticalS, paddingBottom: tokens.spacingVerticalM },
  identity: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalL, flex: "1 1 360px", minWidth: 0 },
  grow: { flex: "1 1 0", minWidth: 0 },
  pageTitle: { margin: 0, overflowWrap: "anywhere" },
  secondary: { color: tokens.colorNeutralForeground2 },
  crumbs: { marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})`, minWidth: 0,
    "& .fui-BreadcrumbItem:last-child": { minWidth: 0, overflow: "hidden" },
    "& .fui-BreadcrumbItem:last-child button": { display: "block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
  bar: { paddingLeft: 0, paddingRight: 0, columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalS, flexWrap: "wrap", maxWidth: "100%" },
  // Page padding and spacing as on the other admin pages (Agent Inventory): 24px top, 16–80px sides, 12px between blocks.
  content: {
    maxWidth: "1280px", margin: "0 auto", boxSizing: "content-box",
    padding: `${tokens.spacingVerticalXXL} clamp(16px, 5.56vw, 80px)`,
    display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL,
    "@media (pointer: coarse)": {
      "& button, & a, & input, & [role=tab]": { minHeight: "44px" },
      "& button": { minWidth: "44px" },
    },
  },
  analysis: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, minWidth: 0 },
  title: { margin: 0 },
  main: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, minWidth: 0 },
  muted: { color: tokens.colorNeutralForeground3 },
  skeleton: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL },
  opening: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS, maxWidth: "420px" },
  ws: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL },
  wsPicker: { maxWidth: "560px" },
  count: { marginLeft: tokens.spacingHorizontalXS, color: tokens.colorNeutralForeground3, fontVariantNumeric: "tabular-nums" },
  opt: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "center", gap: tokens.spacingHorizontalS, width: "100%" },
  optMain: { display: "flex", flexDirection: "column", minWidth: 0, "& > *": { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
});

const STATUS_COLOR: Record<Outcome, "danger" | "warning" | "important" | "success" | "subtle"> = {
  fail: "danger", consent: "important", slow: "warning", engaged: "success", greeting: "subtle",
};

/** Agent Debugger's default, agent-wide view: every analyzed agent, and one agent's analysis across its conversations. */
export default function AgentAnalysisPage() {
  useFeatureTelemetry("agent-debugger-agents-load", "Agent Debugger");
  // Its own Copilot Studio theme, as when it was a separate app; the rest of the admin app keeps its theme.
  return (
    <FluentProvider theme={copilotTheme} style={{ background: "transparent" }}>
      <Toaster toasterId={TOASTER_ID} position="bottom" />
      <AnalysisProvider>
        <Shell />
      </AnalysisProvider>
    </FluentProvider>
  );
}

function Shell() {
  const s = useStyles();
  const v = useAnalysis();
  const { scope } = v;
  const [drawer, setDrawer] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const openDialog = () => {
    setOpener(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setDrawer(true);
  };
  // Each screen opens at the top, not at the scroll position of the one before.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { scrollParent(top.current)?.scrollTo(0, 0); }, [v.screen, v.agent]);

  return (
    <>
      <div className={s.content} ref={top}>
        {v.screen === "settings" ? <Guard><SettingsScreen onBack={() => v.setScreen("agents")} /></Guard>
          : v.screen === "agents" || !v.agent ? <Guard><AgentsGrid /></Guard> : (
          <div className={s.analysis}>
            <AnalysisHeader onAnalyze={openDialog} />
            <BackBar />
            <Guard>{scope === "agent" ? <AgentView onAnalyze={openDialog} /> : <Workspace />}</Guard>
          </div>
        )}
      </div>
      <AnalyzeDialog open={drawer} environment={v.environment} agent={v.agent} again={v.scan.status !== "idle"} defaultRange={v.range}
        restoreFocusTo={opener}
        onClose={() => setDrawer(false)} onAnalyze={(r) => { setDrawer(false); if (v.agent) v.analyze(v.agent, r); }} />
    </>
  );
}

/** Shows a render error in place instead of blanking the whole app. */
class Guard extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    return (
      <SectionCard title="Something went wrong">
        <EmptyState title={e.message} action={<Button appearance="primary" onClick={() => this.setState({ error: undefined })}>Try again</Button>}>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, textAlign: "left", maxHeight: 200, overflow: "auto" }}>{(e.stack ?? "").split("\n").slice(0, 6).join("\n")}</pre>
        </EmptyState>
      </SectionCard>
    );
  }
}

/** Analysis header (Layout3 content header): breadcrumb, agent, and on the right the Production only switch and Analyze again. */
function AnalysisHeader({ onAnalyze }: { onAnalyze: () => void }) {
  const s = useStyles();
  const v = useAnalysis();
  const agents = useAgents(v.environment).data;
  const icons = useAgentIcons(v.environment, !!agents);
  const currentAgent = agents?.items.find((a) => a.agent === v.agent);
  const icon = currentAgent?.icon ?? (currentAgent ? icons.data?.get(currentAgent.id) : undefined);
  const running = v.scan.status === "running";
  const busy = useOthersRunning(v.environment).data?.get(v.agent ?? "");
  const home = (e: React.MouseEvent) => { e.preventDefault(); v.setScreen("agents"); };
  return (
    <>
      <Breadcrumb aria-label="Breadcrumb" className={s.crumbs}>
        <BreadcrumbItem><CrumbButton href={AGENTS_HREF} onClick={home}>Agent Debugger</CrumbButton></BreadcrumbItem>
        <BreadcrumbDivider />
        <BreadcrumbItem><CrumbButton current>{v.agent}</CrumbButton></BreadcrumbItem>
      </Breadcrumb>
      <header className={s.header}>
        <div className={s.identity}>
          <AgentIcon icon={icon} size={56} />
          <div className={s.grow}>
            <Title2 as="h1" className={s.pageTitle} block>{v.agent}</Title2>
            <Body1 className={s.secondary} block>{agents?.environment}</Body1>
          </div>
        </div>
        {v.scan.status !== "idle" && v.scan.status !== "loading" && (
          <Toolbar aria-label="Analysis actions" className={s.bar}>
            <Switch label="Production only" checked={v.prodOnly} onChange={(_, d) => v.setProdOnly(d.checked)} />
            {busy && !running
              ? <Tooltip content={busyText(busy)} relationship="description" withArrow>
                  <Button appearance="primary" icon={<ArrowClockwise20Regular />} disabledFocusable>Analyze again</Button>
                </Tooltip>
              : <Button appearance="primary" icon={<ArrowClockwise20Regular />} disabled={running} onClick={onAnalyze}>Analyze again</Button>}
          </Toolbar>
        )}
      </header>
    </>
  );
}

function AgentView({ onAnalyze }: { onAnalyze: () => void }) {
  const s = useStyles();
  const v = useAnalysis();
  const { status } = v.scan;
  // Preview counts transcripts in the range only when the agent hasn't been analyzed yet.
  const preview = useScanPreview(v.environment, v.agent, status === "idle" ? v.period : null);
  const busy = useOthersRunning(v.environment).data?.get(v.agent ?? "");
  const between = `between ${shortDate(v.period.since)} and ${shortDate(v.period.until)}`;

  if (!v.agent)
    return (
      <section data-screen-id="analysis" data-ui-state="empty" className={s.main} aria-label="Agent analysis">
        <SectionCard title="Analysis">
          <EmptyState icon={<BotSparkle20Regular />} title="No agent picked yet"
            action={<Link href={AGENTS_HREF} onClick={(e) => { e.preventDefault(); v.setScreen("agents"); }}>Go to Agents</Link>}>
            Pick an agent on the Agents tab and analyze it.
          </EmptyState>
        </SectionCard>
      </section>
    );

  const p = preview.data;
  if (p && p.recordsInRange.total === 0 && status === "idle")
    return (
      <section data-screen-id="analysis" data-ui-state="empty" className={s.main} aria-label="Agent analysis">
        <SectionCard title="No conversations to analyze">
          <EmptyState icon={<CalendarLtr20Regular />} title={`No conversations ${between}`}
            action={<Button appearance="primary" onClick={onAnalyze}>Pick other dates</Button>}>
            {p.lastActivity ? `The most recent one started ${dateTime(p.lastActivity)}.` : "This agent has no transcripts yet."}
          </EmptyState>
        </SectionCard>
      </section>
    );

  if (status === "idle") {
    const total = p ? `${n0(p.recordsInRange.total)}${p.recordsInRange.isCapped ? "+" : ""}` : null;
    return (
      <section data-screen-id="analysis" data-ui-state="empty" className={s.main} aria-label="Agent analysis">
        <SectionCard title="Not analyzed yet">
          <EmptyState icon={<DataUsage20Regular />} title={total ? `${total} conversations ${between}` : "This agent hasn't been analyzed yet"}
            action={busy
              ? <Tooltip content={busyText(busy)} relationship="description" withArrow><Button appearance="primary" disabledFocusable>Analyze agent</Button></Tooltip>
              : <Button appearance="primary" onClick={onAnalyze}>Analyze agent</Button>}>
            {`Analyzing reads conversations with ${MIN_TURNS} or more turns, ${n0(ANALYSIS.maxConversations)} at a time, and finds errors, slow replies and unanswered questions.`}
          </EmptyState>
        </SectionCard>
      </section>
    );
  }

  if (!v.all.length) {
    // Its conversations have been deleted: say so, rather than that the agent had none.
    if ((status === "done" || status === "limit") && !v.scan.conversations.length && expired(v.scan.analysis))
      return (
        <section data-screen-id="analysis" data-ui-state="empty" className={s.main} aria-label="Agent analysis">
          <SectionCard title="These results have expired">
            <EmptyState icon={<CalendarLtr20Regular />} title={`Analyzed ${dateTime(v.scan.analysis!.savedOn)}`}
              action={<Button appearance="primary" icon={<ArrowClockwise20Regular />} onClick={onAnalyze}>Analyze again</Button>}>
              {`Analysis results are kept for ${ANALYSIS.keepDays} days. Analyze the agent again to see its conversations.`}
            </EmptyState>
          </SectionCard>
        </section>
      );
    // Placeholders only until the first conversations arrive; then say why none are shown, even while a run goes on.
    const state = status === "error" ? "error" : (status === "running" || status === "loading") && !v.scan.conversations.length ? "loading" : "empty";
    return (
      <section data-screen-id="analysis" data-ui-state={state} className={s.main} aria-label="Agent analysis">
        <ScanStatus />
        {state === "loading" && v.scan.opening && v.scan.opening.total > 0 && (
          <div className={s.opening} role="status">
            <ProgressBar value={Math.min(1, v.scan.opening.read / v.scan.opening.total)} thickness="medium" aria-label="Loading conversations" />
            <Caption1 className={s.muted}>Loading {n0(v.scan.opening.read)} of {n0(v.scan.opening.total)} conversations</Caption1>
          </div>
        )}
        {state === "loading" && (
          <Skeleton className={s.skeleton} aria-label="Loading results">
            <SkeletonItem shape="rectangle" style={{ height: 180, borderRadius: 16 }} />
            <SkeletonItem shape="rectangle" style={{ height: 260, borderRadius: 12 }} />
          </Skeleton>
        )}
        {state === "empty" && (
          <SectionCard title={v.agent}>
            <EmptyState icon={<BotSparkle20Regular />} title={`No conversations with ${MIN_TURNS} or more turns`}
              action={v.skipped.test ? <Button appearance="primary" onClick={() => v.setProdOnly(false)}>Include test-pane sessions</Button> : undefined}>
              {plural(v.scan.conversations.length, "conversation")} read{v.skipped.test ? `, ${n0(v.skipped.test)} from the test pane` : ""}.
            </EmptyState>
          </SectionCard>
        )}
      </section>
    );
  }

  if (!v.visible.length && status !== "running") {
    const greetAll = v.all.length === 1 ? "The only conversation ended after the greeting." : `All ${plural(v.all.length, "conversation")} ended after the greeting.`;
    if (v.issues.length > 0)
      return (
        <section data-screen-id="analysis" data-ui-state="ready" className={s.main} aria-label="Agent analysis">
          <ScanStatus />
          <DiagnoseScreen />
        </section>
      );
    return (
      <section data-screen-id="analysis" data-ui-state="empty" className={s.main} aria-label="Agent analysis">
        <ScanStatus />
        <SectionCard title={v.agent}>
          <EmptyState
            icon={<BotSparkle20Regular />}
            title="Every conversation was greeting-only"
            action={<Button appearance="primary" onClick={() => v.setHideGreeting(false)}>Show greeting-only sessions</Button>}
          >
            {greetAll} No one typed a message.
          </EmptyState>
        </SectionCard>
      </section>
    );
  }

  // Diagnose, errors, latency, knowledge and feedback are lenses of the review page; the other views sit behind "More views".
  const lens = (LENSES as string[]).includes(v.tab) ? (v.tab as ReviewLens) : undefined;
  const review = v.tab === "diagnose" || !!lens;
  const Screen = VIEWS[v.tab];

  return (
    <>
      <ScanStatus />
      <section data-screen-id="analysis" data-view={v.tab} data-ui-state="ready" className={s.main} aria-label="Agent analysis">
        {review || !Screen ? <ReviewScreen lens={lens} /> : (
          <ReviewScreen>
            <PageTransition key={v.tab}><Suspense fallback={null}><Screen /></Suspense></PageTransition>
          </ReviewScreen>
        )}
      </section>
    </>
  );
}
function Workspace() {
  const s = useStyles();
  const v = useAnalysis();
  const [only, setOnly] = useState<Outcome | "all">("all");
  const id = v.workspaceId;
  const onPick = v.openWorkspace;
  const onBack = () => (v.trail.length ? v.back() : v.setScope("agent"));
  const list = useConversationList(v.environment, v.agent, v.period);
  const items = list.data ?? [];
  const c = items.find((x) => x.id === id) ?? v.all.find((x) => x.id === id) ?? items[0];
  const state = !v.agent ? "empty" : list.isLoading ? "loading" : list.isError ? "error" : !c ? "empty" : "ready";
  const statuses = OUTCOMES.map((o) => ({ ...o, n: items.filter((x) => outcomeOf(x) === o.key).length })).filter((o) => o.n);
  const shown = only === "all" ? items : items.filter((x) => outcomeOf(x) === only);
  const text = (x: (typeof items)[number]) => `${dateTime(x.start)}, ${OUTCOME[outcomeOf(x)].label}, ${plural(x.userMsgs, "user message")}`;
  return (
    <section data-screen-id="conversation-workspace" data-ui-state={state} className={s.main} aria-label="Conversation workspace">
      <SectionCard
        title={c ? `Conversation ${c.id.slice(0, 8)}` : "Conversation"}
        action={
          <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
            {c && <DebuggerButton c={c} appearance="primary" />}
            <Button icon={<ArrowLeft16Regular />} onClick={onBack}>Back to {v.trail.at(-1)?.label ?? "agent view"}</Button>
          </span>
        }
      >
        <div className={s.ws}>
          {!v.agent ? (
            <EmptyState title="Pick an agent first">Choose an agent above to list its conversations.</EmptyState>
          ) : list.isError ? (
            <EmptyState title="Couldn't load conversations" action={<Button onClick={() => list.refetch()}>Retry</Button>}>Check your connection and try again.</EmptyState>
          ) : list.isLoading ? (
            <Skeleton aria-label="Loading conversations"><SkeletonItem style={{ height: 32 }} /></Skeleton>
          ) : !c ? (
            <EmptyState title={`No conversations between ${shortDate(v.period.since)} and ${shortDate(v.period.until)}`}>Analyze again with a longer period to see older ones.</EmptyState>
          ) : (
            <>
              {statuses.length > 1 && (
                <TabList size="small" appearance="subtle-circular" selectedValue={only} onTabSelect={(_, d) => setOnly(d.value as Outcome | "all")} aria-label="Show conversations">
                  <Tab value="all">All<span className={s.count}>{n0(items.length)}</span></Tab>
                  {statuses.map((o) => (
                    <Tab key={o.key} value={o.key} icon={<OutcomeDot outcome={o.key} />}>{o.label}<span className={s.count}>{n0(o.n)}</span></Tab>
                  ))}
                </TabList>
              )}
              <Field label="Conversation" className={s.wsPicker}>
                <Dropdown value={text(c)} selectedOptions={[c.id]} onOptionSelect={(_, d) => d.optionValue && onPick(d.optionValue)}>
                  {shown.map((x) => {
                    const o = outcomeOf(x);
                    return (
                      <Option key={x.id} value={x.id} text={text(x)}>
                        <span className={s.opt}>
                          <OutcomeDot outcome={o} />
                          <span className={s.optMain}>
                            <Text>{dateTime(x.start)}</Text>
                            <Caption1 className={s.muted}>{plural(x.userMsgs, "user message")}{x.failures.length ? `, ${x.failures[0].tool}: ${x.failures[0].error}` : ""}</Caption1>
                          </span>
                          <Badge size="small" appearance="tint" color={STATUS_COLOR[o]}>{OUTCOME[o].label}</Badge>
                        </span>
                      </Option>
                    );
                  })}
                </Dropdown>
              </Field>
              <ConversationDetail c={c} />
            </>
          )}
        </div>
      </SectionCard>
    </section>
  );
}
