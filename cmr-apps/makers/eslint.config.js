import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'generated']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    // Same levels as code-apps/makers, where ART comes from. These patterns need runtime changes.
    files: ['src/features/agent-review-tool/**/*.{ts,tsx}'],
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/use-memo': 'warn',
      'react-refresh/only-export-components': 'warn',
      // New in the ESLint 10 recommended set. code-apps/makers uses ESLint 9, so ART was never checked for them.
      'preserve-caught-error': 'warn',
      'no-useless-assignment': 'warn',
    },
  },
  {
    // Same as code-apps/makers: these unused bindings need runtime changes.
    files: [
      'src/features/agent-review-tool/review-core/rules/skill-runtime.rules.ts',
      'src/features/agent-review-tool/utils/complianceUtils.ts',
    ],
    rules: {
      '@typescript-eslint/no-unused-vars': 'warn',
    },
  },
])