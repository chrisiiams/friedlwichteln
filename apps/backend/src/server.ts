import { createApp } from './app.js'
import { readEnvironment } from './env.js'

async function start() {
  const env = readEnvironment(process.env)
  const app = createApp({ logger: true })

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void app.close().catch((error: unknown) => {
        app.log.error(error)
        process.exitCode = 1
      })
    })
  }

  await app.listen({ host: env.HOST, port: env.PORT })
}

void start().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Backend startup failed',
  )
  process.exitCode = 1
})
