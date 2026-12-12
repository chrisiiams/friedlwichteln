import { createApp } from './app.js'
import { readEnvironment } from './env.js'
import { PrismaClient } from '@prisma/client'

class DatabaseStartupError extends Error {}

async function start() {
  const env = readEnvironment(process.env)
  const db = env.DATABASE_URL
    ? new PrismaClient({ datasourceUrl: env.DATABASE_URL })
    : undefined
  const app = createApp(
    {
      logger: {
        redact: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          'headers.authorization',
          'headers.cookie',
          'headers["set-cookie"]',
          'password',
          'token',
          'tokenHash',
          'invitationTokenHash',
          'body.password',
          'body.token',
          'body.tokenHash',
          'body.invitationTokenHash',
        ],
      },
    },
    db
      ? {
          db,
          origin: env.APP_ORIGIN ?? 'http://127.0.0.1:5173',
          secureCookies: env.NODE_ENV === 'production',
          passwordHash: env.ADMIN_PASSWORD_HASH,
          photoDirectory: env.PHOTO_STORAGE_DIR,
        }
      : undefined,
  )
  if (db) app.addHook('onClose', () => db.$disconnect())
  if (db) {
    try {
      await db.$queryRaw`SELECT "Participant"."photoKey", "AdminSession"."credentialVersion"
        FROM "Event", "Participant", "Assignment", "AdminSession" LIMIT 0`
    } catch {
      await db.$disconnect().catch(() => undefined)
      throw new DatabaseStartupError(
        'Database startup check failed. Verify DATABASE_URL, start PostgreSQL and apply migrations.',
      )
    }
  } else {
    app.log.warn('Test health-only mode. Application API is disabled.')
  }
  if (!env.ADMIN_PASSWORD_HASH)
    app.log.warn(
      'Administration login is disabled. Set ADMIN_PASSWORD_HASH to enable it.',
    )

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void app.close().catch((error: unknown) => {
        app.log.error(
          { errorType: error instanceof Error ? error.name : 'unknown' },
          'Backend shutdown failed',
        )
        process.exitCode = 1
      })
    })
  }

  await app.listen({ host: env.HOST, port: env.PORT })
}

void start().catch((error: unknown) => {
  const message =
    error instanceof DatabaseStartupError ||
    (error instanceof Error &&
      error.message.startsWith('Invalid environment variables:'))
      ? error.message
      : 'Backend startup failed'
  console.error(message)
  process.exitCode = 1
})
