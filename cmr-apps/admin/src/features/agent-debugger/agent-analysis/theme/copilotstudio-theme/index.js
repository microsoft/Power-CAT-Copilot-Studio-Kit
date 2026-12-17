/**
 * @copilotstudio/theme — the design-team-owned Fluent UI v9 theme + design
 * token catalogue for Copilot Studio surfaces.
 *
 * NOT a component library. Two things ship here:
 *   1. A Fluent theme  → drop into `FluentProvider`, components auto-style.
 *   2. A token catalogue → raw named values for the rare custom-CSS case.
 *
 * See README.md for the two-tier usage model.
 */
// ─── Theme (Tier 1: FluentProvider styles everything) ───────────────────────
export { copilotStudioTheme, createCopilotStudioLightTheme, createCopilotStudioDarkTheme, createCopilotStudioHighContrastTheme } from "./theme.js";
// ─── Tokens (Tier 2: raw values for custom CSS) ─────────────────────────────
export { copilotStudioTokens } from "./tokens.js";
// ─── Primitives (advanced) ──────────────────────────────────────────────────
export { copilotStudioBrand, COPILOT_STUDIO_FONT_FAMILY } from "./brand.js";
