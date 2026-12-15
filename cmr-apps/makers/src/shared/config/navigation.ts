import { lazy } from 'react';
import type { NavigationConfig } from '../types/navigation';
import {
  CodeTextEdit20Regular,
  CodeTextEdit20Filled,
} from '@fluentui/react-icons';

export const navigationConfig: NavigationConfig = {
  sections: [
    {
      id: 'productivity',
      label: 'Productivity',
      routes: [
        {
          path: '/agent-review-tool',
          label: 'Agent Review Tool',
          iconRegular: CodeTextEdit20Regular,
          iconFilled: CodeTextEdit20Filled,
          section: 'productivity',
          component: lazy(() => import('../../features/agent-review-tool/AgentReviewToolPage')),
        },
      ],
    },
  ],
};