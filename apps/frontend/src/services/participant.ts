import {
  errorResponseSchema,
  participantMeSchema,
  progressSchema,
  recipientPhotoContentType,
  revealSchema,
} from '@friedlwichteln/shared'

export type Participant = ReturnType<typeof participantMeSchema.parse>
export type Progress = ReturnType<typeof progressSchema.parse>
export type Reveal = ReturnType<typeof revealSchema.parse>

export class ParticipantError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

export function unavailable(error: unknown) {
  return (
    error instanceof ParticipantError &&
    (error.status === 401 || error.status === 403 || error.status === 410)
  )
}

export function participantClient(token: string) {
  async function request(path: string, signal: AbortSignal, method = 'GET') {
    const response = await fetch('/api/participant/' + path, {
      method,
      signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!response.ok) {
      const body = errorResponseSchema.safeParse(
        await response.json().catch(() => undefined),
      )
      throw new ParticipantError(
        response.status,
        body.success ? body.data.error.code : 'REQUEST_FAILED',
      )
    }
    return response
  }
  async function photo(
    path: 'recipient-photo' | 'me/photo',
    signal: AbortSignal,
  ) {
    const response = await request(path, signal)
    if (
      response.headers.get('content-type')?.split(';')[0] !==
      recipientPhotoContentType
    ) {
      throw new ParticipantError(502, 'INVALID_PHOTO_RESPONSE')
    }
    return response.blob()
  }
  return {
    me: async (signal: AbortSignal) =>
      participantMeSchema.parse(await (await request('me', signal)).json()),
    progress: async (signal: AbortSignal) =>
      progressSchema.parse(await (await request('progress', signal)).json()),
    reveal: async (signal: AbortSignal) =>
      revealSchema.parse(
        await (await request('reveal', signal, 'POST')).json(),
      ),
    ownPhoto: (signal: AbortSignal) => photo('me/photo', signal),
    photo: (signal: AbortSignal) => photo('recipient-photo', signal),
  }
}
export type ParticipantClient = ReturnType<typeof participantClient>
