import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

export const passwordHashPattern = /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      Buffer.from(salt, 'hex'),
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error)
        else resolve(key)
      },
    )
  })
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `scrypt-v1:${salt}:${(await derive(password, salt)).toString('hex')}`
}

export async function verifyPassword(password: string, hash: string) {
  if (!passwordHashPattern.test(hash)) return false
  const [, salt, key] = hash.split(':')
  return timingSafeEqual(await derive(password, salt), Buffer.from(key, 'hex'))
}
