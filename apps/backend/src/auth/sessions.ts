import { createHash, randomBytes } from 'node:crypto'
import { credentialSchema } from '@friedlwichteln/shared'
import type { PrismaClient } from '@prisma/client'

const sessionLifetimeSeconds = 8 * 60 * 60

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export function createSessions(
  db: PrismaClient,
  secure: boolean,
  passwordHash: string | undefined,
) {
  const name = secure ? '__Host-friedlwichteln-admin' : 'friedlwichteln-admin'
  const attributes = `Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`
  const credentialVersion = passwordHash ? digest(passwordHash) : ''

  return {
    read(cookie: string | undefined) {
      const prefix = `${name}=`
      const values = cookie
        ?.split(';')
        .map((part) => part.trim())
        .filter((part) => part.startsWith(prefix))
      if (values?.length !== 1) return
      const result = credentialSchema.safeParse(values[0].slice(prefix.length))
      return result.success ? digest(result.data) : undefined
    },
    async create(previous: string | undefined) {
      const token = randomBytes(32).toString('base64url')
      const now = new Date()
      await db.$transaction([
        db.adminSession.deleteMany({
          where: {
            OR: [
              { expiresAt: { lte: now } },
              { credentialVersion: { not: credentialVersion } },
              ...(previous ? [{ tokenHash: previous }] : []),
            ],
          },
        }),
        db.adminSession.create({
          data: {
            tokenHash: digest(token),
            credentialVersion,
            expiresAt: new Date(now.getTime() + sessionLifetimeSeconds * 1000),
          },
        }),
      ])
      return `${name}=${token}; Max-Age=${sessionLifetimeSeconds}; ${attributes}`
    },
    async isValid(tokenHash: string | undefined) {
      if (!tokenHash || !credentialVersion) return false
      return Boolean(
        await db.adminSession.findUnique({
          where: {
            tokenHash,
            credentialVersion,
            expiresAt: { gt: new Date() },
          },
          select: { tokenHash: true },
        }),
      )
    },
    async revoke(tokenHash: string | undefined) {
      if (tokenHash) await db.adminSession.deleteMany({ where: { tokenHash } })
      return `${name}=; Max-Age=0; ${attributes}`
    },
  }
}
