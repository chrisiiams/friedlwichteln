import { z } from 'zod'

export const credentialSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
export const bearerHeaderSchema = z
  .string()
  .regex(/^Bearer [A-Za-z0-9_-]{43}$/i)
export const originSchema = z
  .url({ protocol: /^https?$/ })
  .refine((value) => URL.canParse(value) && new URL(value).origin === value)
export const loginRequestSchema = z.strictObject({
  password: z.string().min(1).max(256),
})
export const nameRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
})
export const emptyRequestSchema = z.strictObject({}).optional()
export const eventParamsSchema = z.strictObject({ id: z.uuid() })
export const participantParamsSchema = eventParamsSchema.extend({
  participantId: z.uuid(),
})
export const photoUploadField = 'photo'
export const recipientPhotoContentType = 'image/webp'

const status = z.enum(['DRAFT', 'DRAWN', 'CLOSED'])
const timestamp = z.iso.datetime()
export const participantMeSchema = z.object({
  participantName: z.string(),
  eventName: z.string(),
  eventStatus: status,
  hasRevealed: z.boolean(),
})
export const progressSchema = z.object({
  total: z.number().int().nonnegative(),
  revealed: z.number().int().nonnegative(),
})
export const revealSchema = z.object({
  recipientName: z.string(),
  firstRevealedAt: timestamp,
})
export const eventSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status,
  createdAt: timestamp,
  updatedAt: timestamp,
})
export const eventListSchema = z.array(eventSchema)
export const eventDetailSchema = eventSchema.extend({
  participants: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      hasRevealed: z.boolean(),
      firstRevealedAt: timestamp.nullable(),
      hasPhoto: z.boolean(),
    }),
  ),
})
export const tokenSchema = z.object({ token: credentialSchema })
export const participantCreatedSchema = tokenSchema.extend({
  participant: z.object({ id: z.uuid(), eventId: z.uuid(), name: z.string() }),
})
export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
})
