import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    include: [
      'src/features/agent-review-tool/**/__tests__/**/*.test.ts',
      'src/features/agent-review-tool/**/*.test.ts',
      'src/data/**/__tests__/**/*.test.ts',
      'src/features/agent-change-tracker/**/__tests__/**/*.test.ts',
      'src/shared/utils/featureSetupDependencies.test.ts',
    ],
    environment: 'node',
  },
});