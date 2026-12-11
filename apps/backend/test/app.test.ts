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
})
