import {
  errorResponseSchema,
  eventDetailSchema,
  eventListSchema,
  eventSchema,
  loginRequestSchema,
  nameRequestSchema,
  participantCreatedSchema,
  photoUploadField,
  tokenSchema,
} from '@friedlwichteln/shared'
import type { z } from 'zod'

export type AdminEvent = z.infer<typeof eventSchema>
export type AdminEventDetail = z.infer<typeof eventDetailSchema>
export type AdminParticipant = AdminEventDetail['participants'][number]

export class AdminError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

async function request(
  path: string,
  signal: AbortSignal,
  method = 'GET',
  body?: BodyInit,
) {
  const response = await fetch('/api/admin/' + path, {
    method,
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    body,
    headers:
      typeof body === 'string'
        ? { 'Content-Type': 'application/json' }
        : undefined,
  })
  if (!response.ok) {
    const result = errorResponseSchema.safeParse(
      await response.json().catch(() => undefined),
    )
    throw new AdminError(
      response.status,
      result.success ? result.data.error.code : 'REQUEST_FAILED',
    )
  }
  return response
}

async function json<Schema extends z.ZodType>(
  schema: Schema,
  path: string,
  signal: AbortSignal,
  method?: string,
  body?: string,
): Promise<z.output<Schema>> {
  return schema.parse(await (await request(path, signal, method, body)).json())
}

const eventPath = (id: string) => 'events/' + encodeURIComponent(id)
const participantPath = (id: string, participant: string) =>
  eventPath(id) + '/participants/' + encodeURIComponent(participant)
const nameBody = (name: string) => {
  const parsed = nameRequestSchema.safeParse({ name })
  if (!parsed.success) throw new AdminError(400, 'INVALID_REQUEST')
  return JSON.stringify(parsed.data)
}

export const adminApi = {
  async login(password: string, signal: AbortSignal) {
    const parsed = loginRequestSchema.safeParse({ password })
    if (!parsed.success) throw new AdminError(400, 'INVALID_REQUEST')
    await request('login', signal, 'POST', JSON.stringify(parsed.data))
  },
  async logout(signal: AbortSignal) {
    await request('logout', signal, 'POST')
  },
  list: (signal: AbortSignal) => json(eventListSchema, 'events', signal),
  detail: (id: string, signal: AbortSignal) =>
    json(eventDetailSchema, eventPath(id), signal),
  create: (name: string, signal: AbortSignal) =>
    json(eventSchema, 'events', signal, 'POST', nameBody(name)),
  add: (id: string, name: string, signal: AbortSignal) =>
    json(
      participantCreatedSchema,
      eventPath(id) + '/participants',
      signal,
      'POST',
      nameBody(name),
    ),
  async remove(id: string, participant: string, signal: AbortSignal) {
    await request(participantPath(id, participant), signal, 'DELETE')
  },
  rotate: (id: string, participant: string, signal: AbortSignal) =>
    json(
      tokenSchema,
      participantPath(id, participant) + '/rotate-token',
      signal,
      'POST',
    ),
  draw: (id: string, signal: AbortSignal) =>
    json(eventSchema, eventPath(id) + '/draw', signal, 'POST'),
  close: (id: string, signal: AbortSignal) =>
    json(eventSchema, eventPath(id) + '/close', signal, 'POST'),
  async upload(
    id: string,
    participant: string,
    file: File,
    signal: AbortSignal,
  ) {
    if (file.size > 4 * 1024 * 1024) throw new AdminError(413, 'BODY_TOO_LARGE')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
      throw new AdminError(400, 'INVALID_PHOTO')
    const body = new FormData()
    body.set(photoUploadField, file)
    await request(
      participantPath(id, participant) + '/photo',
      signal,
      'PUT',
      body,
    )
  },
  async deletePhoto(id: string, participant: string, signal: AbortSignal) {
    await request(participantPath(id, participant) + '/photo', signal, 'DELETE')
  },
}

export function messageFor(error: unknown) {
  if (!(error instanceof AdminError))
    return 'Die Verbindung wurde unterbrochen. Bitte prüfe den aktuellen Stand und versuche es erneut.'
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return 'Das Passwort ist ungültig oder die Anmeldung ist nicht konfiguriert.'
    case 'INVALID_REQUEST':
      return 'Die Eingabe ist ungültig. Bitte überprüfe die Angaben.'
    case 'INVALID_PHOTO':
      return 'Bitte wähle ein gültiges JPEG, PNG oder WebP mit höchstens 6000 Pixeln pro Seite und 16 Millionen Pixeln insgesamt.'
    case 'BODY_TOO_LARGE':
      return 'Das Foto ist zu groß. Es sind höchstens 4 MiB erlaubt.'
    case 'UNSUPPORTED_MEDIA_TYPE':
      return 'Das verwendete Dateiformat wird nicht unterstützt.'
    case 'PHOTO_PROCESSING_BUSY':
      return 'Die Bildverarbeitung ist ausgelastet. Bitte versuche es erneut.'
    case 'INVALID_STATE':
      return 'Die Aktion ist im aktuellen Veranstaltungsstatus nicht möglich.'
    case 'TOO_FEW_PARTICIPANTS':
      return 'Für die Auslosung sind mindestens zwei Teilnehmer nötig.'
    case 'PARTICIPANT_NOT_FOUND':
    case 'EVENT_NOT_FOUND':
      return 'Der Eintrag ist nicht mehr verfügbar. Bitte aktualisiere die Ansicht.'
    case 'CSRF_REJECTED':
      return 'Die Anfrage stammt von einer unerwarteten Adresse. Öffne die Verwaltung über die konfigurierte Adresse.'
    case 'RATE_LIMITED':
      return 'Zu viele Anfragen. Bitte warte kurz und versuche es erneut.'
    default:
      return 'Der Server konnte die Anfrage nicht abschließen. Bitte überprüfe den aktuellen Stand.'
  }
}
