import {
  Badge, Body1, Button, Caption1, Combobox, Link, MessageBar, MessageBarBody, MessageBarActions, MessageBarTitle, Option, ProgressBar,
  SearchBox, Skeleton, SkeletonItem, Spinner, Subtitle2, Text, Title2, Toolbar, Tooltip, makeStyles, tokens, type BadgeProps,
} from "@fluentui/react-components";
import { Bot20Regular, Bot24Regular, Bug20Regular, QuestionCircle20Regular, Search20Regular, Settings20Regular, Stop16Regular } from "@fluentui/react-icons";
import { useCallback, useMemo, useState } from "react";
import {
  expired, stale, stopAgentScan, busyText, useAgentIcons, useAgents, useAllEnvironments, useDebuggerLink, useEnvironmentProgress, useEnvironments, useLiveScans, useMissingCounts, useOthersRunning, useSavedAnalyses,
  type LiveScan,
} from "../hooks/useAgentAnalysis";
import { agentAnalysisService } from "../services/AgentAnalysisService";
import { ANALYSIS, type AgentSummary, type OtherRun, type SavedAnalysis } from "../models/AgentAnalysis";
import { ago, dateTime, plural } from "../lib/format";
import { defaultRange, rangeOf } from "../lib/navigation";
import { useAnalysis } from "./useAnalysis";
import { AnalyzeDialog } from "./AnalyzeDialog";
import { DataTable, type Column } from "./DataTable";
import { AGENTS_HREF, EmptyState } from "./common";
import { CONVERSATION_DEBUGGER_HREF } from "../../utils/deep-link";

type Kind = "running" | "failed" | "todo" | "failures" | "issues" | "clean" | "analyzed" | "expired";

interface Row extends AgentSummary {
  kind: Kind;
  live?: LiveScan;
  saved?: SavedAnalysis;
  failed?: number;
  issues?: number;
  /** Someone else's analysis of this agent that hasn't finished; until it does, no one else can start one. */
  busy?: OtherRun;
}

/** Most in need of attention first, like the mockup's Analysis sort. */
const RANK: Record<Kind, number> = { failures: 5, failed: 4.5, issues: 4, expired: 3.5, analyzed: 3, clean: 2, running: 1, todo: 0 };
const isDone = (r: Row) => r.kind !== "todo" && r.kind !== "running" && r.kind !== "failed" && r.kind !== "expired";

const useStyles = makeStyles({
  main: { display: "flex", flexDirection: "column", rowGap: tokens.spacingVerticalXXL, minWidth: 0 },
  header: { display: "flex", alignItems: "flex-start", columnGap: tokens.spacingHorizontalL, rowGap: tokens.spacingVerticalS, flexWrap: "wrap" },
  grow: { flex: "1 1 280px", minWidth: 0 },
  title: { margin: 0 },
  description: { color: tokens.colorNeutralForeground2, marginTop: tokens.spacingVerticalXS },
  section: { display: "flex", flexDirection: "column", rowGap: tokens.spacingVerticalM, minWidth: 0 },
  toolbar: { display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: tokens.spacingVerticalS, columnGap: tokens.spacingHorizontalM, padding: 0 },
  end: { marginLeft: "auto", display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalS },
  env: { width: "280px", maxWidth: "100%" },
  search: { width: "280px", maxWidth: "100%" },
  grid: { backgroundColor: tokens.colorNeutralBackground1, borderRadius: tokens.borderRadiusXLarge, boxShadow: tokens.shadow4,
    paddingLeft: tokens.spacingHorizontalL, paddingRight: tokens.spacingHorizontalL, paddingTop: tokens.spacingVerticalXS, paddingBottom: tokens.spacingVerticalM },
  name: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalM, minWidth: 0 },
  nameText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: tokens.colorNeutralForeground1 },
  status: { display: "flex", flexDirection: "column", alignItems: "flex-start", rowGap: tokens.spacingVerticalXXS, minWidth: 0, width: "100%" },
  cap: { color: tokens.colorNeutralForeground3 },
  brand: { color: tokens.colorBrandForeground1 },
  badgeLink: { display: "inline-flex", textDecoration: "none", ":hover": { textDecoration: "none", opacity: 0.85 } },
  actions: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalXL, whiteSpace: "nowrap" },
  first: { minWidth: "112px", display: "inline-flex" },
  icon: { width: "32px", height: "32px", borderRadius: tokens.borderRadiusMedium, flexShrink: 0, objectFit: "cover" },
  fallback: { width: "32px", height: "32px", borderRadius: tokens.borderRadiusMedium, flexShrink: 0, display: "grid", placeItems: "center",
    backgroundColor: tokens.colorBrandBackground, color: tokens.colorNeutralForegroundOnBrand },
});

/** The agent's own icon, else the default bot tile. */
export function AgentIcon({ icon, size = 32 }: { icon?: string; size?: number }) {
  const s = useStyles();
  if (icon) return <img className={s.icon} style={{ width: size, height: size }} src={`data:image/png;base64,${icon}`} alt="" />;
  return <span className={s.fallback} style={{ width: size, height: size }} aria-hidden>{size > 32 ? <Bot24Regular /> : <Bot20Regular />}</span>;
}

/** Agents with conversations in an environment and their last analysis (agents screen, Layout1). */
export function AgentsScreen() {
  const s = useStyles();
  const v = useAnalysis();
  const envs = useEnvironments();
  const allEnvs = useAllEnvironments();
  const progress = useEnvironmentProgress();
  const agents = useAgents(v.environment);
  const icons = useAgentIcons(v.environment, agents.isSuccess);
  const saved = useSavedAnalyses(v.environment);
  useMissingCounts(v.environment, saved.data, v.agent);
  const others = useOthersRunning(v.environment);
  const [query, setQuery] = useState("");
  const [envQuery, setEnvQuery] = useState("");
  // True once the user types, so clearing the box leaves it empty instead of restoring the selected name.
  const [envTyping, setEnvTyping] = useState(false);
  const [drawer, setDrawer] = useState<Row | null>(null);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const showDialog = useCallback((row: Row) => {
    setOpener(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setDrawer(row);
  }, []);

  const envList = envs.data ?? (progress.found.length ? progress.found : undefined);
  const envOptions = useMemo(() => {
    const q = envQuery.trim().toLowerCase();
    const all = envList ?? [];
    return q ? all.filter((e) => e.name.toLowerCase().includes(q) || e.url.includes(q)) : all;
  }, [envList, envQuery]);
  const envName = (envList ?? allEnvs.data)?.find((e) => e.id === v.environment)?.name ?? "";

  const items = useMemo(() => (agents.data?.items ?? []).filter((a) => a.records > 0), [agents.data]);
  const live = useLiveScans(v.environment);

  const rowOf = useCallback((a: AgentSummary): Row => {
    const l = live.get(a.agent), sv = saved.data?.get(a.agent);
    if (l?.status === "running" || (!l && sv?.status === "Running" && !stale(sv))) return { ...a, kind: "running", live: l, saved: sv };
    if (l?.status === "error") return { ...a, kind: "failed", live: l, saved: sv };
    // The open agent's results are in memory, so they're the freshest counts.
    if (a.agent === v.agent && v.all.length && l && (l.status === "done" || l.status === "limit")) {
      const { failed, issues } = v.counts;
      return { ...a, live: l, saved: sv, failed, issues: issues ?? undefined, kind: issues === null ? "analyzed" : failed ? "failures" : issues ? "issues" : "clean" };
    }
    if (sv && (sv.status === "Failed" || stale(sv))) return { ...a, kind: "failed", saved: sv };
    // Its conversations have been deleted: the saved counts no longer describe anything that can be opened.
    if (sv && expired(sv)) return { ...a, kind: "expired", saved: sv };
    // Counted with nothing long enough to count (issues unset): "Analyzed", not "No issues".
    if (sv && sv.failed !== undefined && sv.issues !== undefined) return { ...a, saved: sv, failed: sv.failed, issues: sv.issues, kind: sv.failed ? "failures" : sv.issues ? "issues" : "clean" };
    if (sv?.run || l) return { ...a, kind: "analyzed", live: l, saved: sv };
    return { ...a, kind: "todo" };
  }, [live, saved.data, v.agent, v.all, v.counts]);
  const rows: Row[] = useMemo(() => items.map((a): Row => ({ ...rowOf(a), busy: others.data?.get(a.agent) })), [items, rowOf, others.data]);
  const shown = rows;

  const open = useCallback((r: Row) => {
    const p = r.live?.period ?? (r.saved?.pending ? { since: r.saved.pending.from, until: r.saved.pending.to } : r.saved?.run ? { since: r.saved.from, until: r.saved.to } : null);
    if (p) v.openAnalysis(r.agent, rangeOf(p), r.saved);
    else showDialog(r);
  }, [v, showDialog]);
  const go = (r: Row) => (e: React.MouseEvent) => { e.preventDefault(); open(r); };

  const columns: Column<Row>[] = useMemo(() => [
    { key: "agent", label: "Agent", width: 340, sort: (r) => r.agent.toLowerCase(), render: (r) => (
      <span className={s.name}>
        <AgentIcon icon={r.icon ?? icons.data?.get(r.id)} />
        <Link className={s.nameText} appearance="subtle" href={AGENTS_HREF} onClick={go(r)}>{r.agent}</Link>
      </span>) },
    { key: "last", label: "Last active", width: 150, sort: (r) => (r.last ? Date.parse(r.last) : 0),
      render: (r) => (r.last ? <Tooltip content={dateTime(r.last)} relationship="description" withArrow><Text>{ago(r.last)}</Text></Tooltip> : <Text>{ago(r.last)}</Text>) },
    { key: "analysis", label: "Analysis", width: 280, sort: (r) => RANK[r.kind], render: (r) => <AnalysisCell row={r} onOpen={() => open(r)} /> },
    { key: "actions", label: "Actions", width: 330, render: (r) => (
      <span className={s.actions}>
        <span className={s.first}>
          {r.kind === "running" && r.saved && !r.saved.mine && !r.live
            ? <Tooltip content={busyText({ by: r.saved.by, since: r.saved.modifiedOn })} relationship="description" withArrow>
                <Link as="button" disabled disabledFocusable aria-label={`Analyze ${r.agent}`}>Analyze</Link>
              </Tooltip>
            : r.kind === "running"
            ? <Button size="small" icon={<Stop16Regular />} aria-label={`Stop analyzing ${r.agent}`} onClick={() => { void stopAgentScan(v.environment, r.agent).finally(() => saved.refetch()); }}>Stop</Button>
            : isDone(r)
              ? <Link href={AGENTS_HREF} onClick={go(r)} aria-label={`View analysis for ${r.agent}`}>View analysis</Link>
              : r.busy
                ? <Tooltip content={busyText(r.busy)} relationship="description" withArrow>
                    <Link as="button" disabled disabledFocusable aria-label={`Analyze ${r.agent}`}>{r.kind === "failed" ? "Try again" : "Analyze"}</Link>
                  </Tooltip>
                : <Link as="button" aria-label={`${r.kind === "failed" || r.kind === "expired" ? "Analyze again" : "Analyze"} ${r.agent}`} onClick={() => showDialog(r)}>{r.kind === "failed" ? "Try again" : r.kind === "expired" ? "Analyze again" : "Analyze"}</Link>}
        </span>
        <DebugLink environment={v.environment} agent={r.agent} />
      </span>) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [s, open, v.environment, icons.data]);

  const uiState = envs.isError && !v.environment ? "error" : !v.environment ? envs.isSuccess ? "empty" : "loading"
    : agents.isError || saved.isError ? "error" : agents.isPending || saved.isPending ? "loading" : !shown.length ? "empty" : "ready";

  return (
    <section data-screen-id="agents" data-ui-state={uiState} className={s.main} aria-label="Agent Debugger agents">
      <header className={s.header}>
        <div className={s.grow}>
          <Title2 as="h1" className={s.title} block>Agent Debugger</Title2>
          <Body1 className={s.description} block>See where every agent breaks, why, and how often across all its conversations, then debug any single conversation step by step.</Body1>
        </div>
        <Button as="a" href={CONVERSATION_DEBUGGER_HREF} appearance="secondary" icon={<Bug20Regular />}>Debug a conversation</Button>
        <Tooltip content="Setup" relationship="label">
          <Button appearance="subtle" icon={<Settings20Regular />} aria-label="Setup" onClick={() => v.setScreen("settings")} />
        </Tooltip>
        <Tooltip content="Agent Debugger documentation" relationship="label">
          <Button as="a" href="https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/blob/main/AGENT_DEBUGGER.md" target="_blank" rel="noopener noreferrer" appearance="subtle" icon={<QuestionCircle20Regular />} />
        </Tooltip>
      </header>

      <section className={s.section} aria-labelledby="agents-heading">
        <Toolbar aria-label="Agent filters" className={s.toolbar}>
          <Subtitle2 as="h2" id="agents-heading">Agents with conversations</Subtitle2>
          <div className={s.end}>
          {!progress.done && (
            <div role="status">
              <Spinner size="extra-tiny" labelPosition="after"
                label={envList ? `Checking access to more environments. ${plural(envList.length, "environment")} found so far.` : "Checking which environments you can access."} />
            </div>
          )}
          <Combobox className={s.env} aria-label="Environment"
            placeholder={envList ? `Search ${plural(envList.length, "environment")}${progress.done ? "" : ", checking more…"}` : "Checking environment access…"}
            value={envTyping ? envQuery : envName} selectedOptions={v.environment ? [v.environment] : []} disabled={!envList}
            onChange={(e) => { setEnvTyping(true); setEnvQuery(e.target.value); }} onBlur={() => { setEnvTyping(false); setEnvQuery(""); }} onFocus={(e) => { agentAnalysisService.checkAllEnvironments?.(); e.target.select(); }}
            // Fluent clears the selection (no optionValue) when the text is emptied; that isn't a pick, so keep typing.
            onOptionSelect={(_, d) => { if (!d.optionValue) return; setEnvTyping(false); setEnvQuery(""); if (d.optionValue && d.optionValue !== v.environment) v.setEnvironment(d.optionValue); }}
            listbox={{ style: { maxHeight: 360 } }}>
            {envOptions.map((e) => (
              <Option key={e.id} value={e.id} text={e.name}>
                <span>{e.name}{e.isCurrent && <Caption1 className={s.cap}> (current)</Caption1>}</span>
              </Option>
            ))}
            {!envOptions.length && <Option disabled value="" text="">No environment matches {envQuery}</Option>}
          </Combobox>
            <SearchBox className={s.search} aria-label="Search agents" placeholder="Search agents" value={query} onChange={(_, d) => setQuery(d.value)} />
          </div>
        </Toolbar>

        {envs.isError && (
          <MessageBar intent="error" layout="multiline">
            <MessageBarBody><MessageBarTitle>Your environments couldn't be listed.</MessageBarTitle>Check your connection and try again.</MessageBarBody>
            <MessageBarActions><Button onClick={() => void envs.refetch()}>Try again</Button></MessageBarActions>
          </MessageBar>
        )}
        {uiState === "loading" && (
          <div className={s.grid}>
            <Skeleton aria-label="Loading agents">
              {[0, 1, 2, 3, 4, 5].map((k) => (
                <div key={k} style={{ display: "grid", gridTemplateColumns: "32px 2fr 1fr 96px 2fr", gap: 16, alignItems: "center", padding: "16px 8px" }}>
                  <SkeletonItem shape="square" size={32} /><SkeletonItem /><SkeletonItem /><SkeletonItem /><SkeletonItem />
                </div>
              ))}
            </Skeleton>
          </div>
        )}
        {uiState === "error" && v.environment && (
          <MessageBar intent="error" layout="multiline" aria-live="assertive">
            <MessageBarBody>
              <MessageBarTitle>{saved.isError ? "Couldn't load saved analyses." : `Couldn't load conversations in ${envName || "this environment"}.`}</MessageBarTitle>
              Check your connection and try again. If access is denied, ask an admin to check your permissions.
            </MessageBarBody>
            <MessageBarActions><Button onClick={() => { void agents.refetch(); void saved.refetch(); }}>Try again</Button></MessageBarActions>
          </MessageBar>
        )}
        {uiState === "empty" && (
          <div className={s.grid}>
            <EmptyState icon={<Bot20Regular />} title="No agents with conversations here">Transcripts appear after people chat with a published agent. Pick another environment.</EmptyState>
          </div>
        )}
        {uiState === "ready" && (
          <div className={s.grid}>
            <DataTable items={shown} columns={columns} getRowId={(r) => r.agent} ariaLabel={`Agents with conversations in ${envName}`} noun="Agent"
              query={query} searchText={(r) => r.agent} defaultSort={{ key: "analysis", direction: "descending" }}
              empty={<EmptyState icon={<Search20Regular />} title={`No agents match ${query}`}
                action={<Button appearance="primary" onClick={() => setQuery("")}>Clear search</Button>}>Check the spelling, or clear the search.</EmptyState>} />
          </div>
        )}
      </section>

      <AnalyzeDialog open={!!drawer} environment={v.environment} agent={drawer?.agent ?? null} again={!!drawer && drawer.kind !== "todo"}
        restoreFocusTo={opener}
        defaultRange={drawer?.live?.period ? rangeOf(drawer.live.period) : defaultRange()} onClose={() => setDrawer(null)}
        onAnalyze={(range) => { const a = drawer!.agent; setDrawer(null); v.analyze(a, range); }} />
    </section>
  );
}

const tone = (k: Kind): BadgeProps["color"] => (k === "failures" ? "danger" : k === "issues" || k === "failed" ? "warning" : k === "clean" ? "success" : "informative");

function AnalysisCell({ row: r, onOpen }: { row: Row; onOpen: () => void }) {
  const s = useStyles();
  if (r.busy && (r.kind === "todo" || r.kind === "failed"))
    return <Tooltip content={busyText(r.busy)} relationship="description" withArrow><Badge appearance="tint" shape="rounded" color="informative">Being analyzed</Badge></Tooltip>;
  if (r.kind === "running") {
    const p = r.live?.progress;
    const pct = p && p.planned ? Math.round((100 * p.read) / p.planned) : null;
    return (
      <span className={s.status}>
        <Caption1 className={s.brand}>Analyzing…{pct !== null ? ` ${pct}%` : ""}{r.saved && !r.saved.mine && !r.live ? ` (${r.saved.by})` : ""}</Caption1>
        <ProgressBar value={pct !== null ? pct / 100 : undefined} thickness="medium" aria-label={`Analyzing ${r.agent}`} />
      </span>
    );
  }
  if (r.kind === "todo") return <Badge appearance="tint" shape="rounded" color="informative">Not analyzed</Badge>;
  if (r.kind === "expired")
    return (
      <span className={s.status}>
        <Badge appearance="tint" shape="rounded" color="warning">Expired</Badge>
        <Caption1 className={s.cap}>{`Analyzed ${dateTime(r.saved!.savedOn)}; results are kept ${ANALYSIS.keepDays} days`}</Caption1>
      </span>
    );
  if (r.kind === "failed") {
    const why = r.live?.status === "error" || r.saved?.status === "Failed" ? "It stopped with an error" : "It was interrupted";
    return (
      <span className={s.status}>
        <Badge appearance="tint" shape="rounded" color="warning">Didn't finish</Badge>
        <Caption1 className={s.cap}>{why}{r.saved?.run ? ", previous results kept" : ""}</Caption1>
      </span>
    );
  }
  const head = r.kind === "failures" ? plural(r.failed ?? 0, "failure") : r.kind === "issues" ? plural(r.issues ?? 0, "issue") : r.kind === "clean" ? "No issues" : "Analyzed";
  const when = r.saved?.savedOn ? `Analyzed ${dateTime(r.saved.savedOn)}${r.saved.mine ? "" : ` by ${r.saved.by}`}` : "";
  // Counted, but no production conversation was long enough to count (for example, only test pane chats).
  const note = r.kind === "analyzed" && r.saved?.failed !== undefined ? "No production conversations to count" : "";
  const link = (
    <Link href={AGENTS_HREF} onClick={(e) => { e.preventDefault(); onOpen(); }} aria-label={`${head}, view analysis for ${r.agent}`} className={s.badgeLink}>
      <Badge appearance="tint" shape="rounded" color={tone(r.kind)}>{head}</Badge>
    </Link>
  );
  return when || note ? <Tooltip content={[when, note].filter(Boolean).join(". ")} relationship="description" withArrow>{link}</Tooltip> : link;
}

/** Opens the agent in the Agent Debugger's conversation view. */
function DebugLink({ environment, agent }: { environment: string; agent: string }) {
  const link = useDebuggerLink(environment, agent);
  if (!link.data) return null;
  return <Link href={link.data} aria-label={`Open ${agent} in the Agent Debugger`}>Debug</Link>;
}
