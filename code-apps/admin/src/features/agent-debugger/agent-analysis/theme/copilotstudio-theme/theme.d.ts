/**
 * Copilot Studio Design System — Fluent UI v9 theme factories.
 *
 * Brand ramp, color overrides, border radius, typography, and elevation applied
 * on top of Fluent's `createLightTheme` / `createDarkTheme`. Drop the resulting
 * `Theme` into a `FluentProvider` and every Fluent component renders on-brand.
 *
 * Values mirror the proven Elevate theme in `@automate/fn-theme` so this
 * standalone, publishable package is visually identical to the shipping
 * designers — it simply repackages the design system as a dependency-clean
 * artifact the design team owns (only `@fluentui/react-components` as a peer).
 *
 * Light primary: Brand/54 (#4858EB). Dark primary: #3E45C9 (deep indigo).
 */
import { type Theme } from "@fluentui/react-components";
/** Create the Copilot Studio light theme. */
export declare function createCopilotStudioLightTheme(): Theme;
/** Create the Copilot Studio dark theme. */
export declare function createCopilotStudioDarkTheme(): Theme;
/**
 * Create the Copilot Studio high-contrast theme (WCAG AAA — 7:1+ contrast).
 *
 * Pure black background with bright foregrounds. Shadows are disabled; the
 * theme relies on borders for visual separation.
 */
export declare function createCopilotStudioHighContrastTheme(): Theme;
/**
 * Pre-built Copilot Studio themes, keyed by mode. The convenient form for
 * `<FluentProvider theme={copilotStudioTheme.light} />`. Merge
 * `COPILOT_STUDIO_FONT_FAMILY` into `fontFamilyBase` at the provider boundary
 * to opt into the Copilot Studio font.
 */
export declare const copilotStudioTheme: {
    readonly light: Theme;
    readonly dark: Theme;
    readonly highContrast: Theme;
};
/** Copilot Studio theme mode keys. */
export type CopilotStudioThemeMode = keyof typeof copilotStudioTheme;
