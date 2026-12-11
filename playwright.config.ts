import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5173'

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL },
  projects: [{ name: 'chromium-mobile', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: 'npm run dev',
    url: `${baseURL}/api/health`,
    env: {
      HOST: '127.0.0.1',
      PORT: '3001',
      API_PROXY_TARGET: 'http://127.0.0.1:3001',
    },
    timeout: 60_000,
  },
})
