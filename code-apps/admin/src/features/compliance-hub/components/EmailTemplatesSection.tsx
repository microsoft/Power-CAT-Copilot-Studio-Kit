import { useId, useRef, useState } from 'react';
import {
  Body1,
  Button,
  Dropdown,
  Field,
  InfoLabel,
  Input,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Option,
  Spinner,
  Toolbar,
  ToolbarButton,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import {
  Dismiss20Regular,
  Edit20Regular,
  TextBold20Regular,
  TextBulletListLtr20Regular,
  TextItalic20Regular,
  TextNumberListLtr20Regular,
  TextUnderline20Regular,
} from '@fluentui/react-icons';
import { useAgentInventorySurfaceStyles } from '../../agent-inventory/styles/surfaceStyles';
import type { EmailTemplate } from '../contracts/types';
import { useEmailTemplates, useSaveTemplate } from '../hooks/useCompliance';
import { cleanTemplateHtml, errorText, validateTemplateSubject } from '../services/complianceLogic';
import { infoFieldLabel } from './infoFieldLabel';
import { useCompliancePageStyles } from './pageStyles';

const DEFAULT_TEMPLATE = 'AgentCompliance_WelcomeEmail';

const FORMAT_COMMANDS = [
  { command: 'bold', label: 'Bold', icon: <TextBold20Regular /> },
  { command: 'italic', label: 'Italic', icon: <TextItalic20Regular /> },
  { command: 'underline', label: 'Underline', icon: <TextUnderline20Regular /> },
  { command: 'insertUnorderedList', label: 'Bulleted list', icon: <TextBulletListLtr20Regular /> },
  { command: 'insertOrderedList', label: 'Numbered list', icon: <TextNumberListLtr20Regular /> },
] as const;

const useStyles = makeStyles({
  picker: { display: 'flex', alignItems: 'flex-end', gap: tokens.spacingHorizontalM, flexWrap: 'wrap' },
  dropdown: { minWidth: '320px', maxWidth: '100%' },
  actions: { display: 'flex', gap: tokens.spacingHorizontalS },
  message: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS },
  frame: {
    width: '100%',
    height: '480px',
    boxSizing: 'border-box',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: '#ffffff',
  },
  editingFrame: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStrokeAccessible}`,
    ':focus': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '1px' },
  },
});

/** Wraps the template HTML in a minimal document so the message uses a readable font. */
function messageDocument(body: string, editable: boolean): string {
  const editing = editable ? ' contenteditable="true" spellcheck="true"' : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:'Segoe UI',sans-serif;font-size:14px;color:#242424;margin:12px;min-height:calc(100% - 24px);}body:focus{outline:none;}</style></head><body${editing}>${body}</body></html>`;
}

/**
 * Lists the email templates the compliance flows send. A template is read-only until Edit template is selected;
 * then its subject and message can be changed and saved together.
 */
export function EmailTemplatesSection() {
  const page = useCompliancePageStyles();
  const surface = useAgentInventorySurfaceStyles();
  const styles = useStyles();
  const headingId = useId();
  const templates = useEmailTemplates();
  const saveTemplate = useSaveTemplate();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [subjectDraft, setSubjectDraft] = useState('');
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const items = templates.data ?? [];
  const selected = items.find((item) => item.id === selectedId)
    ?? items.find((item) => item.title === DEFAULT_TEMPLATE)
    ?? items[0];

  const clearMessages = () => {
    setSubjectError(null);
    setBodyError(null);
    setNotice(null);
    saveTemplate.reset();
  };

  const startEditing = (template: EmailTemplate) => {
    clearMessages();
    setSubjectDraft(template.subject ?? '');
    setEditing(true);
  };

  const cancelEditing = () => {
    clearMessages();
    setEditing(false);
  };


  // Formats the selection in the message. The frame keeps its own selection while the toolbar has focus.
  const format = (command: string) => {
    const frame = frameRef.current;
    frame?.contentDocument?.execCommand(command);
    frame?.contentWindow?.focus();
  };

  const handleSave = (template: EmailTemplate) => {
    const changes: { subject?: string; body?: string } = {};
    const subjectProblem = validateTemplateSubject(subjectDraft);
    let bodyProblem: string | null = null;
    if (subjectDraft.trim() !== (template.subject ?? '').trim()) changes.subject = subjectDraft;
    // The message is edited inside the sandboxed frame, where scripts can't run, so it's read from the page on save.
    const root = frameRef.current?.contentDocument?.body;
    if (root) {
      const edited = cleanTemplateHtml(root);
      const original = cleanTemplateHtml(new DOMParser().parseFromString(template.body ?? '', 'text/html').body);
      if (!root.textContent?.trim()) bodyProblem = 'Enter the message.';
      else if (edited !== original) changes.body = edited;
    }
    setSubjectError(subjectProblem);
    setBodyError(bodyProblem);
    if (subjectProblem || bodyProblem) return;
    if (changes.subject === undefined && changes.body === undefined) {
      cancelEditing();
      return;
    }
    saveTemplate.mutate(
      { id: template.id, ...changes },
      {
        onSuccess: () => {
          setEditing(false);
          setNotice('Template saved.');
        },
      },
    );
  };

  return (
    <section className={mergeClasses(surface.section, page.section)} aria-labelledby={headingId}>
      <h2 className={page.sectionTitle}>
        <InfoLabel
          size="large"
          weight="semibold"
          label={{ id: headingId }}
          info="The emails that the compliance flows send to makers and admins. Select Edit template to change the subject or the message."
        >
          Email templates
        </InfoLabel>
      </h2>

      {templates.isLoading && <Spinner size="small" label="Loading email templates" />}
      {templates.isError && (
        <MessageBar intent="error">
          <MessageBarBody>Email templates couldn&apos;t be loaded. {errorText(templates.error)}</MessageBarBody>
          <MessageBarActions><Button onClick={() => void templates.refetch()}>Retry</Button></MessageBarActions>
        </MessageBar>
      )}
      {templates.isSuccess && items.length === 0 && (
        <Body1 className={page.secondary}>No compliance email templates were found in this environment.</Body1>
      )}

      {selected && (
        <>
          <div className={styles.picker}>
            <Field label={infoFieldLabel('Template', 'Select a template to view it. Finish or cancel editing to select another one.')}>
              <Dropdown
                className={styles.dropdown}
                value={selected.title}
                selectedOptions={[selected.id]}
                disabled={editing}
                onOptionSelect={(_event, data) => {
                  setSelectedId(data.optionValue ?? null);
                  clearMessages();
                }}
              >
                {items.map((item) => <Option key={item.id} value={item.id}>{item.title}</Option>)}
              </Dropdown>
            </Field>
            {editing ? (
              <div className={styles.actions}>
                <Button
                  appearance="primary"
                  disabledFocusable={saveTemplate.isPending}
                  icon={saveTemplate.isPending ? <Spinner size="tiny" aria-label="Saving the template" /> : undefined}
                  onClick={() => handleSave(selected)}
                >
                  Save template
                </Button>
                <Button disabled={saveTemplate.isPending} onClick={cancelEditing}>Cancel</Button>
              </div>
            ) : (
              <Button appearance="outline" icon={<Edit20Regular />} onClick={() => startEditing(selected)}>
                Edit template
              </Button>
            )}
          </div>

          {notice && (
            <MessageBar intent="success">
              <MessageBarBody>{notice}</MessageBarBody>
              <MessageBarActions
                containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => setNotice(null)} />}
              />
            </MessageBar>
          )}
          {saveTemplate.isError && (
            <MessageBar intent="error">
              <MessageBarBody>The template couldn&apos;t be saved. {errorText(saveTemplate.error)}</MessageBarBody>
              <MessageBarActions
                containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => saveTemplate.reset()} />}
              />
            </MessageBar>
          )}

          <Field
            label={infoFieldLabel(
              'Subject',
              'Plain text. Keep placeholders such as {{AgentName}}; the flows fill them in when they send the email.',
            )}
            validationState={subjectError ? 'error' : undefined}
            validationMessage={subjectError ?? undefined}
          >
            <Input
              readOnly={!editing}
              value={editing ? subjectDraft : selected.subject ?? ''}
              disabled={saveTemplate.isPending}
              onChange={(_event, data) => {
                setSubjectDraft(data.value);
                setSubjectError(null);
              }}
            />
          </Field>

          <div className={styles.message}>
            <InfoLabel
              info={editing
                ? 'Type in the message to change it, and use the toolbar to format the selected text. Keep placeholders such as {{AgentName}}; the flows fill them in.'
                : 'A preview of the message. Select Edit template to change it.'}
            >
              Message
            </InfoLabel>
            {editing && (
              <Toolbar aria-label="Format the message" size="small">
                {FORMAT_COMMANDS.map(({ command, label, icon }) => (
                  <Tooltip key={command} content={label} relationship="label">
                    <ToolbarButton icon={icon} disabled={saveTemplate.isPending} onClick={() => format(command)} />
                  </Tooltip>
                ))}
              </Toolbar>
            )}
            <iframe
              key={`${selected.id}-${editing ? 'edit' : 'view'}`}
              ref={frameRef}
              className={mergeClasses(styles.frame, editing && styles.editingFrame)}
              title={editing ? `Message of ${selected.title}, editable` : `Message of ${selected.title}`}
              // Scripts never run in the message. Editing needs same-origin access so the page can read the changes.
              sandbox={editing ? 'allow-same-origin' : ''}
              srcDoc={messageDocument(selected.body ?? '', editing)}
            />
            {bodyError && (
              <MessageBar intent="error">
                <MessageBarBody>{bodyError}</MessageBarBody>
              </MessageBar>
            )}
          </div>
        </>
      )}
    </section>
  );
}