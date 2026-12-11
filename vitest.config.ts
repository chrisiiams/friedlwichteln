import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['apps/{backend,frontend}/test/**/*.test.ts'] },
})
