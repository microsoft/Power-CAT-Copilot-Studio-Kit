import { useEffect, useRef, useState, type MutableRefObject } from "react";
import {
  Button,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
  DrawerHeaderTitle,
  Field,
  InfoLabel,
  Input,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  OverlayDrawer,
  Radio,
  RadioGroup,
  Spinner,
  Tooltip,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { Dismiss24Regular } from "@fluentui/react-icons";
import type { AgentConfigurationDetails, NewAgentConfigurationInput, ResponseTimeAgent, SecretLocation } from "../models/types";
import { useAgentConfiguration, useCreateAgentConfiguration, useTestAgentConfigurationInput, useUpdateAgentConfiguration } from "../hooks/useResponseTime";
import { useConnectionTested } from "../hooks/useConnectionTested";
import { useKeepNavInPlace } from "../hooks/useKeepNavInPlace";
import { NARROW_QUERY, useMediaQuery } from "../hooks/useMediaQuery";
import { agentConfigurationDefaults, validateAgentConfiguration, withAgentDefaults } from "../utils/agentConfigurationForm";
import type { AgentConfigurationField } from "../utils/agentConfigurationForm";
import { ConfirmDialog, ErrorDetails } from "./shared";
import { ConnectionTestFailure, TestConnectionButton, TestConnectionStatus } from "./TestConnection";
import type { ConnectionTestError, ConnectionTestState } from "./TestConnection";

const useStyles = makeStyles({
  // Drawer.md: 360–480 px standard width on desktop; footer buttons 12 px apart.
  drawer: { width: "480px" },
  // The body scrolls; its children keep their height (else a long error message shrinks and overlaps the fields).
  body: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, paddingBottom: tokens.spacingVerticalL, "& > *": { flexShrink: 0 } },
  // Right-aligned Test connection and Save, with "Test connection succeeded" under them on the right.
  footer: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: tokens.spacingVerticalXS },
  footerButtons: { display: "flex", justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", gap: tokens.spacingHorizontalM },
  messageBody: { minWidth: 0, overflowWrap: "anywhere" },
  // No reveal (eye) button in the secret: Edge adds one to password inputs.
  secret: { "& input::-ms-reveal": { display: "none" } },
});

/** The fields Test connection uses: the Application Insights details, and the name and agent it checks aren't taken. */
const TESTED_FIELDS: AgentConfigurationField[] = ["name", "agentId", "dataverseUrl", "applicationId", "tenantId", "clientId", "secret", "environmentVariable"];
/** Shown in the secret field while it keeps the saved secret (as Dataverse masks a secured value). */
const SAVED_SECRET_MASK = "••••••••••••••••••••••••••••••••";

/** The values Test connection depends on; another value needs a new test. */
const testSignature = (v: NewAgentConfigurationInput) =>
  JSON.stringify([v.name.trim(), v.agentId.trim().toLowerCase(), v.dataverseUrl.trim().replace(/\/+$/, "").toLowerCase(),
    v.applicationId.trim(), v.tenantId.trim(), v.clientId.trim(), v.secretLocation, v.secret ?? "", (v.environmentVariable ?? "").trim()]);

/** What each field is, in its label's info icon (as Agent Insights Hub's Add Agent Configuration). */
const FIELD_INFO = {
  name: "A display name for this configuration. It must be unique; the agent's name is recommended.",
  agentName: "The name of the Copilot Studio agent as registered in its environment.",
  agentId: "The unique identifier (GUID) of the Copilot Studio agent (its botid). In Copilot Studio: Settings > Session Info.",
  dataverseUrl: "The base URL of the Dataverse environment the agent is in, for example https://contoso.crm.dynamics.com.",
  applicationId: "The Application ID of the Azure Application Insights resource the agent logs to. In the Azure portal: Application Insights > API Access.",
  tenantId: "The Microsoft Entra tenant ID of the app registration used to read Application Insights. In the Azure portal: Microsoft Entra ID > Overview.",
  clientId: "The client ID of the Microsoft Entra app registration with read access to the Application Insights resource.",
  secretLocation: "Where the client secret is stored. A secret entered here is saved in Dataverse; Key Vault can't be chosen here.",
  secret: "The client secret of the app registration, used to read Application Insights.",
  environmentVariable: "The schema name of the environment variable that references the secret in Key Vault.",
} as const;

/** A Field label with an info icon (Fluent's Field + InfoLabel pattern; the input keeps its name). */
const infoLabel = (text: string, info: string) => ({
  children: (_: unknown, props: Record<string, unknown>) => (
    <InfoLabel {...props} info={info} infoButton={{ "aria-label": `About ${text}` }}>{text}</InfoLabel>
  ),
});

interface AgentConfigurationDrawerProps {
  agent: ResponseTimeAgent;
  open: boolean;
  /** Update agent configuration: the id of the agent's existing configuration (in this Kit). */
  existingId?: string;
  onClose: () => void;
  /** After the configuration is saved (the agents are re-read with it). */
  onSaved: () => void;
}

/**
 * New or Update agent configuration in a side panel instead of the model-driven form. New: a Kit agent configuration of
 * type Response Analyzer with the agent's name, ID and environment filled in, saved in the environment this app runs in,
 * where the app and the flows look for it. Update: the agent's configuration, read again and saved.
 */
export function AgentConfigurationDrawer(props: AgentConfigurationDrawerProps) {
  // Remounted on open, so each opening starts from the agent's (or the saved configuration's) values.
  return props.open ? <AgentConfigurationPanel {...props} /> : null;
}

/**
 * One panel for the whole time it's open: while Update reads the configuration its body shows a loader, then the fields
 * appear in the same panel (it doesn't close and open again).
 */
function AgentConfigurationPanel(props: AgentConfigurationDrawerProps) {
  const { agent, existingId, onClose } = props;
  const styles = useStyles();
  const isNarrow = useMediaQuery(NARROW_QUERY);
  useKeepNavInPlace();
  const query = useAgentConfiguration(existingId);
  // The form asks before discarding changes; until it's shown, closing just closes.
  const requestCloseRef = useRef<() => void>(onClose);
  const requestClose = () => requestCloseRef.current();
  const initial = useState(() => agentConfigurationDefaults(agent))[0];

  return (
    <OverlayDrawer open position="end" size={isNarrow ? "full" : "small"} className={isNarrow ? undefined : styles.drawer}
      onOpenChange={(_, d) => !d.open && requestClose()}>
      <DrawerHeader>
        <DrawerHeaderTitle action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} onClick={requestClose} />}>
          {existingId ? "Update agent configuration" : "New agent configuration"}
        </DrawerHeaderTitle>
      </DrawerHeader>
      {!existingId
        ? <AgentConfigurationForm {...props} initial={initial} requestCloseRef={requestCloseRef} />
        : query.data
          ? <AgentConfigurationForm {...props} initial={withAgentDefaults(query.data, agent)} details={query.data} requestCloseRef={requestCloseRef} />
          : (
            <DrawerBody className={styles.body}>
              <div role="status">{query.isPending && <Spinner size="small" labelPosition="after" label="Loading the agent configuration" />}</div>
              {query.isError && (
                <MessageBar intent="error" layout="multiline">
                  <MessageBarBody className={styles.messageBody}>
                    <MessageBarTitle>The agent configuration couldn&apos;t be loaded</MessageBarTitle>
                    {query.error.message}
                    <ErrorDetails error={query.error} />
                  </MessageBarBody>
                </MessageBar>
              )}
            </DrawerBody>
          )}
    </OverlayDrawer>
  );
}

/** The panel's body and footer: the configuration's fields, Save and Cancel. */
function AgentConfigurationForm({ onClose, onSaved, initial, details, requestCloseRef }: AgentConfigurationDrawerProps & {
  initial: NewAgentConfigurationInput; details?: AgentConfigurationDetails; requestCloseRef: MutableRefObject<() => void>;
}) {
  const styles = useStyles();
  const [values, setValues] = useState<NewAgentConfigurationInput>(initial);
  const [touched, setTouched] = useState<Partial<Record<AgentConfigurationField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const createMutation = useCreateAgentConfiguration();
  const updateMutation = useUpdateAgentConfiguration();
  const create = details ? updateMutation : createMutation;
  const test = useTestAgentConfigurationInput();
  // An empty secret keeps the saved one only while it stays in Dataverse.
  const keepsSecret = Boolean(details?.hasSecret && details.secretLocation === "dataverse");
  const errors = validateAgentConfiguration(values, { hasSecret: keepsSecret });
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const errorOf = (field: AgentConfigurationField) => (submitted || touched[field] ? errors[field] : undefined);
  const set = (field: keyof NewAgentConfigurationInput, value: string) => setValues((v) => ({ ...v, [field]: value }));

  // Test connection covers the Application Insights details (and that the name and agent are free); changing any of them
  // needs a new test before Save. An existing configuration tested earlier in this session (here or on the run page)
  // needs none while those details are as saved.
  const connection = testSignature(values);
  const [passedFor, setPassedFor] = useState<string | null>(null);
  const savedConfigurationTested = useConnectionTested(details?.id);
  const testedFor = test.variables ? testSignature(test.variables.input) : null;
  const testState: ConnectionTestState = test.isPending ? "testing"
    : passedFor === connection || (savedConfigurationTested && connection === testSignature(initial)) ? "passed"
    : test.isError && testedFor === connection ? "failed" : "notTested";
  const connectionErrors = TESTED_FIELDS.filter((f) => errors[f]);
  // Update saves changes only; New and Update save once Test connection passed for the details.
  const saveBlockedReason = details && !dirty ? "Save is enabled when you change the agent configuration."
    : testState !== "passed" ? "Save is enabled when the connection test succeeds. Select Test connection first." : null;

  const testConnection = () => {
    if (connectionErrors.length > 0) {
      setTouched((t) => ({ ...t, ...Object.fromEntries(connectionErrors.map((f) => [f, true])) }));
      return;
    }
    test.mutate({ input: values, existingId: details?.id },
      { onSuccess: (_, v) => setPassedFor(testSignature(v.input)) });
  };

  const requestClose = () => {
    if (create.isPending) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const save = () => {
    setSubmitted(true);
    if (Object.keys(errors).length > 0 || create.isPending || saveBlockedReason) return;
    const done = { onSuccess: () => { onSaved(); onClose(); } };
    if (details) updateMutation.mutate({ id: details.id, input: values }, done);
    else createMutation.mutate(values, done);
  };

  const busy = create.isPending || test.isPending;
  const saveButton = (
    <Button appearance="primary" disabledFocusable={create.isPending || saveBlockedReason !== null}
      icon={create.isPending ? <Spinner size="tiny" /> : undefined} onClick={save}>
      {create.isPending ? "Saving" : "Save"}
    </Button>
  );
  // A failed test's reason is above the footer, at the end of the fields: bring it into view.
  const failureRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (testState === "failed") failureRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [testState]);
  const field = (name: AgentConfigurationField, label: string, options: { info?: string; type?: "password"; placeholder?: string } = {}) => (
    <Field label={infoLabel(label, options.info ?? FIELD_INFO[name])} required={!(name === "secret" && keepsSecret)} validationMessage={errorOf(name)}>
      <Input type={options.type} value={String(values[name] ?? "")} autoComplete="off" disabled={busy} placeholder={options.placeholder}
        className={options.type === "password" ? styles.secret : undefined}
        onChange={(_, d) => set(name, d.value)} onBlur={() => setTouched((t) => ({ ...t, [name]: true }))} />
    </Field>
  );

  // The panel's close button and Escape ask before discarding changes too.
  useEffect(() => {
    requestCloseRef.current = requestClose;
  });

  // The error is above the fields; Save is below them.
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (create.error) errorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [create.error]);

  return (
    <>
      <DrawerBody className={styles.body}>
        {create.isError && (
          <MessageBar ref={errorRef} intent="error" layout="multiline">
            <MessageBarBody className={styles.messageBody}>
              <MessageBarTitle>The agent configuration couldn&apos;t be saved</MessageBarTitle>
              {create.error.message}
              <ErrorDetails error={create.error} />
            </MessageBarBody>
          </MessageBar>
        )}
        {field("name", "Name")}
        {field("agentName", "Agent name")}
        {field("agentId", "Agent ID (botid)")}
        {field("dataverseUrl", "Dataverse URL")}
        {field("applicationId", "App Insights Application ID")}
        {field("tenantId", "App Insights Tenant ID")}
        {field("clientId", "App Insights Client ID")}
        <Field label={infoLabel("App Insights Secret Location", FIELD_INFO.secretLocation)} required>
          {/* New secrets are saved in Dataverse; a configuration already using Key Vault still shows it and can move to Dataverse. */}
          <RadioGroup layout="horizontal" value={values.secretLocation} disabled={busy}
            onChange={(_, d) => setValues((v) => ({ ...v, secretLocation: d.value as SecretLocation }))}>
            <Radio value="dataverse" label="Dataverse" />
            <Radio value="keyVault" label="Key Vault" disabled />
          </RadioGroup>
        </Field>
        {values.secretLocation === "dataverse"
          ? field("secret", "App Insights Secret", {
            type: "password",
            info: keepsSecret ? `${FIELD_INFO.secret} Leave it as it is to keep the saved secret.` : FIELD_INFO.secret,
            // A saved secret is shown masked, as on the Dataverse form; it's never read into the browser.
            placeholder: keepsSecret ? SAVED_SECRET_MASK : undefined,
          })
          : field("environmentVariable", "App Insights Environment Variable")}
        {/* Above the footer's Test connection, the reason it failed (plain message and the service's short error). */}
        {testState === "failed" && <ConnectionTestFailure ref={failureRef} error={test.error as ConnectionTestError | null} />}
      </DrawerBody>
      <DrawerFooter className={styles.footer}>
        {/* Test connection first, then the Save it enables (a deliberate exception to Fluent's primary-first order).
            No Cancel: the header's Close button closes the panel. */}
        <div className={styles.footerButtons}>
          <TestConnectionButton state={testState} onTest={testConnection} disabled={create.isPending}
            hint={testState === "passed"
              ? "The connection test succeeded for these details. Change them to test the connection again."
              : "Checks that Application Insights can be read with these details."} />
          {saveBlockedReason ? (
            // Explains why Save is disabled (a disabled-focusable button still shows its tooltip).
            <Tooltip relationship="description" withArrow content={saveBlockedReason}>
              {saveButton}
            </Tooltip>
          ) : saveButton}
        </div>
        <TestConnectionStatus state={testState} />
      </DrawerFooter>
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        message={details ? "Your changes to the agent configuration haven't been saved." : "The agent configuration hasn't been saved."}
        confirmText="Discard"
        cancelText="Keep editing"
        onConfirm={() => { setConfirmDiscard(false); onClose(); }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </>
  );
}
