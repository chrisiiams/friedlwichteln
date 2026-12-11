import { afterEach, expect, it, vi } from 'vitest'
import { participantClient, unavailable } from '../src/services/participant'
import { readInvitation } from '../src/services/invitation'

afterEach(() => vi.unstubAllGlobals())

it('uses a same-origin bearer header and rejects invalid response shapes', async () => {
  const fetch = vi.fn(async () =>
    Response.json({ participantName: 'Synthetic Alex' }),
  )
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal
  await expect(participantClient('a'.repeat(43)).me(signal)).rejects.toThrow()
  expect(fetch).toHaveBeenCalledWith(
    '/api/participant/me',
    expect.objectContaining({
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + 'a'.repeat(43) },
    }),
  )
})

it('removes fragment credentials and replaces the tab-scoped invitation', () => {
  const previous = 'a'.repeat(43)
  const replacement = 'b'.repeat(43)
  const replaceState = vi.fn()
  const setItem = vi.fn()
  vi.stubGlobal('location', {
    hash: '#token=' + replacement,
    pathname: '/',
    search: '',
  })
  vi.stubGlobal('history', { state: null, replaceState })
  vi.stubGlobal('sessionStorage', { getItem: () => previous, setItem })
  expect(readInvitation()).toEqual({ token: replacement, invalid: false })
  expect(replaceState).toHaveBeenCalledWith(null, '', '/')
  expect(setItem).toHaveBeenCalledWith('friedlwichteln-invitation', replacement)
})

it('classifies a rejected invitation without copying a server message', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      {
        error: { code: 'INVALID_INVITATION', message: 'Sensitive detail' },
      },
      { status: 401 },
    ),
  )
  const error = await participantClient('a'.repeat(43))
    .me(new AbortController().signal)
    .catch((failure: unknown) => failure)
  expect(unavailable(error)).toBe(true)
  expect(error).toMatchObject({ message: 'INVALID_INVITATION', status: 401 })
})
