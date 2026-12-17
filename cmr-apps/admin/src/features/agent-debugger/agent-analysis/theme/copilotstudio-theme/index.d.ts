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
export { copilotStudioTheme, createCopilotStudioLightTheme, createCopilotStudioDarkTheme, createCopilotStudioHighContrastTheme, type CopilotStudioThemeMode, } from "./theme.js";
export { copilotStudioTokens, type CopilotStudioTokens } from "./tokens.js";
export { copilotStudioBrand, COPILOT_STUDIO_FONT_FAMILY } from "./brand.js";
