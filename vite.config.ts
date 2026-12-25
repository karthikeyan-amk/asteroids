import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1000 },
  test: { include: ['tests/web/**/*.test.ts'] },
})
