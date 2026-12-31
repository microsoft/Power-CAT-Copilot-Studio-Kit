import { InfoLabel, type LabelProps } from '@fluentui/react-components';

/**
 * Field label slot with an info button. Passing the slot props through keeps the label tied to the
 * field's control and keeps the required marker.
 */
export function infoFieldLabel(text: string, info: string) {
  return {
    children: (_: unknown, props: LabelProps) => <InfoLabel {...props} info={info}>{text}</InfoLabel>,
  };
}
