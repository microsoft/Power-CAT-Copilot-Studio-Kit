import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { offlineViewerPlugin } from './build/offline-viewer-plugin.ts';

export default defineConfig({
  plugins: [react(), offlineViewerPlugin()],
  test: {
    include: [
      'src/data/**/__tests__/**/*.test.ts',
      'src/features/agent-debugger/utils/__tests__/deep-link.test.ts',
      'src/features/agent-debugger/services/__tests__/snapshot-service.test.ts',
      'src/features/agent-debugger/services/__tests__/performance.test.ts',
      'src/features/agent-debugger/utils/analysis-report.test.ts',
      'src/features/agent-debugger/utils/analysis-html.test.ts',
      'src/features/agent-debugger/utils/transcript/extract-activity-text.test.ts',
      'src/features/agent-debugger/agent-analysis/lib/__tests__/focus.test.ts',
      'src/features/agent-debugger/agent-analysis/__tests__/ui.test.tsx',
      'src/features/agent-debugger/agent-analysis/__tests__/scan-start.test.tsx',
      'src/features/agent-debugger/agent-analysis/__tests__/environments.test.ts',
      'src/features/agent-inventory/**/__tests__/*.test.{ts,tsx}',
      'src/shared/services/__tests__/*.test.ts',
    ],
    environment: 'node',
  },
});
