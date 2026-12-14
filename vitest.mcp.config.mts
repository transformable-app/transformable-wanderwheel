import { defineConfig } from 'vitest/config'
import tsconfigPaths from 'vite-tsconfig-paths'

// These checks do not need the React Fast Refresh plugin used by the main suite.
export default defineConfig({
  plugins: [tsconfigPaths()],
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/int/mcpAPIKeys.int.spec.ts', 'tests/unit/mcpAPIKeys.spec.ts'],
  },
})
