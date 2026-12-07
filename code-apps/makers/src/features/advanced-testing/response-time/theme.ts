import { webLightTheme, type Theme } from "@fluentui/react-components";
import { modelAssessmentTheme } from "../../model-assessment/theme/modelAssessmentTheme";
import { copilotStudioReviewLightTheme } from "../../agent-review-tool/agents-experience/components/copilotStudioReviewTheme";

/** Fluent's standard corner radii (buttons, dropdowns and inputs 4px), as in Agent Debugger. */
const FLUENT_RADII: Pick<Theme, "borderRadiusSmall" | "borderRadiusMedium" | "borderRadiusLarge" | "borderRadiusXLarge"> = {
  borderRadiusSmall: webLightTheme.borderRadiusSmall,
  borderRadiusMedium: webLightTheme.borderRadiusMedium,
  borderRadiusLarge: webLightTheme.borderRadiusLarge,
  borderRadiusXLarge: webLightTheme.borderRadiusXLarge,
};

/** Response Analyzer pages: the Advanced Testing brand and font with Fluent's standard corner radii. */
export const responseAnalyzerTheme: Theme = { ...modelAssessmentTheme, ...FLUENT_RADII };

/** Agents grid toolbar and the progress dialogs: the Agent Review Tool's colours, with the same font and radii. */
export const responseAnalyzerReviewTheme: Theme = { ...copilotStudioReviewLightTheme, fontFamilyBase: modelAssessmentTheme.fontFamilyBase, ...FLUENT_RADII };
