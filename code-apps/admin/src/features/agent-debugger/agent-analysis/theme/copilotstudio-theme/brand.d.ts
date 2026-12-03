/**
 * Copilot Studio Design System — brand color ramp.
 *
 * The 16-stop brand ramp (Fluent `BrandVariants` 10–160) that every
 * Copilot Studio surface derives its brand color from. The design team owns
 * these primitives; teams should never hand-pick a brand hex — reference this
 * ramp (or, preferably, the Fluent `tokens.colorBrand*` variables the theme
 * maps them to) instead.
 *
 * Values mirror the proven Elevate ramp shipped in `@automate/fn-theme`.
 * Primary brand is stop 80 (Brand/54 — #4858EB).
 */
import type { BrandVariants } from "@fluentui/react-components";
export declare const copilotStudioBrand: BrandVariants;
/**
 * Shared font stack for Copilot Studio surfaces. Apply at the FluentProvider
 * boundary via `fontFamilyBase` (the theme factories intentionally do NOT bake
 * this in — see the Elevate parity note in `@automate/fn-theme`).
 */
export declare const COPILOT_STUDIO_FONT_FAMILY = "'Segoe UI Variable', 'Segoe UI Variable Text', 'Segoe UI Variable Display', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif";
