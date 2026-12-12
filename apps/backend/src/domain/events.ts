import { createHash, randomBytes } from 'node:crypto'
import { Prisma, type EventStatus, type PrismaClient } from '@prisma/client'
import { drawAssignments } from './draw.js'

type ErrorCode =
  | 'EVENT_NOT_FOUND'
  | 'PARTICIPANT_NOT_FOUND'
  | 'INVALID_STATE'
  | 'INVALID_INVITATION'
  | 'TOO_FEW_PARTICIPANTS'
  | 'INVALID_NAME'

export class EventError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code)
    this.name = 'EventError'
  }
}

const participantDetails = {
  id: true,
  eventId: true,
  name: true,
} satisfies Prisma.ParticipantSelect

function nameForStorage(name: string) {
  const trimmed = name.trim()
  if (!trimmed) throw new EventError('INVALID_NAME')
  return trimmed
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function createToken() {
  const token = randomBytes(32).toString('base64url')
  return { token, invitationTokenHash: hashToken(token) }
}

async function lockEvent(tx: Prisma.TransactionClient, eventId: string) {
  const [event] = await tx.$queryRaw<{ status: EventStatus }[]>`
    SELECT "status" FROM "Event" WHERE "id" = ${eventId}::uuid FOR UPDATE
  `
  return event
}

export function createEventService(db: PrismaClient) {
  function transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return db.$transaction(operation, {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    })
  }

  function withEvent<T>(
    eventId: string,
    operation: (
      tx: Prisma.TransactionClient,
      status: EventStatus,
    ) => Promise<T>,
  ) {
    return transaction(async (tx) => {
      const event = await lockEvent(tx, eventId)
      if (!event) throw new EventError('EVENT_NOT_FOUND')
      return operation(tx, event.status)
    })
  }

  function withInvitation<T>(
    token: string,
    operation: (
      tx: Prisma.TransactionClient,
      participant: {
        id: string
        eventId: string
        name: string
        firstRevealedAt: Date | null
        photoKey: string | null
      },
      status: EventStatus,
    ) => Promise<T>,
  ) {
    if (!/^[\w-]{43}$/.test(token)) throw new EventError('INVALID_INVITATION')
    const invitationTokenHash = hashToken(token)
    return transaction(async (tx) => {
      const invitation = await tx.participant.findUnique({
        where: { invitationTokenHash },
        select: { eventId: true },
      })
      if (!invitation) throw new EventError('INVALID_INVITATION')
      const event = await lockEvent(tx, invitation.eventId)
      const participant = await tx.participant.findUnique({
        where: { invitationTokenHash },
        select: {
          id: true,
          eventId: true,
          name: true,
          firstRevealedAt: true,
          photoKey: true,
        },
      })
      if (
        !participant ||
        participant.eventId !== invitation.eventId ||
        !event ||
        event.status === 'CLOSED'
      ) {
        throw new EventError('INVALID_INVITATION')
      }
      return operation(tx, participant, event.status)
    })
  }

  async function countReveals(tx: Prisma.TransactionClient, eventId: string) {
    const total = await tx.participant.count({ where: { eventId } })
    const revealed = await tx.participant.count({
      where: { eventId, firstRevealedAt: { not: null } },
    })
    return { total, revealed }
  }

  return {
    listEvents() {
      return db.event.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      })
    },

    getEvent(eventId: string) {
      return withEvent(eventId, async (tx) => {
        const event = await tx.event.findUniqueOrThrow({
          where: { id: eventId },
          include: {
            participants: {
              orderBy: [{ name: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                name: true,
                firstRevealedAt: true,
                photoKey: true,
              },
            },
          },
        })
        const { participants, ...details } = event
        return {
          ...details,
          participants: participants.map(
            ({ id, name, firstRevealedAt, photoKey }) => ({
              id,
              name,
              hasRevealed: firstRevealedAt !== null,
              firstRevealedAt,
              hasPhoto: photoKey !== null,
            }),
          ),
        }
      })
    },

    getParticipant(token: string) {
      return withInvitation(token, async (tx, participant, eventStatus) => {
        const event = await tx.event.findUniqueOrThrow({
          where: { id: participant.eventId },
          select: { name: true },
        })
        return {
          participantName: participant.name,
          eventName: event.name,
          eventStatus,
          hasRevealed: participant.firstRevealedAt !== null,
        }
      })
    },

    getParticipantProgress(token: string) {
      return withInvitation(token, (tx, participant) =>
        countReveals(tx, participant.eventId),
      )
    },

    readOwnPhoto<T>(token: string, read: (key: string) => Promise<T>) {
      return withInvitation(token, async (_tx, participant) => {
        if (participant.photoKey) return read(participant.photoKey)
      })
    },

    readRecipientPhoto<T>(token: string, read: (key: string) => Promise<T>) {
      return withInvitation(token, async (tx, participant, status) => {
        if (status !== 'DRAWN' || !participant.firstRevealedAt)
          throw new EventError('INVALID_STATE')
        const assignment = await tx.assignment.findUniqueOrThrow({
          where: {
            eventId_giverId: {
              eventId: participant.eventId,
              giverId: participant.id,
            },
          },
          select: { recipient: { select: { photoKey: true } } },
        })
        if (assignment.recipient.photoKey)
          return read(assignment.recipient.photoKey)
      })
    },

    setParticipantPhoto(
      eventId: string,
      participantId: string,
      photoKey: string | null,
    ) {
      return withEvent(eventId, async (tx) => {
        const where = { eventId_id: { eventId, id: participantId } }
        const participant = await tx.participant.findUnique({
          where,
          select: { photoKey: true },
        })
        if (!participant) throw new EventError('PARTICIPANT_NOT_FOUND')
        await tx.participant.update({
          where,
          data: { photoKey },
          select: { id: true },
        })
        return participant.photoKey
      })
    },

    createEvent(name: string) {
      return db.event.create({ data: { name: nameForStorage(name) } })
    },

    addParticipant(eventId: string, name: string) {
      return withEvent(eventId, async (tx, status) => {
        if (status !== 'DRAFT') throw new EventError('INVALID_STATE')
        const { token, invitationTokenHash } = createToken()
        const participant = await tx.participant.create({
          data: { eventId, name: nameForStorage(name), invitationTokenHash },
          select: participantDetails,
        })
        return { participant, token }
      })
    },

    removeParticipant(eventId: string, participantId: string) {
      return withEvent(eventId, async (tx, status) => {
        if (status !== 'DRAFT') throw new EventError('INVALID_STATE')
        const where = { eventId_id: { eventId, id: participantId } }
        const participant = await tx.participant.findUnique({
          where,
          select: { photoKey: true },
        })
        if (!participant) throw new EventError('PARTICIPANT_NOT_FOUND')
        await tx.participant.delete({ where, select: { id: true } })
        return participant.photoKey
      })
    },

    rotateInvitationToken(eventId: string, participantId: string) {
      return withEvent(eventId, async (tx, status) => {
        if (status === 'CLOSED') throw new EventError('INVALID_STATE')
        const { token, invitationTokenHash } = createToken()
        const result = await tx.participant.updateMany({
          where: { eventId, id: participantId },
          data: { invitationTokenHash },
        })
        if (!result.count) throw new EventError('PARTICIPANT_NOT_FOUND')
        return { token }
      })
    },

    drawEvent(eventId: string) {
      return withEvent(eventId, async (tx, status) => {
        if (status !== 'DRAFT') throw new EventError('INVALID_STATE')
        const participants = await tx.participant.findMany({
          where: { eventId },
          select: { id: true },
        })
        if (participants.length < 2)
          throw new EventError('TOO_FEW_PARTICIPANTS')
        const assignments = drawAssignments(participants.map(({ id }) => id))
        await tx.assignment.createMany({
          data: assignments.map((assignment) => ({ eventId, ...assignment })),
        })
        return tx.event.update({
          where: { id: eventId },
          data: { status: 'DRAWN' },
        })
      })
    },

    async revealAssignment(token: string) {
      return withInvitation(token, async (tx, participant, status) => {
        if (status !== 'DRAWN') throw new EventError('INVALID_STATE')

        const assignment = await tx.assignment.findUniqueOrThrow({
          where: {
            eventId_giverId: {
              eventId: participant.eventId,
              giverId: participant.id,
            },
          },
          select: { recipient: { select: { name: true } } },
        })
        const firstRevealedAt = participant.firstRevealedAt ?? new Date()
        if (!participant.firstRevealedAt) {
          await tx.participant.update({
            where: { id: participant.id },
            data: { firstRevealedAt },
            select: { id: true },
          })
        }

        return { recipientName: assignment.recipient.name, firstRevealedAt }
      })
    },

    getRevealProgress(eventId: string) {
      return withEvent(eventId, (tx) => countReveals(tx, eventId))
    },

    closeEvent(eventId: string) {
      return withEvent(eventId, (tx, status) => {
        if (status !== 'DRAWN') throw new EventError('INVALID_STATE')
        return tx.event.update({
          where: { id: eventId },
          data: { status: 'CLOSED' },
        })
      })
    },
  }
}
