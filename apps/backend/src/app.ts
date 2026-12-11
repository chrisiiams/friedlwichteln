import Fastify from 'fastify'
import type { FastifyServerOptions } from 'fastify'
import type { HealthResponse } from '@friedlwichteln/shared'

export function createApp(options: FastifyServerOptions = {}) {
  const app = Fastify(options)

  app.get(
    '/api/health',
    { logLevel: 'warn' },
    async (): Promise<HealthResponse> => ({
      status: 'ok',
    }),
  )

  return app
}
