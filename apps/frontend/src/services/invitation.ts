import { credentialSchema } from '@friedlwichteln/shared'

const key = 'friedlwichteln-invitation'

function storedToken() {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

export function forgetInvitation(token?: string) {
  try {
    if (token === undefined || storedToken() === token)
      sessionStorage.removeItem(key)
  } catch {
    /* The current page can still run when storage is disabled. */
  }
}

export function readInvitation() {
  const fragment = new URLSearchParams(location.hash.slice(1))
  const supplied = fragment.has('token')
  const value = supplied ? fragment.get('token') : storedToken()
  if (supplied)
    history.replaceState(history.state, '', location.pathname + location.search)

  const parsed = credentialSchema.safeParse(value)
  if (!parsed.success) {
    forgetInvitation()
    return { token: null, invalid: value !== null }
  }
  if (supplied) {
    try {
      sessionStorage.setItem(key, parsed.data)
    } catch {
      /* Keep the token in memory. */
    }
  }
  return { token: parsed.data, invalid: false }
}
