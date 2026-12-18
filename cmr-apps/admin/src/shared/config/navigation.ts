import { lazy } from 'react';
import type { NavigationConfig } from '../types/navigation';
import { BrainSparkle20Regular, BrainSparkle20Filled, Grid20Regular, Grid20Filled } from '@fluentui/react-icons';

export const navigationConfig: NavigationConfig = {
  sections: [
    {
      id: 'administration',
      label: 'Administration',
      routes: [
        {
          path: '/agent-inventory/*',
          label: 'Agent Inventory',
          iconRegular: Grid20Regular,
          iconFilled: Grid20Filled,
          section: 'administration',
          component: lazy(() => import('../../features/agent-inventory/AgentInventoryPage')),
        },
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
