import {
  bearerHeaderSchema,
  emptyRequestSchema,
  eventDetailSchema,
  eventListSchema,
  eventParamsSchema,
  eventSchema,
  loginRequestSchema,
  nameRequestSchema,
  participantCreatedSchema,
  participantMeSchema,
  participantParamsSchema,
  progressSchema,
  revealSchema,
  tokenSchema,
} from '@friedlwichteln/shared'
import type { PrismaClient } from '@prisma/client'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { verifyPassword } from '../auth/password.js'
import { createSessions } from '../auth/sessions.js'
import { createEventService, EventError } from '../domain/events.js'
import {
  createPhotoStore,
  photoBodyLimit,
  photoContentType,
  readPhotoUpload,
} from '../photos.js'
import { ApiError, readRequest } from './errors.js'

export type ApiOptions = {
  db: PrismaClient
  origin: string
  secureCookies: boolean
  passwordHash?: string
  photoDirectory?: string
}

function rateLimit(limit: number, windowSeconds: number) {
  let resetAt = 0
  let count = 0
  return (reply: FastifyReply) => {
    const now = performance.now()
    if (now >= resetAt) {
      resetAt = now + windowSeconds * 1000
      count = 0
    }
    if (count >= limit) {
      reply.header('Retry-After', String(Math.ceil((resetAt - now) / 1000)))
      throw new ApiError(429, 'RATE_LIMITED', 'Too many requests')
    }
    count++
  }
}

function invitation(request: FastifyRequest) {
  const result = bearerHeaderSchema.safeParse(request.headers.authorization)
  if (!result.success) throw new EventError('INVALID_INVITATION')
  return result.data.slice(7)
}

function timestamps<T extends { createdAt: Date; updatedAt: Date }>(record: T) {
  return {
    ...record,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}

export function registerApi(app: FastifyInstance, options: ApiOptions) {
  const events = createEventService(options.db)
  const photos = createPhotoStore(
    options.photoDirectory ?? 'participant-photos',
  )
  const sessions = createSessions(
    options.db,
    options.secureCookies,
    options.passwordHash,
  )

  function verifyOrigin(request: FastifyRequest) {
    if (request.headers.origin !== options.origin) {
      throw new ApiError(
        403,
        'CSRF_REJECTED',
        'A matching Origin header is required',
      )
    }
  }

  async function removePhoto(key: string | null, request: FastifyRequest) {
    if (key)
      await photos.remove(key).catch(() => {
        request.log.warn({ requestId: request.id }, 'Photograph cleanup failed')
      })
  }

  void app.register(
    async (participant) => {
      const limit = rateLimit(300, 60)
      participant.addHook('onRequest', async (request, reply) => {
        limit(reply)
        readRequest(emptyRequestSchema, request.query)
      })
      participant.get('/me', async (request) =>
        participantMeSchema.parse(
          await events.getParticipant(invitation(request)),
        ),
      )
      participant.get('/progress', async (request) =>
        progressSchema.parse(
          await events.getParticipantProgress(invitation(request)),
        ),
      )
      participant.post('/reveal', async (request) => {
        readRequest(emptyRequestSchema, request.body)
        const result = await events.revealAssignment(invitation(request))
        return revealSchema.parse({
          recipientName: result.recipientName,
          firstRevealedAt: result.firstRevealedAt.toISOString(),
        })
      })
      function sendPhoto(reply: FastifyReply, data: Buffer | undefined) {
        if (!data)
          throw new ApiError(
            404,
            'PHOTO_NOT_FOUND',
            'No photograph is available',
          )
        return reply
          .type(photoContentType)
          .header('X-Content-Type-Options', 'nosniff')
          .send(data)
      }
      participant.get('/me/photo', async (request, reply) =>
        sendPhoto(
          reply,
          await events.readOwnPhoto(invitation(request), photos.read),
        ),
      )
      participant.get('/recipient-photo', async (request, reply) =>
        sendPhoto(
          reply,
          await events.readRecipientPhoto(invitation(request), photos.read),
        ),
      )
    },
    { prefix: '/api/participant' },
  )

  void app.register(
    async (admin) => {
      const limit = rateLimit(120, 60)
      const loginLimit = rateLimit(5, 60)
      admin.addHook('onRequest', async (request, reply) => {
        limit(reply)
        readRequest(emptyRequestSchema, request.query)
        if (request.method !== 'GET' && request.method !== 'HEAD')
          verifyOrigin(request)
      })

      admin.post(
        '/login',
        {
          onRequest: async (_request, reply) => loginLimit(reply),
        },
        async (request, reply) => {
          const { password } = readRequest(loginRequestSchema, request.body)
          if (
            !options.passwordHash ||
            !(await verifyPassword(password, options.passwordHash))
          ) {
            throw new ApiError(
              401,
              'INVALID_CREDENTIALS',
              'Invalid administrator credentials',
            )
          }
          const cookie = await sessions.create(
            sessions.read(request.headers.cookie),
          )
          return reply.header('Set-Cookie', cookie).code(204).send()
        },
      )

      void admin.register(async (management) => {
        management.addHook('onRequest', async (request) => {
          if (
            !(await sessions.isValid(sessions.read(request.headers.cookie)))
          ) {
            throw new ApiError(
              401,
              'ADMIN_REQUIRED',
              'Administrator authentication is required',
            )
          }
        })

        management.post('/logout', async (request, reply) => {
          readRequest(emptyRequestSchema, request.body)
          const cookie = await sessions.revoke(
            sessions.read(request.headers.cookie),
          )
          return reply.header('Set-Cookie', cookie).code(204).send()
        })
        management.get('/events', async () =>
          eventListSchema.parse((await events.listEvents()).map(timestamps)),
        )
        management.post('/events', async (request, reply) => {
          const { name } = readRequest(nameRequestSchema, request.body)
          return reply
            .code(201)
            .send(eventSchema.parse(timestamps(await events.createEvent(name))))
        })
        management.get('/events/:id', async (request) => {
          const { id } = readRequest(eventParamsSchema, request.params)
          const event = await events.getEvent(id)
          return eventDetailSchema.parse({
            ...timestamps(event),
            participants: event.participants.map((participant) => ({
              ...participant,
              firstRevealedAt:
                participant.firstRevealedAt?.toISOString() ?? null,
            })),
          })
        })
        management.post('/events/:id/participants', async (request, reply) => {
          const { id } = readRequest(eventParamsSchema, request.params)
          const { name } = readRequest(nameRequestSchema, request.body)
          return reply
            .code(201)
            .send(
              participantCreatedSchema.parse(
                await events.addParticipant(id, name),
              ),
            )
        })
        management.delete(
          '/events/:id/participants/:participantId',
          async (request, reply) => {
            const { id, participantId } = readRequest(
              participantParamsSchema,
              request.params,
            )
            readRequest(emptyRequestSchema, request.body)
            await removePhoto(
              await events.removeParticipant(id, participantId),
              request,
            )
            return reply.code(204).send()
          },
        )
        management.delete(
          '/events/:id/participants/:participantId/photo',
          async (request, reply) => {
            const { id, participantId } = readRequest(
              participantParamsSchema,
              request.params,
            )
            readRequest(emptyRequestSchema, request.body)
            await removePhoto(
              await events.setParticipantPhoto(id, participantId, null),
              request,
            )
            return reply.code(204).send()
          },
        )
        void management.register(async (uploads) => {
          uploads.addContentTypeParser(
            'multipart/form-data',
            { parseAs: 'buffer' },
            (_request, body, done) => {
              done(null, body)
            },
          )
          uploads.put(
            '/events/:id/participants/:participantId/photo',
            { bodyLimit: photoBodyLimit },
            async (request, reply) => {
              const { id, participantId } = readRequest(
                participantParamsSchema,
                request.params,
              )
              if (!Buffer.isBuffer(request.body))
                throw new ApiError(
                  415,
                  'UNSUPPORTED_MEDIA_TYPE',
                  'Expected multipart form data',
                )
              const key = await photos.write(
                await readPhotoUpload(
                  request.body,
                  request.headers['content-type'] ?? '',
                ),
              )
              let previous: string | null
              try {
                previous = await events.setParticipantPhoto(
                  id,
                  participantId,
                  key,
                )
              } catch (error) {
                if (error instanceof EventError) await removePhoto(key, request)
                else
                  request.log.warn(
                    { requestId: request.id },
                    'Photograph update outcome requires reconciliation',
                  )
                throw error
              }
              await removePhoto(previous, request)
              return reply.code(204).send()
            },
          )
        })
        management.post(
          '/events/:id/participants/:participantId/rotate-token',
          async (request) => {
            const { id, participantId } = readRequest(
              participantParamsSchema,
              request.params,
            )
            readRequest(emptyRequestSchema, request.body)
            return tokenSchema.parse(
              await events.rotateInvitationToken(id, participantId),
            )
          },
        )
        management.post('/events/:id/draw', async (request) => {
          const { id } = readRequest(eventParamsSchema, request.params)
          readRequest(emptyRequestSchema, request.body)
          return eventSchema.parse(timestamps(await events.drawEvent(id)))
        })
        management.post('/events/:id/close', async (request) => {
          const { id } = readRequest(eventParamsSchema, request.params)
          readRequest(emptyRequestSchema, request.body)
          return eventSchema.parse(timestamps(await events.closeEvent(id)))
        })
      })
    },
    { prefix: '/api/admin' },
  )
}
