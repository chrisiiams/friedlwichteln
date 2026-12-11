import { z } from 'zod'
import { originSchema } from '@friedlwichteln/shared'
import { passwordHashPattern } from './auth/password.js'

const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
    ADMIN_PASSWORD_HASH: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().regex(passwordHashPattern).optional(),
    ),
    APP_ORIGIN: originSchema.optional(),
    PHOTO_STORAGE_DIR: z.string().trim().min(1).optional(),
  })
  .superRefine((env, context) => {
    if (env.ADMIN_PASSWORD_HASH && !env.DATABASE_URL) {
      context.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'Required for administrator authentication',
      })
    }
    if (
      env.ADMIN_PASSWORD_HASH &&
      env.NODE_ENV === 'production' &&
      !env.APP_ORIGIN?.startsWith('https://')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['APP_ORIGIN'],
        message: 'Production origin must use HTTPS',
      })
    }
    if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
      context.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'Required in production',
      })
    }
  })

export function readEnvironment(source: NodeJS.ProcessEnv) {
  const result = environmentSchema.safeParse(source)
  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path.join('.'))),
    ]
    throw new Error(`Invalid environment variables: ${keys.join(', ')}`)
  }
  return result.data
}
