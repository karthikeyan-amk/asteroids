import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1000 },
  test: { include: ['tests/web/**/*.test.ts'] },
  plugins: [{
    // Counts visits to the published game. Playing it on your own computer is not counted.
    name: 'count-visits',
    apply: 'build',
    transformIndexHtml: () => [{
      tag: 'script',
      attrs: { type: 'module', src: 'https://static.cloudflareinsights.com/beacon.min.js', 'data-cf-beacon': '{"token": "a584c4bb9ef94604aa9be99ce2194e16"}' },
      injectTo: 'body',
    }],
  }],
})
