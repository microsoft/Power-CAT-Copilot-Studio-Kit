import { makeStyles, tokens } from "@fluentui/react-components";

/** Styles shared by Run details and Compare runs. */
export const useRunDetailsStyles = makeStyles({
  muted: { color: tokens.colorNeutralForeground3 },
  srOnly: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
  prompt: { margin: 0, overflowWrap: "anywhere" },
  // Message bar text: long words (ids, URLs, service errors without spaces) wrap instead of widening the panel.
  messageBody: { minWidth: 0, overflowWrap: "anywhere" },
  infoList: { margin: 0, paddingLeft: tokens.spacingHorizontalL, display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXS },
  // Horizontal scroll on narrow screens; focusable so keyboard users can scroll it.
  scroll: {
    overflowX: "auto",
    ":focus-visible": { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: tokens.strokeWidthThin },
  },
});
