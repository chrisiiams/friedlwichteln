import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { PrismaClient } from '@prisma/client'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/auth/password.js'
import { createEventService } from '../src/domain/events.js'

const url = process.env.TEST_DATABASE_URL
if (!url || new URL(url).pathname !== '/friedlwichteln_test') {
  throw new Error(
    'TEST_DATABASE_URL must point to a dedicated friedlwichteln_test database',
  )
}
const db = new PrismaClient({ datasourceUrl: url })
const events = createEventService(db)
const password = 'Synthetic test passphrase'
const origin = 'https://friedlwichteln.test'
const eventIds: string[] = []
const sessionHashes: string[] = []
let passwordHash: string
let app: ReturnType<typeof createApp>
let photoDirectory: string

beforeAll(async () => {
  passwordHash = await hashPassword(password)
})
beforeEach(async () => {
  photoDirectory = await mkdtemp(join(tmpdir(), 'friedlwichteln-test-photos-'))
  app = createApp(
    {},
    { db, origin, passwordHash, secureCookies: true, photoDirectory },
  )
})
afterEach(async () => {
  await app.close()
  const where = { eventId: { in: eventIds } }
  await db.assignment.deleteMany({ where })
  await db.participant.deleteMany({ where })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.adminSession.deleteMany({
    where: { tokenHash: { in: sessionHashes } },
  })
  eventIds.length = 0
  sessionHashes.length = 0
  await rm(photoDirectory, { recursive: true, force: true })
})
afterAll(() => db.$disconnect())

async function login(previous?: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/admin/login',
    headers: previous ? { origin, cookie: previous } : { origin },
    payload: { password },
  })
  expect(response.statusCode).toBe(204)
  expect(response.headers['cache-control']).toBe('no-store')
  const header = String(response.headers['set-cookie'])
  const cookie = header.split(';')[0]
  expect(cookie).toMatch(/^__Host-friedlwichteln-admin=[A-Za-z0-9_-]{43}$/)
  expect(header).toContain('HttpOnly')
  expect(header).toContain('SameSite=Strict')
  expect(header).toContain('Secure')
  expect(header).toContain('Path=/')
  const tokenHash = createHash('sha256')
    .update(cookie.split('=')[1])
    .digest('hex')
  sessionHashes.push(tokenHash)
  return { cookie, tokenHash }
}

async function pair(names = ['Alex', 'Robin']) {
  const event = await events.createEvent('Synthetic event')
  eventIds.push(event.id)
  const [first, second] = await Promise.all(
    names.map((name) => events.addParticipant(event.id, name)),
  )
  await events.drawEvent(event.id)
  return { event, first, second }
}

function participant(
  path: string,
  token: string,
  method: 'GET' | 'POST' = 'GET',
) {
  return app.inject({
    method,
    url: `/api/participant/${path}`,
    headers: { authorization: `Bearer ${token}` },
  })
}

it('authenticates, rotates the session at login and invalidates it on logout', async () => {
  const first = await login()
  expect(
    await db.adminSession.findUnique({ where: { tokenHash: first.tokenHash } }),
  ).toBeTruthy()
  const second = await login(first.cookie)
  expect(second.cookie).not.toBe(first.cookie)
  const get = (cookie: string) =>
    app.inject({ url: '/api/admin/events', headers: { cookie } })
  expect((await get(first.cookie)).statusCode).toBe(401)
  expect((await get(second.cookie)).statusCode).toBe(200)
  const logout = await app.inject({
    method: 'POST',
    url: '/api/admin/logout',
    headers: { origin, cookie: second.cookie },
  })
  expect(logout.statusCode).toBe(204)
  expect(logout.headers['set-cookie']).toContain('Max-Age=0')
  expect((await get(second.cookie)).statusCode).toBe(401)
})

it('rejects expired sessions and invalidates old sessions after a password change', async () => {
  const expired = await login()
  await db.adminSession.update({
    where: { tokenHash: expired.tokenHash },
    data: { expiresAt: new Date(0) },
  })
  expect(
    (
      await app.inject({
        url: '/api/admin/events',
        headers: { cookie: expired.cookie },
      })
    ).statusCode,
  ).toBe(401)

  const current = await login()
  const next = createApp(
    {},
    {
      db,
      origin,
      passwordHash: await hashPassword('Another synthetic password'),
      secureCookies: true,
    },
  )
  try {
    expect(
      (
        await next.inject({
          url: '/api/admin/events',
          headers: { cookie: current.cookie },
        })
      ).statusCode,
    ).toBe(401)
  } finally {
    await next.close()
  }
})

it('rejects missing and foreign origins, unauthenticated management and forgery on logout', async () => {
  const { cookie } = await login()
  for (const badOrigin of [undefined, 'null', 'https://evil.test']) {
    const headers =
      badOrigin === undefined ? { cookie } : { origin: badOrigin, cookie }
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/admin/login',
          headers,
          payload: { password },
        })
      ).statusCode,
    ).toBe(403)
    expect(
      (await app.inject({ method: 'POST', url: '/api/admin/logout', headers }))
        .statusCode,
    ).toBe(403)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/admin/events',
          headers,
          payload: { name: 'No' },
        })
      ).statusCode,
    ).toBe(403)
  }
  expect(
    (await app.inject({ url: '/api/admin/events', headers: { cookie } }))
      .statusCode,
  ).toBe(200)
  expect((await app.inject({ url: '/api/admin/events' })).statusCode).toBe(401)
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/api/admin/events',
        headers: { origin },
        payload: { name: 'No' },
      })
    ).statusCode,
  ).toBe(401)
})

it('rate limits invalid logins even when forwarded addresses change', async () => {
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/login',
      headers: { origin, 'x-forwarded-for': `192.0.2.${attempt + 1}` },
      payload: { password: 'incorrect' },
    })
    expect(response.statusCode).toBe(attempt < 5 ? 401 : 429)
    if (attempt === 5) expect(response.headers['retry-after']).toBeDefined()
  }
})

it('validates bodies, parameters and size and restricts cross-origin access', async () => {
  const { cookie } = await login()
  expect(
    (
      await app.inject({ url: '/api/admin/events/bad-id', headers: { cookie } })
    ).json(),
  ).toEqual({
    error: { code: 'INVALID_REQUEST', message: 'Request validation failed' },
  })
  for (const name of ['', ' ', 'x'.repeat(121)]) {
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/admin/events',
          headers: { origin, cookie },
          payload: { name },
        })
      ).statusCode,
    ).toBe(400)
  }
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/api/admin/events',
        headers: { origin, cookie },
        payload: { name: 'x'.repeat(9000) },
      })
    ).statusCode,
  ).toBe(413)
  expect(
    (
      await app.inject({
        method: 'OPTIONS',
        url: '/api/admin/events',
        headers: {
          origin: 'https://evil.test',
          'access-control-request-method': 'POST',
        },
      })
    ).headers['access-control-allow-origin'],
  ).toBeUndefined()
})

it('limits participant traffic without storing unbounded per-token counters', async () => {
  for (let attempt = 0; attempt < 300; attempt++) {
    expect((await app.inject({ url: '/api/participant/me' })).statusCode).toBe(
      401,
    )
  }
  expect((await app.inject({ url: '/api/participant/me' })).statusCode).toBe(
    429,
  )
})

it('binds participant reads and reveals to the bearer token and keeps GET read-only', async () => {
  const { first } = await pair()
  const { first: outsider } = await pair(['Kim', 'Sam'])
  expect((await participant('me', first.token)).json()).toEqual({
    participantName: 'Alex',
    eventName: 'Synthetic event',
    eventStatus: 'DRAWN',
    hasRevealed: false,
  })
  expect((await participant('progress', first.token)).json()).toEqual({
    total: 2,
    revealed: 0,
  })
  expect((await participant('reveal', first.token)).statusCode).toBe(404)
  expect(
    (await app.inject({ url: `/api/participant/me?token=${first.token}` }))
      .statusCode,
  ).toBe(400)
  expect((await participant('me', 'invalid')).statusCode).toBe(401)
  expect((await participant('me', 'a'.repeat(43))).statusCode).toBe(401)
  const reveal = await participant('reveal', first.token, 'POST')
  expect(reveal.statusCode).toBe(200)
  expect(reveal.headers['cache-control']).toBe('no-store')
  expect(reveal.json()).toEqual({
    recipientName: 'Robin',
    firstRevealedAt: expect.any(String),
  })
  expect((await participant('reveal', first.token, 'POST')).json()).toEqual(
    reveal.json(),
  )
  expect((await participant('progress', first.token)).json()).toEqual({
    total: 2,
    revealed: 1,
  })
  expect((await participant('progress', outsider.token)).json()).toEqual({
    total: 2,
    revealed: 0,
  })
  expect(
    (await participant('reveal', outsider.token, 'POST')).json().recipientName,
  ).toBe('Sam')
})

it('manages the lifecycle over HTTP and excludes mappings and sensitive Prisma fields', async () => {
  const { cookie } = await login()
  const headers = { origin, cookie }
  const created = await app.inject({
    method: 'POST',
    url: '/api/admin/events',
    headers,
    payload: { name: 'Family' },
  })
  expect(created.statusCode).toBe(201)
  const id = created.json().id as string
  eventIds.push(id)
  const path = `/api/admin/events/${id}`
  const post = (suffix: string) =>
    app.inject({ method: 'POST', url: path + suffix, headers })
  const add = async (name: string) => {
    const response = await app.inject({
      method: 'POST',
      url: path + '/participants',
      headers,
      payload: { name },
    })
    expect(response.statusCode).toBe(201)
    expect(response.json()).toEqual({
      participant: { id: expect.any(String), eventId: id, name },
      token: expect.any(String),
    })
    return response.json<{ participant: { id: string }; token: string }>()
  }
  const alex = await add('Alex')
  const robin = await add('Robin')
  const temp = await add('Temporary')
  expect(
    (
      await app.inject({
        method: 'DELETE',
        url: path + '/participants/' + temp.participant.id,
        headers,
      })
    ).statusCode,
  ).toBe(204)
  const { first: foreign } = await pair()
  expect(
    (await post('/participants/' + foreign.participant.id + '/rotate-token'))
      .statusCode,
  ).toBe(404)
  expect(
    (await app.inject({ url: '/api/admin/events/' + randomUUID(), headers }))
      .statusCode,
  ).toBe(404)
  expect((await participant('reveal', alex.token, 'POST')).statusCode).toBe(409)
  const rotated = await post(
    '/participants/' + alex.participant.id + '/rotate-token',
  )
  expect(rotated.json()).toEqual({ token: expect.any(String) })
  expect((await participant('me', alex.token)).statusCode).toBe(401)
  expect((await post('/draw')).json().status).toBe('DRAWN')
  expect((await post('/draw')).statusCode).toBe(409)
  expect(
    (
      await app.inject({
        method: 'DELETE',
        url: path + '/participants/' + robin.participant.id,
        headers,
      })
    ).statusCode,
  ).toBe(409)
  const detail = await app.inject({ url: path, headers })
  expect(detail.statusCode).toBe(200)
  expect(detail.json()).toEqual({
    id,
    name: 'Family',
    status: 'DRAWN',
    createdAt: expect.any(String),
    updatedAt: expect.any(String),
    participants: [
      {
        id: alex.participant.id,
        name: 'Alex',
        hasRevealed: false,
        firstRevealedAt: null,
        hasPhoto: false,
      },
      {
        id: robin.participant.id,
        name: 'Robin',
        hasRevealed: false,
        firstRevealedAt: null,
        hasPhoto: false,
      },
    ],
  })
  const list = await app.inject({ url: '/api/admin/events', headers })
  expect(list.json()).toContainEqual({
    id,
    name: 'Family',
    status: 'DRAWN',
    createdAt: expect.any(String),
    updatedAt: expect.any(String),
  })
  expect((await post('/close')).json().status).toBe('CLOSED')
  expect((await participant('me', rotated.json().token)).statusCode).toBe(401)
  expect((await participant('progress', robin.token)).statusCode).toBe(401)
  expect((await participant('reveal', robin.token, 'POST')).statusCode).toBe(
    401,
  )
})
function photoUpload(
  path: string,
  buffer: Buffer,
  auth: { origin?: string; cookie?: string },
) {
  const boundary = 'fixture-photo-upload'
  const headers = {
    ...auth,
    'content-type': 'multipart/form-data; boundary=' + boundary,
  }
  const payload = Buffer.concat([
    Buffer.from(
      '--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="photo"; filename="synthetic.png"\r\nContent-Type: image/png\r\n\r\n',
    ),
    buffer,
    Buffer.from('\r\n--' + boundary + '--\r\n'),
  ])
  return app.inject({ method: 'PUT', url: path, headers, payload })
}

it('validates, replaces and deletes private photos and serves only the revealed recipient', async () => {
  const { event, first, second } = await pair()
  const { first: outsider } = await pair()
  const path = '/api/admin/events/' + event.id + '/participants/'
  const target = path + second.participant.id + '/photo'
  const { cookie } = await login()
  const headers = { origin, cookie }
  const fixture = await sharp({
    create: { width: 1400, height: 700, channels: 3, background: '#2c6579' },
  })
    .withMetadata()
    .png()
    .toBuffer()
  expect((await photoUpload(target, fixture, { origin })).statusCode).toBe(401)
  expect(
    (
      await photoUpload(target, fixture, {
        cookie,
        origin: 'https://other.test',
      })
    ).statusCode,
  ).toBe(403)
  expect(
    (
      await photoUpload(
        target,
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
        headers,
      )
    ).statusCode,
  ).toBe(400)
  expect(
    (await photoUpload(target, fixture.subarray(0, 20), headers)).statusCode,
  ).toBe(400)
  expect(
    (await photoUpload(target, Buffer.alloc(4 * 1024 * 1024 + 30), headers))
      .statusCode,
  ).toBe(413)
  const excessive = await sharp({
    create: { width: 4200, height: 4000, channels: 3, background: '#745b3d' },
  })
    .png()
    .toBuffer()
  expect((await photoUpload(target, excessive, headers)).statusCode).toBe(400)
  expect(
    (
      await photoUpload(
        path + outsider.participant.id + '/photo',
        fixture,
        headers,
      )
    ).statusCode,
  ).toBe(404)
  expect(await readdir(photoDirectory)).toEqual([])
  expect((await photoUpload(target, fixture, headers)).statusCode).toBe(204)
  const firstFiles = await readdir(photoDirectory)
  expect(firstFiles).toHaveLength(1)
  expect((await participant('recipient-photo', first.token)).statusCode).toBe(
    409,
  )
  expect(
    (await participant('recipient-photo', 'x'.repeat(43))).statusCode,
  ).toBe(401)
  expect(
    (
      await participant(
        'recipient-photo?participantId=' + second.participant.id,
        first.token,
      )
    ).statusCode,
  ).toBe(400)
  await events.revealAssignment(first.token)
  await events.revealAssignment(second.token)
  const image = await participant('recipient-photo', first.token)
  expect(image.statusCode).toBe(200)
  expect(image.headers).toMatchObject({
    'content-type': 'image/webp',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  const metadata = await sharp(image.rawPayload).metadata()
  expect(metadata).toMatchObject({ width: 1280, height: 640, format: 'webp' })
  expect(metadata.exif).toBeUndefined()
  expect(metadata.icc).toBeUndefined()
  expect((await participant('recipient-photo', second.token)).statusCode).toBe(
    404,
  )
  expect((await photoUpload(target, fixture, headers)).statusCode).toBe(204)
  const replaced = await readdir(photoDirectory)
  expect(replaced).toHaveLength(1)
  expect(replaced).not.toEqual(firstFiles)
  expect(
    (await app.inject({ method: 'DELETE', url: target, headers })).statusCode,
  ).toBe(204)
  expect(await readdir(photoDirectory)).toEqual([])
  expect((await participant('recipient-photo', first.token)).statusCode).toBe(
    404,
  )
  await events.closeEvent(event.id)
  expect((await participant('recipient-photo', first.token)).statusCode).toBe(
    401,
  )
})

it('keeps disk and database in sync when replacing and deleting concurrently', async () => {
  const { event, first, second } = await pair()
  const { cookie } = await login()
  const headers = { origin, cookie }
  const target = `/api/admin/events/${event.id}/participants/${second.participant.id}/photo`
  const fixture = await sharp({
    create: { width: 64, height: 48, channels: 3, background: '#2c6579' },
  })
    .png()
    .toBuffer()
  expect((await photoUpload(target, fixture, headers)).statusCode).toBe(204)
  await events.revealAssignment(first.token)

  const [replacement, deletion, read] = await Promise.all([
    photoUpload(target, fixture, headers),
    app.inject({ method: 'DELETE', url: target, headers }),
    participant('recipient-photo', first.token),
  ])
  expect(replacement.statusCode).toBe(204)
  expect(deletion.statusCode).toBe(204)
  expect([200, 404]).toContain(read.statusCode)

  const row = await db.participant.findUniqueOrThrow({
    where: { id: second.participant.id },
    select: { photoKey: true },
  })
  expect(await readdir(photoDirectory)).toEqual(
    row.photoKey ? [row.photoKey + '.webp'] : [],
  )
  expect((await participant('recipient-photo', first.token)).statusCode).toBe(
    row.photoKey ? 200 : 404,
  )
})

it('serves only the bearer participant photo before reveal and blocks closed events', async () => {
  const event = await events.createEvent('Synthetic profile event')
  eventIds.push(event.id)
  const alex = await events.addParticipant(event.id, 'Alex')
  const robin = await events.addParticipant(event.id, 'Robin')
  const { cookie } = await login()
  const path = `/api/admin/events/${event.id}/participants/${alex.participant.id}/photo`
  const fixture = await sharp({
    create: { width: 43, height: 32, channels: 3, background: '#146080' },
  })
    .png()
    .toBuffer()
  expect(
    (await photoUpload(path, fixture, { origin, cookie })).statusCode,
  ).toBe(204)

  expect(
    (await app.inject({ url: '/api/participant/me/photo' })).statusCode,
  ).toBe(401)
  expect((await participant('me/photo', 'x'.repeat(43))).statusCode).toBe(401)
  expect((await participant('me/photo', robin.token)).statusCode).toBe(404)
  expect(
    (
      await participant(
        'me/photo?participantId=' + alex.participant.id,
        robin.token,
      )
    ).statusCode,
  ).toBe(400)

  const photo = await participant('me/photo', alex.token)
  expect(photo.statusCode).toBe(200)
  expect(photo.headers).toMatchObject({
    'content-type': 'image/webp',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  expect(await sharp(photo.rawPayload).metadata()).toMatchObject({
    width: 43,
    height: 32,
  })
  await events.drawEvent(event.id)
  expect((await participant('me/photo', alex.token)).statusCode).toBe(200)
  expect((await participant('recipient-photo', robin.token)).statusCode).toBe(
    409,
  )
  expect((await participant('me', alex.token)).json().hasRevealed).toBe(false)
  const rotated = await events.rotateInvitationToken(
    event.id,
    alex.participant.id,
  )
  expect((await participant('me/photo', alex.token)).statusCode).toBe(401)
  await events.closeEvent(event.id)
  expect((await participant('me/photo', rotated.token)).statusCode).toBe(401)
})
