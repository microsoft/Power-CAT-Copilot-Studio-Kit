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
import { createLightTheme, createDarkTheme } from "@fluentui/react-components";
import { copilotStudioBrand } from "./brand.js";
/** Shared token overrides for light + dark + high-contrast. */
const sharedOverrides = {
    borderRadiusMedium: "12px", // Form controls
    borderRadiusLarge: "16px", // Menu popovers, cards
    borderRadiusXLarge: "20px", // Large cards, data grid containers
    borderRadius4XLarge: "24px", // Extra-large cards
    // Typography — 120% line height (4px modular scale)
    lineHeightBase100: "12px",
    lineHeightBase200: "16px",
    lineHeightBase300: "20px",
    lineHeightBase400: "20px",
    lineHeightBase500: "24px",
    lineHeightBase600: "28px",
    lineHeightHero700: "32px",
    lineHeightHero900: "48px",
};
// ─── Light palette constants ────────────────────────────────────────────────
const L_B54 = "#4858EB"; // Brand/54 — primary
const L_B48 = "#3B47CF"; // Brand/48
const L_B45 = "#3641BC"; // Brand/45
const L_RED = "#C02D56"; // Red/42 — status danger (5:1 on white, WCAG AA)
const L_GRN = "#007A4D"; // Green/42 — status success (5.2:1 on white)
const L_AMB = "#835A00"; // Amber/40 — status warning
// ─── Dark palette constants ─────────────────────────────────────────────────
const D_B54 = "#4858EB"; // Brand/54
const D_B35 = "#2E3760"; // Brand/35
const D_B_PRIMARY = "#3E45C9"; // Deep indigo — dark primary
const D_RED = "#F48DA0"; // Red/77 — 6.5:1 on Neutral/28
const D_GRN = "#05AD72"; // Green/60 — 5.8:1 on Neutral/28
const D_AMB = "#D4920A"; // Amber — warning
// ─── High-contrast palette constants ────────────────────────────────────────
const HC_BG = "#000000"; // Pure black background
const HC_FG = "#FFFFFF"; // Pure white foreground — 21:1 on black
const HC_BRAND = "#9AADF4"; // Brand/77 — ~10:1 on black
const HC_BRAND_HOVER = "#B4C5FF"; // Brand/83 — ~12:1 on black
const HC_BRAND_PRESSED = "#6D86FF"; // Brand/66 — ~7.5:1 on black
const HC_RED = "#FF8FA0"; // Bright pink-red — ~7.5:1 on black
const HC_GRN = "#4ADE80"; // Bright green — ~9:1 on black
const HC_AMB = "#FCD34D"; // Bright amber — ~13:1 on black
const HC_NONE = "none"; // Shadows disabled in high-contrast
/** Create the Copilot Studio light theme. */
export function createCopilotStudioLightTheme() {
    const base = createLightTheme(copilotStudioBrand);
    return {
        ...base,
        ...sharedOverrides,
        // Brand
        colorBrandBackground: L_B54,
        colorBrandBackgroundHover: L_B48,
        colorBrandBackgroundPressed: L_B45,
        colorBrandBackgroundSelected: L_B54,
        colorBrandForeground1: L_B54,
        colorBrandForeground2: L_B48,
        colorBrandStroke1: L_B54,
        // Compound brand — Input, Checkbox, Switch focus/active indicators
        colorCompoundBrandStroke: L_B54,
        colorCompoundBrandStrokeHover: L_B48,
        colorCompoundBrandStrokePressed: L_B45,
        colorCompoundBrandBackground: L_B54,
        colorCompoundBrandBackgroundHover: L_B48,
        colorCompoundBrandBackgroundPressed: L_B45,
        colorNeutralForegroundOnBrand: "#FFFFFF",
        colorNeutralForegroundInvertedLink: "#FFFFFF",
        // Neutral
        colorNeutralForeground1: "#242424", // Neutral/26
        colorNeutralForeground2: "#484848", // Neutral/40
        colorNeutralForeground3: "#6F6F6F", // Neutral/54
        colorNeutralBackground1: "#FFFFFF", // Neutral/100
        colorNeutralBackground2: "#F5F5F5", // Neutral/97
        colorNeutralBackground3: "#EBEBEB", // Neutral/94
        colorNeutralStroke1: "#C7C7C7", // Neutral/83
        colorNeutralStroke2: "#DEDEDE", // Neutral/90
        colorNeutralStrokeAccessible: "#6F6F6F", // Neutral/54
        // Elevation shadows (light — 18% base opacity)
        shadow2: "0 0.75px 3px rgba(0,0,0,0.18)",
        shadow4: "0 1.5px 6px rgba(0,0,0,0.18)",
        shadow8: "0 3px 12px rgba(0,0,0,0.18)",
        shadow16: "0 6px 24px rgba(0,0,0,0.20)",
        shadow28: "0 12px 48px rgba(0,0,0,0.24), 0 0 3px rgba(0,0,0,0.03)",
        shadow64: "0 24px 96px rgba(0,0,0,0.36), 0 0 6px rgba(0,0,0,0.06)",
        // Status — Red/Danger
        colorPaletteRedForeground1: L_RED,
        colorPaletteRedForeground3: L_RED,
        colorPaletteRedBackground1: "#FFF1F3",
        colorPaletteRedBackground2: "#FFE3E6",
        colorPaletteRedBackground3: L_RED,
        colorPaletteRedBorder1: L_RED,
        colorPaletteRedBorder2: L_RED,
        colorPaletteRedBorderActive: L_RED,
        // Status — Green/Success
        colorPaletteGreenForeground1: L_GRN,
        colorPaletteGreenForeground3: L_GRN,
        colorPaletteGreenBackground1: "#E7FBEF",
        colorPaletteGreenBackground2: "#D0F6E0",
        colorPaletteGreenBackground3: L_GRN,
        // Status — Yellow/Warning (orange hue 40)
        colorPaletteYellowForeground1: L_AMB,
        colorPaletteYellowForeground2: L_AMB,
        colorPaletteYellowBackground1: "#FFF8EB",
        colorPaletteYellowBackground2: "#FFEFD0",
        // MessageBar status tokens
        colorStatusWarningBackground1: "#FFF2EE",
        colorStatusWarningForeground1: L_AMB,
        colorStatusWarningForeground3: L_AMB,
        colorStatusDangerBackground1: "#FFF1F3",
        colorStatusDangerForeground1: L_RED,
        colorStatusDangerForeground3: L_RED,
        colorStatusSuccessBackground1: "#E7FBEF",
        colorStatusSuccessForeground1: L_GRN,
        colorStatusSuccessForeground3: L_GRN,
        // MessageBar border strokes
        colorStatusWarningBorder1: "#FFD3C4",
        colorStatusWarningBorderActive: "#FFD3C4",
        colorStatusDangerBorder1: "#FFD0D6",
        colorStatusDangerBorderActive: "#FFD0D6",
        colorStatusSuccessBorder1: "#B1EFCC",
        colorStatusSuccessBorderActive: "#B1EFCC",
    };
}
/** Create the Copilot Studio dark theme. */
export function createCopilotStudioDarkTheme() {
    const base = createDarkTheme(copilotStudioBrand);
    return {
        ...base,
        ...sharedOverrides,
        // Brand — primary: deep indigo
        colorBrandBackground: D_B_PRIMARY,
        colorBrandBackgroundHover: D_B54,
        colorBrandBackgroundPressed: D_B35,
        colorBrandBackgroundSelected: D_B_PRIMARY,
        colorBrandForeground1: "#9AADF4", // Brand/77 — 6.6:1 on Neutral/28
        colorBrandForeground2: "#B4C5FF", // Brand/83
        colorBrandStroke1: "#6D86FF", // Brand/66
        // Compound brand
        colorCompoundBrandStroke: "#6D86FF", // Brand/66
        colorCompoundBrandStrokeHover: "#9AADF4", // Brand/77
        colorCompoundBrandStrokePressed: D_B_PRIMARY,
        colorCompoundBrandBackground: D_B_PRIMARY,
        colorCompoundBrandBackgroundHover: D_B54,
        colorCompoundBrandBackgroundPressed: D_B35,
        colorBrandBackgroundInvertedHover: D_B_PRIMARY,
        colorBrandBackgroundInvertedPressed: D_B35,
        // Neutral
        colorNeutralForeground1: "#FFFFFF", // Neutral/100
        colorNeutralForeground2: "#DEDEDE", // Neutral/90
        colorNeutralForeground3: "#929292", // Neutral/66
        colorNeutralBackground1: "#292929", // Neutral/28
        colorNeutralBackground2: "#2E2E2E", // Neutral/30
        colorNeutralBackground3: "#3A3A3A", // Neutral/35
        colorNeutralStroke1: "#555555", // Neutral/45
        colorNeutralStroke2: "#484848", // Neutral/40
        colorNeutralStrokeAccessible: "#929292", // Neutral/66
        // Elevation shadows (dark — doubled opacity)
        shadow2: "0 0.75px 3px rgba(0,0,0,0.36)",
        shadow4: "0 1.5px 6px rgba(0,0,0,0.36)",
        shadow8: "0 3px 12px rgba(0,0,0,0.36)",
        shadow16: "0 6px 24px rgba(0,0,0,0.40)",
        shadow28: "0 12px 48px rgba(0,0,0,0.48), 0 0 3px rgba(0,0,0,0.06)",
        shadow64: "0 24px 96px rgba(0,0,0,0.72), 0 0 6px rgba(0,0,0,0.12)",
        // Status — Red/Danger
        colorPaletteRedForeground1: D_RED,
        colorPaletteRedForeground3: D_RED,
        colorPaletteRedBackground1: "#402529",
        colorPaletteRedBackground2: "#5A2932",
        colorPaletteRedBackground3: D_RED,
        colorPaletteRedBorder1: D_RED,
        colorPaletteRedBorder2: D_RED,
        colorPaletteRedBorderActive: D_RED,
        // Status — Green/Success
        colorPaletteGreenForeground1: D_GRN,
        colorPaletteGreenForeground3: D_GRN,
        colorPaletteGreenBackground1: "#193426",
        colorPaletteGreenBackground2: "#0C462D",
        colorPaletteGreenBackground3: D_GRN,
        // Status — Yellow/Warning
        colorPaletteYellowForeground1: D_AMB,
        colorPaletteYellowForeground2: D_AMB,
        colorPaletteYellowBackground1: "#3D2E14",
        colorPaletteYellowBackground2: "#5A3F12",
        // MessageBar status tokens
        colorStatusWarningBackground1: "#40261D",
        colorStatusWarningForeground1: D_AMB,
        colorStatusWarningForeground3: D_AMB,
        colorStatusDangerBackground1: "#402529",
        colorStatusDangerForeground1: D_RED,
        colorStatusDangerForeground3: D_RED,
        colorStatusSuccessBackground1: "#193426",
        colorStatusSuccessForeground1: D_GRN,
        colorStatusSuccessForeground3: D_GRN,
        // MessageBar border strokes
        colorStatusWarningBorder1: "#762E12",
        colorStatusWarningBorderActive: "#762E12",
        colorStatusDangerBorder1: "#76293A",
        colorStatusDangerBorderActive: "#76293A",
        colorStatusSuccessBorder1: "#025636",
        colorStatusSuccessBorderActive: "#025636",
    };
}
/**
 * Create the Copilot Studio high-contrast theme (WCAG AAA — 7:1+ contrast).
 *
 * Pure black background with bright foregrounds. Shadows are disabled; the
 * theme relies on borders for visual separation.
 */
export function createCopilotStudioHighContrastTheme() {
    const base = createDarkTheme(copilotStudioBrand);
    return {
        ...base,
        ...sharedOverrides,
        // Brand
        colorBrandBackground: HC_BRAND,
        colorBrandBackgroundHover: HC_BRAND_HOVER,
        colorBrandBackgroundPressed: HC_BRAND_PRESSED,
        colorBrandBackgroundSelected: HC_BRAND,
        colorBrandForeground1: HC_BRAND,
        colorBrandForeground2: HC_BRAND_HOVER,
        colorBrandStroke1: HC_BRAND,
        // Compound brand
        colorCompoundBrandStroke: HC_BRAND,
        colorCompoundBrandStrokeHover: HC_BRAND_HOVER,
        colorCompoundBrandStrokePressed: HC_BRAND_PRESSED,
        colorCompoundBrandBackground: HC_BRAND,
        colorCompoundBrandBackgroundHover: HC_BRAND_HOVER,
        colorCompoundBrandBackgroundPressed: HC_BRAND_PRESSED,
        colorNeutralForegroundOnBrand: HC_BG,
        colorNeutralForegroundInvertedLink: HC_FG,
        // Neutral — maximum contrast
        colorNeutralForeground1: HC_FG,
        colorNeutralForeground2: "#F0F0F0",
        colorNeutralForeground3: "#D0D0D0",
        colorNeutralBackground1: HC_BG,
        colorNeutralBackground2: "#0A0A0A",
        colorNeutralBackground3: "#141414",
        colorNeutralStroke1: HC_FG,
        colorNeutralStroke2: "#D0D0D0",
        colorNeutralStrokeAccessible: HC_FG,
        // Elevation shadows — disabled in high-contrast mode
        shadow2: HC_NONE,
        shadow4: HC_NONE,
        shadow8: HC_NONE,
        shadow16: HC_NONE,
        shadow28: HC_NONE,
        shadow64: HC_NONE,
        // Status — Red/Danger (≥7:1 on black)
        colorPaletteRedForeground1: HC_RED,
        colorPaletteRedForeground3: HC_RED,
        colorPaletteRedBackground1: "#330015",
        colorPaletteRedBackground2: "#4D001F",
        colorPaletteRedBackground3: HC_RED,
        colorPaletteRedBorder1: HC_RED,
        colorPaletteRedBorder2: HC_RED,
        colorPaletteRedBorderActive: HC_RED,
        // Status — Green/Success (≥7:1 on black)
        colorPaletteGreenForeground1: HC_GRN,
        colorPaletteGreenForeground3: HC_GRN,
        colorPaletteGreenBackground1: "#002B14",
        colorPaletteGreenBackground2: "#003D1C",
        colorPaletteGreenBackground3: HC_GRN,
        // Status — Yellow/Warning (≥7:1 on black)
        colorPaletteYellowForeground1: HC_AMB,
        colorPaletteYellowForeground2: HC_AMB,
        colorPaletteYellowBackground1: "#2B1F00",
        colorPaletteYellowBackground2: "#3D2C00",
        // MessageBar status tokens
        colorStatusWarningBackground1: "#2B1F00",
        colorStatusWarningForeground1: HC_AMB,
        colorStatusWarningForeground3: HC_AMB,
        colorStatusDangerBackground1: "#330015",
        colorStatusDangerForeground1: HC_RED,
        colorStatusDangerForeground3: HC_RED,
        colorStatusSuccessBackground1: "#002B14",
        colorStatusSuccessForeground1: HC_GRN,
        colorStatusSuccessForeground3: HC_GRN,
        // MessageBar border strokes
        colorStatusWarningBorder1: HC_AMB,
        colorStatusWarningBorderActive: HC_AMB,
        colorStatusDangerBorder1: HC_RED,
        colorStatusDangerBorderActive: HC_RED,
        colorStatusSuccessBorder1: HC_GRN,
        colorStatusSuccessBorderActive: HC_GRN,
    };
}
/**
 * Pre-built Copilot Studio themes, keyed by mode. The convenient form for
 * `<FluentProvider theme={copilotStudioTheme.light} />`. Merge
 * `COPILOT_STUDIO_FONT_FAMILY` into `fontFamilyBase` at the provider boundary
 * to opt into the Copilot Studio font.
 */
export const copilotStudioTheme = {
    light: createCopilotStudioLightTheme(),
    dark: createCopilotStudioDarkTheme(),
    highContrast: createCopilotStudioHighContrastTheme(),
};
