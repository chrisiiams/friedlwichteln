import { defineConfig, devices } from '@playwright/test'
import { randomBytes, scryptSync } from 'node:crypto'
import { resolve } from 'node:path'

function testPort(value: string | undefined, fallback: number) {
  const port = value === undefined ? fallback : Number(value)
  if (!Number.isInteger(port) || port < 1024 || port > 65533)
    throw new Error('Invalid test port')
  return port
}

const frontendPort = testPort(process.env.TEST_FRONTEND_PORT, 5173)
const backendPort = testPort(process.env.TEST_BACKEND_PORT, 3001)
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

const browsers = [
  { name: 'chromium', use: { ...devices['Pixel 7'] } },
  {
    name: 'firefox',
    use: {
      ...devices['Desktop Firefox'],
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    },
  },
  { name: 'webkit', use: { ...devices['iPhone 13'] } },
] as const
const selected = process.env.TEST_BROWSER
const targets = browsers.flatMap((browser, index) => {
  if (selected && browser.name !== selected) return []
  const frontend = frontendPort + index
  const backend = backendPort + index
  return [
    { ...browser, frontend, backend, baseURL: 'http://127.0.0.1:' + frontend },
  ]
})
if (
  !targets.length ||
  new Set(targets.flatMap(({ frontend, backend }) => [frontend, backend]))
    .size !==
    2 * targets.length
)
  throw new Error('Invalid browser or overlapping test ports')

export default defineConfig({
  testDir: './tests/e2e',
  workers: 4,
  projects: targets.map(({ name, use, baseURL }) => ({
    name,
    use: { ...use, baseURL },
  })),
  webServer: [
    ...targets.map(({ backend, baseURL, name }) => ({
      command: 'node apps/backend/dist/server.js',
      url:
        'http://127.0.0.1:' +
        backend +
        '/api/' +
        (testDatabase ? 'ready' : 'health'),
      env: {
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: String(backend),
        DATABASE_URL: testDatabase ?? '',
        ADMIN_PASSWORD_HASH: key
          ? `scrypt-v1:${salt.toString('hex')}:${key.toString('hex')}`
          : '',
        APP_ORIGIN: baseURL,
        PHOTO_STORAGE_DIR: resolve(
          '.work/e2e-photos',
          salt.toString('hex'),
          name,
        ),
      },
      timeout: 60000,
    })),
    ...targets.map(({ frontend, backend, baseURL }) => ({
      command: `npm run dev -w @friedlwichteln/frontend -- --port ${frontend}`,
      url: `${baseURL}/api/${testDatabase ? 'ready' : 'health'}`,
      env: { API_PROXY_TARGET: 'http://127.0.0.1:' + backend },
      timeout: 60000,
    })),
  ],
})
