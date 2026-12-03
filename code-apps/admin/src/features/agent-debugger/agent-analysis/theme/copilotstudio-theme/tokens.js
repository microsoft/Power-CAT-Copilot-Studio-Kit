/**
 * Copilot Studio Design System — design token catalogue.
 *
 * The single source of truth for raw design primitives owned by the design
 * team. This is the "importable list of tokens" every team references instead
 * of hand-picking hex/px values.
 *
 * ─── How to use it ──────────────────────────────────────────────────────────
 * 1. Prefer Fluent components — the theme styles them, you touch nothing.
 * 2. Writing custom CSS? Prefer the Fluent `tokens` CSS variables (they resolve
 *    to this theme inside a `FluentProvider`).
 * 3. Only when Fluent exposes no matching token, reach into this catalogue.
 *
 * The `fluentToken` column in the tables below (see README) documents which
 * Fluent theme token each value drives, so consumers know when Tier 2 already
 * covers them.
 *
 * Declared `as const` — every path is a literal type and autocompletes.
 */
import { copilotStudioBrand, COPILOT_STUDIO_FONT_FAMILY } from "./brand.js";
export const copilotStudioTokens = {
    /** Raw brand ramp (Fluent `BrandVariants` stops). Primary is `brand[80]`. */
    brand: copilotStudioBrand,
    /** Semantic color aliases — the design-team-owned names for common intents. */
    color: {
        // Brand
        brandPrimary: "#4858EB", // brand[80] — drives colorBrandBackground (light)
        brandPrimaryHover: "#3B47CF", // brand[60]
        brandPrimaryPressed: "#3641BC", // brand[50]
        brandForeground: "#4858EB", // colorBrandForeground1 (light)
        onBrand: "#FFFFFF", // colorNeutralForegroundOnBrand
        // Neutral foreground (light)
        foreground: "#242424", // colorNeutralForeground1
        foregroundSecondary: "#484848", // colorNeutralForeground2
        foregroundTertiary: "#6F6F6F", // colorNeutralForeground3
        // Neutral background (light)
        background: "#FFFFFF", // colorNeutralBackground1
        backgroundSubtle: "#F5F5F5", // colorNeutralBackground2
        backgroundMuted: "#EBEBEB", // colorNeutralBackground3
        // Neutral stroke (light)
        stroke: "#C7C7C7", // colorNeutralStroke1
        strokeSubtle: "#DEDEDE", // colorNeutralStroke2
        // Status (light — WCAG AA on white)
        danger: "#C02D56", // colorStatusDangerForeground1 / Red/42
        success: "#007A4D", // colorStatusSuccessForeground1 / Green/42
        warning: "#835A00", // colorStatusWarningForeground1 / Amber/40
    },
    /** Corner radii. Copilot Studio is rounder than stock Fluent (4px). */
    radius: {
        medium: "12px", // borderRadiusMedium — form controls
        large: "16px", // borderRadiusLarge — popovers, cards
        xLarge: "20px", // borderRadiusXLarge — large cards, grids
        xxLarge: "24px", // borderRadius4XLarge — extra-large cards
    },
    /** Elevation shadows (light). Named by intent, not by Fluent's numeric scale. */
    shadow: {
        resting: "0 0.75px 3px rgba(0,0,0,0.18)", // shadow2
        raised: "0 1.5px 6px rgba(0,0,0,0.18)", // shadow4
        card: "0 3px 12px rgba(0,0,0,0.18)", // shadow8
        overlay: "0 6px 24px rgba(0,0,0,0.20)", // shadow16
        dialog: "0 12px 48px rgba(0,0,0,0.24), 0 0 3px rgba(0,0,0,0.03)", // shadow28
        flyout: "0 24px 96px rgba(0,0,0,0.36), 0 0 6px rgba(0,0,0,0.06)", // shadow64
    },
    /** Typography primitives. */
    typography: {
        fontFamily: COPILOT_STUDIO_FONT_FAMILY,
        // 120% line heights on the 4px modular scale.
        lineHeight: {
            100: "12px",
            200: "16px",
            300: "20px",
            400: "20px",
            500: "24px",
            600: "28px",
            hero700: "32px",
            hero900: "48px",
        },
    },
};

