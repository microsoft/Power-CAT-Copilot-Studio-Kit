import { makeStyles, tokens } from '@fluentui/react-components';
import { copilotStudioReviewLightTheme } from '../../agent-review-tool/agents-experience/components/copilotStudioReviewTheme';

/** Gives inputs, selects and dropdowns the Agent Review search box corners instead of the 12px card radius. */
export const fieldCorners = { '--borderRadiusMedium': copilotStudioReviewLightTheme.borderRadiusMedium };

export const useAssessmentSelectStyles = makeStyles({
  select: {
    ...fieldCorners,
    minWidth: 0,
    width: '100%',
    // Fluent Select's gradient grows with the corner radius; retain only the focus stroke.
    '&::after': {
      clipPath: `inset(calc(100% - ${tokens.strokeWidthThick}) 0 0 0)`,
    },
  },
});