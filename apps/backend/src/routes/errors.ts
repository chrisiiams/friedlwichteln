import { errorResponseSchema } from '@friedlwichteln/shared'
import type { FastifyInstance } from 'fastify'
import type { z } from 'zod'
import { EventError } from '../domain/events.js'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

const eventErrors = {
  EVENT_NOT_FOUND: new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found'),
  PARTICIPANT_NOT_FOUND: new ApiError(
    404,
    'PARTICIPANT_NOT_FOUND',
    'Participant not found',
  ),
  INVALID_STATE: new ApiError(
    409,
    'INVALID_STATE',
    'Action is unavailable in this event state',
  ),
  INVALID_INVITATION: new ApiError(
    401,
    'INVALID_INVITATION',
    'A valid invitation is required',
  ),
  TOO_FEW_PARTICIPANTS: new ApiError(
    409,
    'TOO_FEW_PARTICIPANTS',
    'At least two participants are required',
  ),
  INVALID_NAME: new ApiError(
    400,
    'INVALID_REQUEST',
    'A valid name is required',
  ),
}

export function readRequest<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
): z.output<Schema> {
  const result = schema.safeParse(value)
  if (!result.success)
    throw new ApiError(400, 'INVALID_REQUEST', 'Request validation failed')
  return result.data
}

export function registerErrors(app: FastifyInstance) {
  function body(code: string, message: string) {
    return errorResponseSchema.parse({ error: { code, message } })
  }

  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(body('NOT_FOUND', 'Route not found')),
  )
  app.setErrorHandler((error, request, reply) => {
    const known = error instanceof EventError ? eventErrors[error.code] : error
    if (known instanceof ApiError) {
      if (known.code === 'INVALID_INVITATION')
        reply.header('WWW-Authenticate', 'Bearer')
      return reply.code(known.status).send(body(known.code, known.message))
    }
    const status = (error as { statusCode?: number }).statusCode
    if (status === 413)
      return reply
        .code(413)
        .send(body('BODY_TOO_LARGE', 'Request body is too large'))
    if (status === 415)
      return reply
        .code(415)
        .send(body('UNSUPPORTED_MEDIA_TYPE', 'Unsupported content type'))
    if (status === 400)
      return reply
        .code(400)
        .send(body('INVALID_REQUEST', 'Request validation failed'))
    request.log.error({ requestId: request.id }, 'Unhandled API error')
    return reply
      .code(500)
      .send(body('INTERNAL_ERROR', 'The request could not be completed'))
  })
}
