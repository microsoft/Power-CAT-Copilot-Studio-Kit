import { useMemo, useState } from 'react';
import {
  Button,
  Combobox,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
  DrawerHeaderTitle,
  Dropdown,
  Field,
  Input,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Option,
  OverlayDrawer,
  Spinner,
  Subtitle2,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { Dismiss20Regular, Dismiss24Regular } from '@fluentui/react-icons';
import type { RiskLevel, ThresholdOperator, ThresholdRule, ThresholdRuleInput } from '../contracts/types';
import { useSaveThreshold } from '../hooks/useCompliance';
import {
  EDITABLE_RISK_LEVELS,
  EMPTY_THRESHOLD_INPUT,
  THRESHOLD_CATEGORIES,
  THRESHOLD_OPERATOR_VALUE,
  errorText,
  thresholdToInput,
  validateThresholdInput,
} from '../services/complianceLogic';
import { infoFieldLabel } from './infoFieldLabel';

const OPERATORS = Object.keys(THRESHOLD_OPERATOR_VALUE) as ThresholdOperator[];

const useStyles = makeStyles({
  body: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  group: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, margin: 0, padding: 0, border: 'none' },
  groupTitle: { margin: 0, padding: 0 },
  footer: { display: 'flex', gap: tokens.spacingHorizontalS },
});

export interface ThresholdRuleDrawerProps {
  /** The rule to edit; leave it out to add a rule. */
  rule?: ThresholdRule;
  /** Filter columns already used by other rules, offered as suggestions. */
  knownColumns: readonly string[];
  onClose: () => void;
  onSaved: (added: boolean) => void;
}

export function ThresholdRuleDrawer({ rule, knownColumns, onClose, onSaved }: ThresholdRuleDrawerProps) {
  const styles = useStyles();
  const save = useSaveThreshold();
  const [input, setInput] = useState<ThresholdRuleInput>(() => (rule ? thresholdToInput(rule) : EMPTY_THRESHOLD_INPUT));
  const [submitted, setSubmitted] = useState(false);
  const errors = submitted ? validateThresholdInput(input) : {};
  const isEdit = Boolean(rule);

  const columnSuggestions = useMemo(() => {
    const term = input.filterColumn.trim().toLowerCase();
    return [...new Set(knownColumns)].sort().filter((column) => column.toLowerCase().includes(term));
  }, [knownColumns, input.filterColumn]);

  const set = <K extends keyof ThresholdRuleInput>(key: K, value: ThresholdRuleInput[K]) =>
    setInput((current) => ({ ...current, [key]: value }));

  const errorProps = (key: keyof ThresholdRuleInput) => (errors[key]
    ? { validationState: 'error' as const, validationMessage: errors[key] }
    : {});

  const submit = () => {
    setSubmitted(true);
    if (Object.keys(validateThresholdInput(input)).length > 0) return;
    save.mutate({ id: rule?.id, input }, {
      onSuccess: () => {
        onSaved(!isEdit);
        onClose();
      },
    });
  };

  const category = THRESHOLD_CATEGORIES.find((item) => item.value === input.categoryValue);

  return (
    <OverlayDrawer
      open
      position="end"
      size="medium"
      onOpenChange={(_event, data) => { if (!data.open && !save.isPending) onClose(); }}
    >
      <DrawerHeader>
        <DrawerHeaderTitle
          action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} disabled={save.isPending} onClick={onClose} />}
        >
          {isEdit ? 'Edit threshold rule' : 'Add threshold rule'}
        </DrawerHeaderTitle>
      </DrawerHeader>

      <DrawerBody className={styles.body}>
        {save.isError && (
          <MessageBar intent="error">
            <MessageBarBody>The rule couldn&apos;t be saved. {errorText(save.error)}</MessageBarBody>
            <MessageBarActions
              containerAction={<Button appearance="transparent" aria-label="Dismiss" icon={<Dismiss20Regular />} onClick={() => save.reset()} />}
            />
          </MessageBar>
        )}

        <fieldset className={styles.group}>
          <legend className={styles.groupTitle}><Subtitle2>General</Subtitle2></legend>
          <Field
            label={infoFieldLabel('Rule name', 'A short name that identifies the rule.')}
            required
            {...errorProps('name')}
          >
            <Input value={input.name} maxLength={100} onChange={(_event, data) => set('name', data.value)} />
          </Field>
          <Field
            label={infoFieldLabel('Category', 'The group of agent settings that the rule checks.')}
            required
            {...errorProps('categoryValue')}
          >
            <Dropdown
              placeholder="Select a category"
              value={category?.label ?? ''}
              selectedOptions={category ? [String(category.value)] : []}
              onOptionSelect={(_event, data) => set('categoryValue', data.optionValue ? Number(data.optionValue) : null)}
            >
              {THRESHOLD_CATEGORIES.map((item) => <Option key={item.value} value={String(item.value)}>{item.label}</Option>)}
            </Dropdown>
          </Field>
          <Field
            label={infoFieldLabel('Risk level', 'The risk an agent gets when it breaks this rule. The highest risk of the broken rules sets the case risk.')}
            required
            {...errorProps('riskLevel')}
          >
            <Dropdown
              placeholder="Select a risk level"
              value={input.riskLevel ?? ''}
              selectedOptions={input.riskLevel ? [input.riskLevel] : []}
              onOptionSelect={(_event, data) => set('riskLevel', (data.optionValue as RiskLevel | undefined) ?? null)}
            >
              {EDITABLE_RISK_LEVELS.map((level) => <Option key={level} value={level}>{level}</Option>)}
            </Dropdown>
          </Field>
          <Field label={infoFieldLabel('Description', 'What the rule checks and why it matters.')}>
            <Textarea value={input.description} resize="vertical" onChange={(_event, data) => set('description', data.value)} />
          </Field>
          <Field label={infoFieldLabel('Mitigation', 'How a maker can change the agent so that it meets the rule.')}>
            <Textarea value={input.mitigation} resize="vertical" onChange={(_event, data) => set('mitigation', data.value)} />
          </Field>
          {rule && (
            <Field label={infoFieldLabel('Status', 'The status of the rule record in Dataverse.')}>
              <Input readOnly value={rule.isActive ? 'Active' : 'Inactive'} />
            </Field>
          )}
        </fieldset>

        <fieldset className={styles.group}>
          <legend className={styles.groupTitle}><Subtitle2>Filter</Subtitle2></legend>
          <Field
            label={infoFieldLabel('Filter column', 'Logical name of the agent details column that the scan checks, for example cat_enduserauthenticationtype.')}
            required
            {...errorProps('filterColumn')}
          >
            <Combobox
              freeform
              placeholder="Enter or select a column"
              value={input.filterColumn}
              selectedOptions={input.filterColumn ? [input.filterColumn] : []}
              onChange={(event) => set('filterColumn', event.target.value)}
              onOptionSelect={(_event, data) => set('filterColumn', data.optionValue ?? '')}
            >
              {columnSuggestions.map((column) => <Option key={column} value={column}>{column}</Option>)}
            </Combobox>
          </Field>
          <Field
            label={infoFieldLabel('Filter operator', 'How the scan compares the agent\'s value with the rule value.')}
            required
            {...errorProps('filterOperator')}
          >
            <Dropdown
              placeholder="Select an operator"
              value={input.filterOperator ?? ''}
              selectedOptions={input.filterOperator ? [input.filterOperator] : []}
              onOptionSelect={(_event, data) => set('filterOperator', (data.optionValue as ThresholdOperator | undefined) ?? null)}
            >
              {OPERATORS.map((operator) => <Option key={operator} value={operator}>{operator}</Option>)}
            </Dropdown>
          </Field>
          <Field
            label={infoFieldLabel('Value', 'The value that the scan compares the agent\'s value with, for example None or 1.')}
            required
            {...errorProps('value')}
          >
            <Input value={input.value} onChange={(_event, data) => set('value', data.value)} />
          </Field>
        </fieldset>
      </DrawerBody>

      <DrawerFooter className={styles.footer}>
        <Button
          appearance="primary"
          disabledFocusable={save.isPending}
          icon={save.isPending ? <Spinner size="tiny" /> : undefined}
          onClick={submit}
        >
          Save
        </Button>
        <Button disabled={save.isPending} onClick={onClose}>Cancel</Button>
      </DrawerFooter>
    </OverlayDrawer>
  );
}
