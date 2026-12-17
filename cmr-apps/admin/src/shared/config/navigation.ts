import { lazy } from 'react';
import type { NavigationConfig } from '../types/navigation';
import { BrainSparkle20Regular, BrainSparkle20Filled } from '@fluentui/react-icons';

export const navigationConfig: NavigationConfig = {
  sections: [
    {
      id: 'administration',
      label: 'Administration',
      routes: [
        {
          path: '/agent-debugger',
          label: 'Agent Debugger',
          iconRegular: BrainSparkle20Regular,
          iconFilled: BrainSparkle20Filled,
          section: 'administration',
          component: lazy(() => import('../../features/agent-debugger/AgentDebugger')),
        },
      ],
    },
  ],
};
