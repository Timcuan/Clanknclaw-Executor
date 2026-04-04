import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    server: {
      deps: {
        // zod v4 is ESM-only; inline it so vitest's transform can handle it correctly
        inline: ['zod'],
      },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json'],
    },
  },
})
