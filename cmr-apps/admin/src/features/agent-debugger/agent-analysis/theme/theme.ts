// Copilot Studio theme. Import { copilotTheme } and pass it to a single <FluentProvider theme={copilotTheme}>.
import { copilotStudioTheme, COPILOT_STUDIO_FONT_FAMILY } from "./copilotstudio-theme/index.js";

export const copilotTheme = { ...copilotStudioTheme.light, fontFamilyBase: COPILOT_STUDIO_FONT_FAMILY };
