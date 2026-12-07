import type { ReactNode } from "react";
import {
  Badge, Button, Caption1, Subtitle2, Text, Tooltip, makeStyles, tokens,
} from "@fluentui/react-components";
import { Bug16Regular, ErrorCircle16Filled } from "@fluentui/react-icons";
import type { ConversationDigest } from "../models/AgentAnalysis";
import { ERROR_COLOR, SLOW_COLOR, SLOW_MS } from "../lib/analysis";
import { dateTime, ms, n0, pctOf } from "../lib/format";
import { useDebuggerLink } from "../hooks/useAgentAnalysis";
import { useAnalysis } from "./useAnalysis";
import { Clipped, SignalBadges } from "./common";

const useStyles = makeStyles({
  body: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalL, paddingBottom: tokens.spacingVerticalL },
  stats: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: tokens.spacingVerticalM, margin: 0 },
  statLabel: { color: tokens.colorNeutralForeground3 },
  statValue: { margin: 0, fontWeight: tokens.fontWeightSemibold, fontVariantNumeric: "tabular-nums" },
  section: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  path: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" },
  turns: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  turn: {
    display: "flex", flexDirection: "column", gap: "4px", padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    borderLeft: `3px solid ${tokens.colorNeutralStroke2}`, overflowWrap: "anywhere",
  },
  step: {
    display: "grid", gridTemplateColumns: "12px minmax(0, 1fr) auto", alignItems: "center", gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} 0`, position: "relative",
  },
  dot: { width: "10px", height: "10px", borderRadius: "50%", border: `2px solid ${tokens.colorBrandStroke1}`, background: tokens.colorNeutralBackground1, boxSizing: "border-box", zIndex: 1 },
  line: { position: "absolute", left: "5px", top: 0, bottom: 0, width: "2px", background: tokens.colorNeutralStroke2 },
  stepName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  muted: { color: tokens.colorNeutralForeground3 },
  num: { fontVariantNumeric: "tabular-nums" },
  bars: { display: "flex", alignItems: "flex-end", gap: "3px", height: "64px" },
  bar: { flex: "1 1 0", minWidth: "3px", maxWidth: "18px", background: tokens.colorBrandBackground, borderRadius: "2px 2px 0 0",
    ":focus-visible": { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: "2px" } },
  axis: { display: "flex", justifyContent: "space-between" },
  failure: { display: "grid", gridTemplateColumns: "16px minmax(0, 1fr)", gap: tokens.spacingHorizontalS, alignItems: "start" },
  errRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: tokens.spacingHorizontalS, alignItems: "center" },
  errTrack: { gridColumn: "1 / -1", height: "4px", borderRadius: "2px", background: tokens.colorNeutralBackground5, overflow: "hidden" },
  link: {
    display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "center", gap: tokens.spacingHorizontalS, width: "100%",
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalXS}`, border: "none", background: "none", textAlign: "left", cursor: "pointer",
    font: "inherit", color: tokens.colorNeutralForeground1, borderRadius: tokens.borderRadiusMedium,
    ":hover": { background: tokens.colorNeutralBackground1Hover },
  },
  idRow: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS, marginBottom: tokens.spacingVerticalM },
  id: { fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground2, wordBreak: "break-all", userSelect: "all" },
});

function Stat({ label, children }: { label: string; children: ReactNode }) {
  const s = useStyles();
  return (
    <div style={{ display: "flex", flexDirection: "column-reverse" }}>
      <dt><Caption1 className={s.statLabel}>{label}</Caption1></dt>
      <dd className={s.statValue}>{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const s = useStyles();
  return <section className={s.section}><Subtitle2 as="h3">{title}</Subtitle2>{children}</section>;
}

export function ConversationDetail({ c }: { c: ConversationDigest }) {
  const s = useStyles();
  const maxReply = Math.max(1, ...c.replyMs);
  const steps = c.path.slice(0, 16);
  return (
    <div className={s.body}>
      <SignalBadges c={c} />
      <dl className={s.stats}>
        <Stat label="Started">{dateTime(c.start)}</Stat>
        <Stat label="User and bot messages">{c.userMsgs} and {c.botMsgs}</Stat>
        <Stat label="Duration">{c.durationSec != null ? ms(c.durationSec * 1000) : "–"}</Stat>
        {c.session?.type && <Stat label="Analytics session">{c.session.type}</Stat>}
        <Stat label="Events">{n0(c.events)}{c.noise ? ` (${pctOf(c.noise, c.events)}% empty)` : ""}</Stat>
      </dl>
      {(c.turns ?? []).length > 0 && (
        <Section title="Messages">
          <ol className={s.turns}>
            {c.turns.slice(0, 12).map((t, i) => (
              <li key={i} className={s.turn} style={t.noAnswer || t.failed || t.unrecognized ? { borderLeftColor: t.failed ? ERROR_COLOR : SLOW_COLOR } : undefined}>
                <Text weight="semibold">{t.text}</Text>
                {t.reply && <Caption1 className={s.muted}>{t.reply}</Caption1>}
                <span style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  {t.topic && <Badge size="small" appearance="outline" color="informative">{t.topic}</Badge>}
                  {t.noAnswer && <Badge size="small" appearance="tint" color="warning">Knowledge found nothing</Badge>}
                  {t.unrecognized && <Badge size="small" appearance="tint" color="warning">{t.unrecognized}</Badge>}
                  {t.failed && <Badge size="small" appearance="tint" color="danger">Failed</Badge>}
                  {t.ms != null && <Caption1 className={s.num}>{ms(t.ms)}</Caption1>}
                </span>
              </li>
            ))}
          </ol>
          {c.turns.length > 12 && <Caption1 className={s.muted}>{c.turns.length - 12} more in Agent Debugger</Caption1>}
        </Section>
      )}
      {steps.length > 0 && (
        <Section title="What ran">
          <ol className={s.path}>
            {steps.map((p, i) => (
              <li key={i} className={s.step}>
                {i < steps.length - 1 && <span className={s.line} style={{ top: "50%" }} aria-hidden />}
                <span className={s.dot} style={p.status === "failed" ? { borderColor: ERROR_COLOR, background: ERROR_COLOR } : p.status === "topic" ? { borderStyle: "dotted" } : undefined} aria-hidden />
                <Text className={s.stepName}>
                  <Clipped text={p.name}>{p.name}{p.status === "topic" && <Caption1 className={s.muted}> topic</Caption1>}</Clipped>
                </Text>
                <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                  {p.status === "failed" && <Badge size="small" color="danger" appearance="tint">Failed</Badge>}
                  <Caption1 className={s.num}>{p.ms != null ? ms(p.ms) : ""}</Caption1>
                </span>
              </li>
            ))}
          </ol>
          {c.path.length > 16 && <Caption1 className={s.muted}>{c.path.length - 16} more steps in the conversation view</Caption1>}
        </Section>
      )}
      {c.failures.length > 0 && (
        <Section title="Failures">
          {c.failures.map((f, i) => (
            <div key={i} className={s.failure}>
              <ErrorCircle16Filled color={ERROR_COLOR} aria-hidden style={{ marginTop: 2 }} />
              <span><Text weight="semibold">{f.tool}</Text><br /><Caption1 className={s.muted}>{f.message ? `${f.error}: ${f.message}` : f.error}</Caption1></span>
            </div>
          ))}
        </Section>
      )}
      {c.consentConnectors.length > 0 && (
        <Section title="Waited for consent">
          <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{c.consentConnectors.map((n) => <Badge key={n} color="warning" appearance="tint">{n}</Badge>)}</span>
        </Section>
      )}
      {c.replyMs.length > 0 && (
        <Section title={`Reply time per turn · longest ${ms(maxReply)}`}>
          <div className={s.bars} role="group" aria-label="Reply times per turn">
            {c.replyMs.map((r, i) => (
              <Tooltip key={i} content={`Turn ${i + 1}: ${ms(r)}`} relationship="description" withArrow positioning="above">
                <span className={s.bar} role="img" tabIndex={0} aria-label={`Turn ${i + 1}: ${ms(r)}`}
                  style={{ height: `${Math.max(4, (100 * r) / maxReply)}%`, background: r >= SLOW_MS ? SLOW_COLOR : undefined }} />
              </Tooltip>
            ))}
          </div>
          {c.replyMs.length > 1 && <div className={s.axis}><Caption1 className={s.muted}>Turn 1</Caption1><Caption1 className={s.muted}>Turn {c.replyMs.length}</Caption1></div>}
        </Section>
      )}
    </div>
  );
}

/** Opens the conversation in the Agent Debugger's conversation view. */
export function DebuggerButton({ c, appearance }: { c: ConversationDigest; appearance?: "primary" | "secondary" }) {
  const v = useAnalysis();
  const link = useDebuggerLink(v.environment, v.agent, c.transcriptName);
  if (!link.data) return null;
  return (
    <Button as="a" href={link.data} appearance={appearance} icon={<Bug16Regular />} title="Open this conversation in the Agent Debugger">
      Agent Debugger
    </Button>
  );
}
