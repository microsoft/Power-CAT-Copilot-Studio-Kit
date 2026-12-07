// Setup: the Dataverse connection reference and the Analyze agent flow an analysis needs in the app's own environment.
// Laid out like the Kit's Power Shield setup: collapsible sections, one card each, a row per item.
import { useMemo, useState, type ReactNode } from "react";
import {
  Breadcrumb, BreadcrumbDivider, BreadcrumbItem, Button, Card, Dropdown, InfoLabel, Link, MessageBar, MessageBarActions, MessageBarBody,
  MessageBarTitle, Option, Spinner, Switch, Text, Title2, Tooltip, makeStyles, mergeClasses, tokens, useId,
} from "@fluentui/react-components";
import {
  Add20Regular, ArrowClockwise20Regular, ChevronDown20Regular, ChevronRight20Regular, CloudFlow20Regular, Open16Regular,
  PlugConnected20Regular, Warning20Regular,
} from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { agentKeys, useAvailableConnections, useSetupStatus } from "../hooks/useAgentAnalysis";
import { agentAnalysisService } from "../services/AgentAnalysisService";
import type { SetupStatus } from "../models/AgentAnalysis";
import { AGENTS_HREF, CrumbButton } from "./common";

const useStyles = makeStyles({
  main: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  crumbs: { marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})` },
  title: { margin: 0 },
  section: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  sectionHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: tokens.spacingHorizontalM, minHeight: "32px" },
  sectionToggle: {
    display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, cursor: "pointer", userSelect: "none",
    borderRadius: tokens.borderRadiusMedium, border: "none", backgroundColor: "transparent", color: "inherit", fontFamily: "inherit", padding: 0,
    "@media (pointer: coarse)": { minHeight: "44px" },
    ":focus-visible": { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: "2px" },
  },
  chevron: { fontSize: "16px", color: tokens.colorNeutralForeground2 },
  sectionIcon: { fontSize: "20px", color: tokens.colorBrandForeground1 },
  sectionLabel: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, margin: 0, minWidth: 0 },
  infoIcon: { display: "inline-flex", alignItems: "center", color: tokens.colorNeutralForeground3 },
  card: { padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalL}` },
  row: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM, padding: `${tokens.spacingVerticalS} 0`, flexWrap: "wrap" },
  rowInfo: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXXS, flex: "1 1 250px", minWidth: "200px" },
  rowName: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  muted: { color: tokens.colorNeutralForeground3 },
  rowActions: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, flexWrap: "wrap", maxWidth: "100%", minWidth: 0 },
  dropdown: { width: "360px", maxWidth: "100%", minWidth: 0 },
  // "New connection" leads the list, set apart like the Power Apps connection picker. Fluent's check mark slot is hidden
  // since it is an action, never the selection.
  newOption: {
    color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold, borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: 0, "& .fui-Option__checkIcon": { display: "none" },
  },
  newLabel: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  statusIcon: { fontSize: "20px", display: "inline-flex" },
  warn: { color: tokens.colorPaletteDarkOrangeForeground1 },
  spinner: { display: "flex", justifyContent: "center", padding: tokens.spacingVerticalXXL },
});

const FLOW = "https://make.powerautomate.com/environments";
/** The dropdown option that creates a connection instead of picking one. */
const NEW = "__new";
/** The maker portal page that creates a connection for this connector, like the Kit's Power Shield setup. */
const newConnectionUrl = (env: string, connectorId: string) =>
  `https://make.powerapps.com/environments/${encodeURIComponent(env)}/connections/available?apiName=${encodeURIComponent(connectorId.split("/").pop() ?? connectorId)}`;
const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const s = useStyles();
  const status = useSetupStatus();
  const client = useQueryClient();
  const d = status.data;
  const refresh = () => Promise.all([
    client.invalidateQueries({ queryKey: [...agentKeys.all, "setup-status"] }),
    client.invalidateQueries({ queryKey: [...agentKeys.all, "connections"] }),
  ]);
  const back = (e: React.MouseEvent) => { e.preventDefault(); onBack(); };
  const uiState = status.isLoading ? "loading" : status.isError ? "error" : "ready";

  return (
    <section className={s.main} data-screen-id="settings" data-ui-state={uiState} aria-label="Agent Debugger setup">
      <Breadcrumb aria-label="Breadcrumb" className={s.crumbs}>
        <BreadcrumbItem><CrumbButton href={AGENTS_HREF} onClick={back}>Agent Debugger</CrumbButton></BreadcrumbItem>
        <BreadcrumbDivider />
        <BreadcrumbItem><CrumbButton current>Setup</CrumbButton></BreadcrumbItem>
      </Breadcrumb>
      <Title2 as="h1" className={s.title}>Setup</Title2>

      {status.isError && (
        <MessageBar intent="error" layout="multiline">
          <MessageBarBody><MessageBarTitle>Couldn't read the setup.</MessageBarTitle>{status.error.message}</MessageBarBody>
          <MessageBarActions><Button disabled={status.isFetching} onClick={() => void refresh()}>Try again</Button></MessageBarActions>
        </MessageBar>
      )}

      {!status.isError && <>
      <Section icon={<PlugConnected20Regular className={s.sectionIcon} />} title="Connection References"
        info="Analyses run as this connection's account. It needs to read transcripts and save results."
        action={<Button appearance="subtle" icon={<ArrowClockwise20Regular />} onClick={() => void refresh()} disabled={status.isFetching}>Refresh</Button>}>
        <Card className={s.card}>
          {status.isLoading ? <div className={s.spinner}><Spinner size="medium" label="Loading connection references..." /></div>
            : !d?.connectionReference ? <NotInstalled what="Copilot Studio Kit - Dataverse connection reference" />
            : <ConnectionReferenceRow d={d} />}
        </Card>
      </Section>

      <Section icon={<CloudFlow20Regular className={s.sectionIcon} />} title="Cloud Flows"
        info="Runs each analysis on the server. While it's off, analyses don't finish.">

        <Card className={s.card}>
          {status.isLoading ? <div className={s.spinner}><Spinner size="medium" label="Loading cloud flows..." /></div>
            : !d?.flow ? <NotInstalled what="Analyze agent flow" />
            : <FlowRow d={d} />}
        </Card>
      </Section></>}
    </section>
  );
}

function Section(props: { icon: ReactNode; title: string; info?: string; action?: ReactNode; children: ReactNode }) {
  const s = useStyles();
  const [open, setOpen] = useState(true);
  const panelId = useId("setup-section");
  const toggle = () => setOpen((v) => !v);
  return (
    <section className={s.section} aria-label={props.title}>
      <div className={s.sectionHeader}>
        <h2 className={s.sectionLabel}>
          <button type="button" className={s.sectionToggle} aria-expanded={open} aria-controls={panelId} onClick={toggle}>
            {open ? <ChevronDown20Regular className={s.chevron} /> : <ChevronRight20Regular className={s.chevron} />}
            {props.icon}
            <Text size={400} weight="semibold">{props.title}</Text>
          </button>
          {props.info && <InfoLabel info={props.info} infoButton={{ "aria-label": `About ${props.title}` }} />}
        </h2>
        {open && props.action}
      </div>
      <div id={panelId} hidden={!open}>{open && props.children}</div>
    </section>
  );
}

function NotInstalled({ what }: { what: string }) {
  return (
    <MessageBar intent="warning" layout="multiline">
      <MessageBarBody><MessageBarTitle>Not installed</MessageBarTitle>The {what} isn't in this environment. Install or update the Copilot Studio Kit.</MessageBarBody>
    </MessageBar>
  );
}

/** Dataverse stores a connection id in several forms; the last 32 hex characters identify it. */
function connectionKey(id: string | null | undefined): string | null {
  const hex = (id ?? "").toLowerCase().replace(/[^0-9a-f]/g, "");
  return hex.length >= 32 ? hex.slice(-32) : null;
}

function ConnectionReferenceRow({ d }: { d: SetupStatus }) {
  const s = useStyles();
  const client = useQueryClient();
  const ref = d.connectionReference!;
  const available = useAvailableConnections(ref.connectorId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connections = useMemo(() => available.data ?? [], [available.data]);
  const current = useMemo(() => connections.find((c) => connectionKey(c.name) === connectionKey(ref.connectionId)), [connections, ref.connectionId]);
  const hiddenMapping = !!ref.connectionId && !current && available.isSuccess;

  const pick = async (name: string | undefined) => {
    if (!name || connectionKey(name) === connectionKey(ref.connectionId)) return;
    setSaving(true); setError(null);
    try {
      await agentAnalysisService.setConnection(ref.id, name);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      await client.invalidateQueries({ queryKey: [...agentKeys.all, "setup-status"] });
      setSaving(false);
    }
  };

  const icon = saving ? <Spinner size="tiny" aria-label="Saving the connection" />
    : error ? <Tooltip content={`Couldn't save: ${error} Select a connection again to retry.`} relationship="label" withArrow>
        <Warning20Regular className={mergeClasses(s.statusIcon, s.warn)} aria-label="Saving failed" /></Tooltip>
    : null;

  return (
    <>
      <div className={s.row}>
        <div className={s.rowInfo}>
          <Text weight="semibold">{ref.displayName}</Text>
          <Text size={200} className={s.muted}>{ref.logicalName}</Text>
        </div>
        <div className={s.rowActions}>
          <Dropdown className={s.dropdown} aria-label={`Connection for ${ref.displayName}`}
            placeholder={hiddenMapping ? "Already set up" : available.isLoading ? "Loading connections..." : "Select a connection"}
            value={current?.displayName ?? ""}
            selectedOptions={current ? [current.name] : []}
            disabled={available.isLoading || saving}
            onOptionSelect={(_, o) => {
              // Opens the maker portal; coming back to this tab reloads the list, so the new connection shows up.
              if (o.optionValue === NEW) window.open(newConnectionUrl(d.environmentId, ref.connectorId), "_blank", "noopener");
              else void pick(o.optionValue);
            }}>
            <Option value={NEW} text="New connection" className={s.newOption}>
              <span className={s.newLabel}><Add20Regular />New connection</span>
            </Option>
            {connections.length === 0
              ? <Option value="" disabled>{available.isLoading ? "Loading..." : "No connections available"}</Option>
              : connections.map((c) => {
                const label = c.createdTime ? `${c.displayName} (${date(c.createdTime)})` : c.displayName;
                return (
                  <Option key={c.name} value={c.name} text={label}>
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      <Text size={200}>{label}</Text>
                      <Text size={100} className={s.muted}>{[c.status, c.createdBy].filter(Boolean).join(", ")}</Text>
                    </div>
                  </Option>
                );
              })}
          </Dropdown>
          {icon}
        </div>
      </div>
      {available.isError && (
        <MessageBar intent="error" layout="multiline"><MessageBarBody><MessageBarTitle>Couldn't load your connections.</MessageBarTitle>{available.error.message}</MessageBarBody></MessageBar>
      )}
    </>
  );
}

function FlowRow({ d }: { d: SetupStatus }) {
  const s = useStyles();
  const client = useQueryClient();
  const flow = d.flow!;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connected = !!d.connectionReference?.connectionId;

  const toggle = async (on: boolean) => {
    setBusy(true); setError(null);
    try {
      await agentAnalysisService.setFlowOn(on);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      await client.invalidateQueries({ queryKey: [...agentKeys.all, "setup-status"] });
      setBusy(false);
    }
  };

  return (
    <>
      <div className={s.row}>
        <div className={s.rowInfo}>
          <div className={s.rowName}>
            <Text weight="semibold">{flow.name}</Text>
            <Tooltip content="Open in Power Automate to see its run history" relationship="label" withArrow>
              <Link className={s.infoIcon} href={flow.flowId ? `${FLOW}/${d.environmentId}/flows/${flow.flowId}/details` : `${FLOW}/${d.environmentId}/flows`}
                target="_blank" rel="noreferrer" aria-label="Open the flow in Power Automate"><Open16Regular /></Link>
            </Tooltip>
          </div>
        </div>
        <Switch checked={flow.on} disabled={busy || (!flow.on && !connected)} aria-label={`${flow.name} on`}
          label={busy ? (flow.on ? "Turning off..." : "Turning on...") : flow.on ? "On" : "Off"}
          onChange={(_, e) => { void toggle(e.checked); }} />
      </div>
      {!flow.on && !connected && (
        <MessageBar intent="warning" layout="multiline"><MessageBarBody>Select a connection above before turning on the flow.</MessageBarBody></MessageBar>
      )}
      {error && (
        <MessageBar intent="error" layout="multiline"><MessageBarBody><MessageBarTitle>Couldn't change the flow.</MessageBarTitle>{error}</MessageBarBody></MessageBar>
      )}
    </>
  );
}
