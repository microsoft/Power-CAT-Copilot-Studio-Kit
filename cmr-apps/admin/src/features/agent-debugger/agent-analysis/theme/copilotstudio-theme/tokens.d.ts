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
export declare const copilotStudioTokens: {
    /** Raw brand ramp (Fluent `BrandVariants` stops). Primary is `brand[80]`. */
    readonly brand: import("@fluentui/tokens").BrandVariants;
    /** Semantic color aliases — the design-team-owned names for common intents. */
    readonly color: {
        readonly brandPrimary: "#4858EB";
        readonly brandPrimaryHover: "#3B47CF";
        readonly brandPrimaryPressed: "#3641BC";
        readonly brandForeground: "#4858EB";
        readonly onBrand: "#FFFFFF";
        readonly foreground: "#242424";
        readonly foregroundSecondary: "#484848";
        readonly foregroundTertiary: "#6F6F6F";
        readonly background: "#FFFFFF";
        readonly backgroundSubtle: "#F5F5F5";
        readonly backgroundMuted: "#EBEBEB";
        readonly stroke: "#C7C7C7";
        readonly strokeSubtle: "#DEDEDE";
        readonly danger: "#C02D56";
        readonly success: "#007A4D";
        readonly warning: "#835A00";
    };
    /** Corner radii. Copilot Studio is rounder than stock Fluent (4px). */
    readonly radius: {
        readonly medium: "12px";
        readonly large: "16px";
        readonly xLarge: "20px";
        readonly xxLarge: "24px";
    };
    /** Elevation shadows (light). Named by intent, not by Fluent's numeric scale. */
    readonly shadow: {
        readonly resting: "0 0.75px 3px rgba(0,0,0,0.18)";
        readonly raised: "0 1.5px 6px rgba(0,0,0,0.18)";
        readonly card: "0 3px 12px rgba(0,0,0,0.18)";
        readonly overlay: "0 6px 24px rgba(0,0,0,0.20)";
        readonly dialog: "0 12px 48px rgba(0,0,0,0.24), 0 0 3px rgba(0,0,0,0.03)";
        readonly flyout: "0 24px 96px rgba(0,0,0,0.36), 0 0 6px rgba(0,0,0,0.06)";
    };
    /** Typography primitives. */
    readonly typography: {
        readonly fontFamily: "'Segoe UI Variable', 'Segoe UI Variable Text', 'Segoe UI Variable Display', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif";
        readonly lineHeight: {
            readonly 100: "12px";
            readonly 200: "16px";
            readonly 300: "20px";
            readonly 400: "20px";
            readonly 500: "24px";
            readonly 600: "28px";
            readonly hero700: "32px";
            readonly hero900: "48px";
        };
    };
};
/** The full token catalogue type. */
export type CopilotStudioTokens = typeof copilotStudioTokens;
