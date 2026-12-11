import { healthResponseSchema } from '@friedlwichteln/shared'

export async function checkHealth(signal: AbortSignal) {
  const response = await fetch('/api/health', { signal, cache: 'no-store' })
  if (!response.ok) throw new Error('Backend health check failed')
  return healthResponseSchema.parse(await response.json())
}
