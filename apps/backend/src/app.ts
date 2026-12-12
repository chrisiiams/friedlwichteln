import Fastify, { LogController } from 'fastify'
import type { FastifyServerOptions } from 'fastify'
import type { HealthResponse } from '@friedlwichteln/shared'
import { registerApi, type ApiOptions } from './routes/api.js'
import { registerErrors } from './routes/errors.js'

export function createApp(
  options: FastifyServerOptions = {},
  api?: ApiOptions,
) {
  const app = Fastify({
    ...options,
    bodyLimit: 8192,
    requestTimeout: 30000,
    trustProxy: false,
    logController: new LogController({ disableRequestLogging: true }),
  })
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
  })
  registerErrors(app)
  if (api) registerApi(app, api)

  app.get(
    '/api/health',
    { logLevel: 'warn' },
    async (): Promise<HealthResponse> => ({
      status: 'ok',
    }),
  )
  let probe: Promise<boolean> | undefined
  app.get('/api/ready', { logLevel: 'warn' }, async (_request, reply) => {
    if (api) {
      probe ??= api.db.$queryRaw`SELECT 1`
        .then(
          () => true,
          () => false,
        )
        .finally(() => {
          probe = undefined
        })
      if (await probe) return { status: 'ok' }
    }
    return reply.code(503).send({ status: 'unavailable' })
  })

  return app
}
