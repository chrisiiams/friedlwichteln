import { defineConfig, devices } from '@playwright/test'
import { randomBytes, scryptSync } from 'node:crypto'
import { resolve } from 'node:path'

function testPort(value: string | undefined, fallback: number) {
  const port = value === undefined ? fallback : Number(value)
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Invalid test port')
  return port
}

const frontendPort = testPort(process.env.TEST_FRONTEND_PORT, 5173)
const backendPort = testPort(process.env.TEST_BACKEND_PORT, 3001)
const baseURL = 'http://127.0.0.1:' + frontendPort
const testDatabase = process.env.TEST_DATABASE_URL
if (testDatabase && new URL(testDatabase).pathname !== '/friedlwichteln_test') {
  throw new Error('Use a dedicated friedlwichteln_test database')
}
const salt = randomBytes(16)
const key = testDatabase
  ? scryptSync('Local synthetic browser test password', salt, 32, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    })
  : undefined

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL },
  projects: [{ name: 'chromium-mobile', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command:
      frontendPort === 5173
        ? 'npm run dev'
        : `npm run db:generate && npm run build -w @friedlwichteln/shared && concurrently -k "npm run dev:backend" "npm run dev -w @friedlwichteln/frontend -- --port ${frontendPort}"`,
    url: `${baseURL}/api/health`,
    env: {
      HOST: '127.0.0.1',
      PORT: String(backendPort),
      API_PROXY_TARGET: 'http://127.0.0.1:' + backendPort,
      ...(testDatabase && key
        ? {
            DATABASE_URL: testDatabase,
            ADMIN_PASSWORD_HASH: `scrypt-v1:${salt.toString('hex')}:${key.toString('hex')}`,
            APP_ORIGIN: baseURL,
            PHOTO_STORAGE_DIR: resolve('.work/e2e-photos'),
          }
        : {}),
    },
    timeout: 60_000,
  },
})
