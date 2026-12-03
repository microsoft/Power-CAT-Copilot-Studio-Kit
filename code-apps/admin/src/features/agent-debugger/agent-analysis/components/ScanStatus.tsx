import { useEffect, useState } from "react";
import {
  Button, MessageBar, MessageBarActions, MessageBarBody, MessageBarTitle, ProgressBar, Spinner, Tooltip, makeStyles, mergeClasses, tokens,
} from "@fluentui/react-components";
import { ArrowClockwise16Regular, History16Regular, Play16Filled, Stop16Regular } from "@fluentui/react-icons";
import { ANALYSIS, type ScanProgress } from "../models/AgentAnalysis";
import { n0, plural, shortDate } from "../lib/format";
import { busyText, expired, useFlowOff, useOthersRunning, useRunFailures } from "../hooks/useAgentAnalysis";
import { useAnalysis } from "./AnalysisContext";

const useStyles = makeStyles({
  meta: { color: tokens.colorNeutralForeground3, fontVariantNumeric: "tabular-nums" },
  card: {
    display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXL}`,
    backgroundColor: tokens.colorNeutralBackground1, borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow4,
  },
  head: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM },
  text: { display: "flex", flexDirection: "column", gap: "2px", flex: 1, minWidth: 0 },
  title: { fontSize: tokens.fontSizeBase400, fontWeight: tokens.fontWeightSemibold, lineHeight: tokens.lineHeightBase400 },
  pct: {
    fontSize: tokens.fontSizeHero700, lineHeight: tokens.lineHeightHero700, fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorBrandForeground1, fontVariantNumeric: "tabular-nums", minWidth: "3.5ch", textAlign: "right",
  },
  bar: { width: "100%", height: "8px", backgroundColor: tokens.colorNeutralBackground5 },
  barTrack: { borderRadius: tokens.borderRadiusCircular },
  barFill: { height: "100%", borderRadius: tokens.borderRadiusCircular },
  reasons: { margin: `${tokens.spacingVerticalXS} 0 0`, paddingLeft: tokens.spacingHorizontalL },
});

/** Reasons listed when a run couldn't analyze some conversations; the rest are counted. */
const MAX_REASONS = 5;

/** How long the "couldn't be analyzed" banner stays before it hides itself. */
const WARNING_MS = 10_000;
/** Published runs whose banner has hidden itself this session, so it doesn't come back on every screen. */
const warned = new Set<string>();

/** "312 of 812 conversations analyzed" */
function progressLine(p: ScanProgress | null): string {
  if (!p) return "Starting";
  if (!p.planned) return p.read ? `${plural(p.read, "conversation")} analyzed` : "Finding conversations";
  return `${n0(Math.min(p.read, p.planned))} of ${plural(p.planned, "conversation")} analyzed`;
}

function ProgressCard({ title, p, onStop }: { title: React.ReactNode; p: ScanProgress | null; onStop?: () => void }) {
  const s = useStyles();
  const value = p?.planned ? Math.min(p.read / p.planned, 1) : undefined;
  return (
    <section className={s.card} aria-live="polite" aria-label={typeof title === "string" ? title : undefined}>
      <div className={s.head}>
        {value === undefined && <Spinner size="tiny" />}
        <div className={s.text}>
          <span className={s.title}>{title}</span>
          <span className={s.meta}>{progressLine(p)}. You can leave this page; the analysis keeps going.</span>
        </div>
        {value !== undefined && <span className={s.pct}>{Math.floor(value * 100)}%</span>}
        {onStop && <Button icon={<Stop16Regular />} onClick={onStop}>Stop</Button>}
      </div>
      <ProgressBar className={mergeClasses(s.bar, s.barTrack)} bar={{ className: s.barFill }} thickness="large" value={value} aria-label="Progress" />
    </section>
  );
}

export function ScanStatus() {
  const s = useStyles();
  const v = useAnalysis();
  const flowOff = useFlowOff();
  const busy = useOthersRunning(v.scan.canAnalyzeOlder ? v.environment : "").data?.get(v.agent ?? "");
  const published = v.scan.analysis?.status === "Succeeded" ? v.scan.analysis : null;
  const reasons = useRunFailures(published).data ?? [];
  // The banner about conversations that couldn't be analyzed shows for WARNING_MS, once per published run. The time
  // counts from when it's on screen: not while the results are still loading.
  const warnKey = published && (published.notAnalyzed > 0 || published.message) ? `${published.id}|${published.run}|${published.savedOn}` : null;
  const onScreen = !!warnKey && (v.scan.status === "done" || v.scan.status === "limit");
  const [, hide] = useState(0);
  useEffect(() => {
    if (!onScreen || !warnKey || warned.has(warnKey)) return;
    const t = setTimeout(() => { warned.add(warnKey); hide((n) => n + 1); }, WARNING_MS);
    return () => clearTimeout(t);
  }, [warnKey, onScreen]);
  const { status, progress } = v.scan;
  if (status === "idle" || status === "loading") return null;

  if (status === "error")
    return (
      <MessageBar intent="error">
        <MessageBarBody>
          <MessageBarTitle>The analysis couldn't finish</MessageBarTitle>
          {v.scan.error?.message ?? "It stopped unexpectedly."}{v.all.length > 0 && " These are the results of the last analysis."}
        </MessageBarBody>
        <MessageBarActions><Button icon={<ArrowClockwise16Regular />} disabled={flowOff} onClick={v.scan.retry}>Try again</Button></MessageBarActions>
      </MessageBar>
    );

  if (status === "running") {
    // A teammate's run shows its progress too; only whoever started it can stop it. Until the first refresh after you
    // press Analyze, the analysis held is the last published one, not yet your running one.
    const a = v.scan.analysis;
    const theirs = a && !a.mine && a.status === "Running";
    return <ProgressCard title={theirs ? `${a.by} is analyzing ${v.agent}` : `Analyzing ${v.agent}`} p={progress} onStop={theirs ? undefined : v.scan.stop} />;
  }

  const n = v.all.length;
  const hidden = n - v.visible.length;
  const notShown = [
    v.skipped.short ? plural(v.skipped.short, "short chat") : "",
    v.skipped.test ? plural(v.skipped.test, "test chat") : "",
    v.hideGreeting && hidden ? plural(hidden, "greeting-only chat") : "",
  ].filter(Boolean);
  const tail = notShown.length ? `Not shown: ${notShown.join(", ")}.` : "";
  const greetingCount = v.all.filter((c) => !c.userMsgs).length;
  const greetingToggle = greetingCount > 0 && (
    <Button size="small" onClick={() => v.setHideGreeting(!v.hideGreeting)}>
      {v.hideGreeting ? "Show greeting-only" : "Hide greeting-only"}
    </Button>
  );

  if (status === "paused")
    return (
      <MessageBar intent="warning" layout="multiline">
        <MessageBarBody>
          <MessageBarTitle>Analysis stopped</MessageBarTitle>
          {n ? "These are the results of the last analysis. " : ""}{tail}
        </MessageBarBody>
        <MessageBarActions>{greetingToggle}<Button appearance="primary" icon={<Play16Filled />} disabled={flowOff} onClick={v.scan.retry}>Analyze again</Button></MessageBarActions>
      </MessageBar>
    );

  // Conversations the published run couldn't analyze: how many, why (the 5 most common reasons), and any batch that failed outright.
  const notAnalyzed = published?.notAnalyzed ?? 0;
  const shownReasons = reasons.slice(0, MAX_REASONS);
  const moreReasons = reasons.length - shownReasons.length;
  const warning = published && warnKey && !warned.has(warnKey) && (notAnalyzed > 0 || published.message) ? (
    <MessageBar intent="warning" layout="multiline">
      <MessageBarBody>
        <MessageBarTitle>{notAnalyzed ? `${plural(notAnalyzed, "conversation")} couldn't be analyzed` : "Some conversations weren't analyzed"}</MessageBarTitle>
        {shownReasons.length > 0 && (
          <ul className={s.reasons}>
            {shownReasons.map(([why, count]) => <li key={why}>{why.replace(/\.$/, "")} ({n0(count)})</li>)}
            {moreReasons > 0 && <li>{plural(moreReasons, "other reason")}</li>}
          </ul>
        )}
        {published.message ? ` ${published.message}` : ""}
      </MessageBarBody>
    </MessageBar>
  ) : null;
  const main = finished();
  return warning || main ? <>{warning}{main}</> : null;

  function finished() {
    // Older than results are kept: some or all of its conversations have been deleted.
    if (expired(v.scan.analysis))
      return (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>
            <MessageBarTitle>These results have expired</MessageBarTitle>
            {`Analyzed ${shortDate(v.scan.analysis!.savedOn)}. Results are kept for ${ANALYSIS.keepDays} days, so conversations may be missing. Analyze the agent again for current results.`}
          </MessageBarBody>
        </MessageBar>
      );
    // The period had more conversations than one run covers: the newest are analyzed, older ones can be added.
    if (v.scan.canAnalyzeOlder) {
      const a = v.scan.analysis!;
      const older = (
        <Button appearance="primary" icon={<History16Regular />} disabled={flowOff || !!busy} onClick={v.scan.analyzeOlder}>
          Analyze next {n0(ANALYSIS.maxConversations)}
        </Button>
      );
      return (
        <MessageBar intent="info" politeness="polite" layout="singleline">
          <MessageBarBody>
            <MessageBarTitle>{shortDate(a.olderBefore!)} to {shortDate(a.to)} analyzed</MessageBarTitle>
            {shortDate(a.from)} to {shortDate(a.olderBefore!)} isn't analyzed yet.
          </MessageBarBody>
          <MessageBarActions>
            {greetingToggle}
            {busy ? <Tooltip content={busyText(busy)} relationship="description" withArrow>{older}</Tooltip> : older}
          </MessageBarActions>
        </MessageBar>
      );
    }

    // A finished analysis needs no banner unless there's a choice to make.
    if (!greetingToggle) return null;
    // A status that stays while it holds (it carries the greeting-only filter), so it has no dismiss button; announced
    // politely. The Conversations card says what's left out, so this only gives the total.
    return (
      <MessageBar intent="success" politeness="polite">
        <MessageBarBody>
          <MessageBarTitle>{status === "limit" ? "" : "All "}{plural(v.scan.conversations.length, "conversation")} analyzed</MessageBarTitle>
        </MessageBarBody>
        <MessageBarActions>{greetingToggle}</MessageBarActions>
      </MessageBar>
    );
  }
}
