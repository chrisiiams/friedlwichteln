import { createHash } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { afterAll, afterEach, expect, it } from 'vitest'
import { createEventService } from '../src/domain/events.js'

const url = process.env.TEST_DATABASE_URL
if (!url || new URL(url).pathname !== '/friedlwichteln_test') {
  throw new Error(
    'TEST_DATABASE_URL must point to a dedicated friedlwichteln_test database',
  )
}

const db = new PrismaClient({ datasourceUrl: url })
const events = createEventService(db)
const eventIds: string[] = []

async function createEvent() {
  const event = await events.createEvent('Synthetic event')
  eventIds.push(event.id)
  return event
}

async function setupPair() {
  const event = await createEvent()
  const alex = await events.addParticipant(event.id, 'Alex')
  const robin = await events.addParticipant(event.id, 'Robin')
  return { event, alex, robin }
}

afterEach(async () => {
  const where = { eventId: { in: eventIds } }
  await db.assignment.deleteMany({ where })
  await db.participant.deleteMany({ where })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  eventIds.length = 0
})
afterAll(() => db.$disconnect())

it('stores only the token hash and rejects malformed and unknown tokens', async () => {
  const { alex } = await setupPair()
  expect(Buffer.from(alex.token, 'base64url')).toHaveLength(32)
  expect(alex.participant).not.toHaveProperty('invitationTokenHash')
  const row = await db.participant.findUniqueOrThrow({
    where: { id: alex.participant.id },
  })
  expect(row.invitationTokenHash).toBe(
    createHash('sha256').update(alex.token).digest('hex'),
  )
  for (const token of ['malformed', 'A'.repeat(43)]) {
    await expect(events.revealAssignment(token)).rejects.toMatchObject({
      code: 'INVALID_INVITATION',
    })
  }
})

it('preserves the first timestamp across simultaneous and repeated reveals and token rotation', async () => {
  const { event, alex } = await setupPair()
  await events.drawEvent(event.id)
  const [first, second] = await Promise.all([
    events.revealAssignment(alex.token),
    events.revealAssignment(alex.token),
  ])
  expect(first).toEqual({
    recipientName: 'Robin',
    firstRevealedAt: expect.any(Date),
  })
  expect(second).toEqual(first)
  expect(await events.getRevealProgress(event.id)).toEqual({
    total: 2,
    revealed: 1,
  })

  const rotated = await events.rotateInvitationToken(
    event.id,
    alex.participant.id,
  )
  await expect(events.revealAssignment(alex.token)).rejects.toMatchObject({
    code: 'INVALID_INVITATION',
  })
  expect(await events.revealAssignment(rotated.token)).toEqual(first)
})

it('enforces draft, drawn and closed transitions', async () => {
  const { event, alex } = await setupPair()
  expect(event.status).toBe('DRAFT')
  await expect(events.closeEvent(event.id)).rejects.toMatchObject({
    code: 'INVALID_STATE',
  })
  await expect(events.revealAssignment(alex.token)).rejects.toMatchObject({
    code: 'INVALID_STATE',
  })
  const { participant } = await events.addParticipant(event.id, 'Temporary')
  await events.removeParticipant(event.id, participant.id)

  expect((await events.drawEvent(event.id)).status).toBe('DRAWN')
  await expect(
    events.addParticipant(event.id, 'Another'),
  ).rejects.toMatchObject({ code: 'INVALID_STATE' })
  await expect(
    events.removeParticipant(event.id, alex.participant.id),
  ).rejects.toMatchObject({ code: 'INVALID_STATE' })
  expect((await events.closeEvent(event.id)).status).toBe('CLOSED')
  await expect(events.revealAssignment(alex.token)).rejects.toMatchObject({
    code: 'INVALID_INVITATION',
  })
  await expect(
    events.rotateInvitationToken(event.id, alex.participant.id),
  ).rejects.toMatchObject({ code: 'INVALID_STATE' })
  await expect(events.drawEvent(event.id)).rejects.toMatchObject({
    code: 'INVALID_STATE',
  })
})

it('keeps undersized events in draft', async () => {
  const event = await createEvent()
  await expect(events.drawEvent(event.id)).rejects.toMatchObject({
    code: 'TOO_FEW_PARTICIPANTS',
  })
  await events.addParticipant(event.id, 'Alex')
  await expect(events.drawEvent(event.id)).rejects.toMatchObject({
    code: 'TOO_FEW_PARTICIPANTS',
  })
  expect(await db.assignment.count({ where: { eventId: event.id } })).toBe(0)
  expect(await db.event.findUnique({ where: { id: event.id } })).toMatchObject({
    status: 'DRAFT',
  })
})

it('allows exactly one concurrent draw and keeps membership consistent during the race', async () => {
  const { event } = await setupPair()
  const results = await Promise.allSettled([
    events.drawEvent(event.id),
    events.drawEvent(event.id),
    events.addParticipant(event.id, 'Concurrent participant'),
  ])
  const draws = results.slice(0, 2)
  expect(draws.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
  expect(draws).toContainEqual({
    status: 'rejected',
    reason: expect.objectContaining({ code: 'INVALID_STATE' }),
  })
  const expectedSize = results[2].status === 'fulfilled' ? 3 : 2
  expect(await events.getRevealProgress(event.id)).toEqual({
    total: expectedSize,
    revealed: 0,
  })
  expect(await db.assignment.count({ where: { eventId: event.id } })).toBe(
    expectedSize,
  )
})

it('rolls back inserted assignments when the event status update fails', async () => {
  const { event } = await setupPair()
  await db.$executeRaw`ALTER TABLE "Event" ADD CONSTRAINT "test_reject_drawn" CHECK ("status" <> 'DRAWN') NOT VALID`
  try {
    await expect(events.drawEvent(event.id)).rejects.toThrow(
      'test_reject_drawn',
    )
    expect(await db.assignment.count({ where: { eventId: event.id } })).toBe(0)
    expect(
      await db.event.findUnique({ where: { id: event.id } }),
    ).toMatchObject({ status: 'DRAFT' })
  } finally {
    await db.$executeRaw`ALTER TABLE "Event" DROP CONSTRAINT "test_reject_drawn"`
  }
  expect((await events.drawEvent(event.id)).status).toBe('DRAWN')
})

it('rejects cross-event givers and recipients and self-assignment in PostgreSQL', async () => {
  const { event, alex } = await setupPair()
  const { alex: outsider } = await setupPair()
  const localId = alex.participant.id
  const otherId = outsider.participant.id
  for (const [giverId, recipientId] of [
    [localId, otherId],
    [otherId, localId],
  ]) {
    await expect(
      db.assignment.create({
        data: { eventId: event.id, giverId, recipientId },
      }),
    ).rejects.toMatchObject({ code: 'P2003' })
  }
  await expect(
    db.assignment.create({
      data: { eventId: event.id, giverId: localId, recipientId: localId },
    }),
  ).rejects.toThrow('Assignment_no_self_assignment')
})

it('enforces unique givers and recipients independently within an event', async () => {
  const { event, alex, robin } = await setupPair()
  const { participant: kim } = await events.addParticipant(event.id, 'Kim')
  const eventId = event.id
  const giverId = alex.participant.id
  const recipientId = robin.participant.id
  await db.assignment.create({ data: { eventId, giverId, recipientId } })
  await expect(
    db.assignment.create({ data: { eventId, giverId, recipientId: kim.id } }),
  ).rejects.toMatchObject({ code: 'P2002' })
  await expect(
    db.assignment.create({ data: { eventId, giverId: kim.id, recipientId } }),
  ).rejects.toMatchObject({ code: 'P2002' })
})
