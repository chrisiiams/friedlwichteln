import { healthResponseSchema } from '@friedlwichteln/shared'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { readEnvironment } from '../src/env.js'

const app = createApp()
afterEach(async () => {
  await app.close()
})

it('serves the shared health contract', async () => {
  const response = await app.inject({ method: 'GET', url: '/api/health' })
  expect(response.statusCode).toBe(200)
  expect(healthResponseSchema.parse(response.json())).toEqual({ status: 'ok' })
})

describe('backend environment', () => {
  it('defaults to loopback in local development', () => {
    expect(readEnvironment({})).toMatchObject({ HOST: '127.0.0.1', PORT: 3001 })
  })

  it('requires a PostgreSQL URL in production', () => {
    expect(() => readEnvironment({ NODE_ENV: 'production' })).toThrow(
      'DATABASE_URL',
    )
    expect(() =>
      readEnvironment({ DATABASE_URL: 'https://example.test' }),
    ).toThrow('DATABASE_URL')
    expect(
      readEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db:5432/friedlwichteln',
      }).NODE_ENV,
    ).toBe('production')
  })

  it('reports invalid field names without echoing raw values', () => {
    expect(() => readEnvironment({ PORT: 'secret-value' })).toThrow(
      /^Invalid environment variables: PORT$/,
    )
  })

  it('requires a canonical HTTPS origin for production administrator access', () => {
    const config = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://db:5432/friedlwichteln',
      ADMIN_PASSWORD_HASH: `scrypt-v1:${'0'.repeat(32)}:${'0'.repeat(64)}`,
    }
    for (const APP_ORIGIN of [
      undefined,
      'not a URL',
      'https://example.test/',
      'http://example.test',
    ]) {
      expect(() => readEnvironment({ ...config, APP_ORIGIN })).toThrow(
        /^Invalid environment variables: APP_ORIGIN$/,
      )
    }
    expect(
      readEnvironment({ ...config, APP_ORIGIN: 'https://example.test' })
        .APP_ORIGIN,
    ).toBe('https://example.test')
  })
})
