import { InfoLabel, type InfoLabelProps } from "@fluentui/react-components";
import { INFO } from "../lib/info";

/** A title or KPI label, with an info icon that explains it when `lib/info.ts` has an entry for the text. */
export function Titled({ text, weight }: { text: string; weight?: InfoLabelProps["weight"] }) {
  const info = INFO[text];
  // Render the popover outside the card, so the card's rounded edge doesn't clip it.
  return info ? <InfoLabel info={info} weight={weight} infoButton={{ inline: false }}>{text}</InfoLabel> : <>{text}</>;
}
