import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['apps/backend/test/**/*.integration.ts'],
    fileParallelism: false,
  },
})
