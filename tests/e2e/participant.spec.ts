import { expect, test, type Page } from '@playwright/test'

const alice = 'a'.repeat(43)
const robin = 'b'.repeat(43)
const trigger = 'Press any key to continue...'
const title = "Friedlwichteln '95 – Wichteln.exe"

async function mockParticipant(page: Page) {
  let revealed = false
  let state = 'DRAFT'
  let fail = true
  let reveals = 0
  let polls = 0
  await page.route('**/api/participant/**', async (route) => {
    const token = route.request().headers().authorization
    const name = token === `Bearer ${alice}` ? 'Alex' : 'Robin'
    const path = new URL(route.request().url()).pathname.split('/').at(-1)
    if (
      (token !== `Bearer ${alice}` && token !== `Bearer ${robin}`) ||
      state === 'CLOSED'
    ) {
      return route.fulfill({
        status: 401,
        json: { error: { code: 'INVALID_INVITATION', message: 'Unavailable' } },
      })
    }
    if (path === 'me') {
      if (fail) {
        fail = false
        return route.abort()
      }
      return route.fulfill({
        json: {
          participantName: name,
          eventName: 'Testevent',
          eventStatus: state,
          hasRevealed: revealed,
        },
      })
    }
    if (path === 'progress') {
      polls++
      return route.fulfill({ json: { revealed: revealed ? 1 : 0, total: 2 } })
    }
    if (path === 'reveal') {
      reveals++
      if (reveals === 1) return route.fulfill({ status: 503 })
      revealed = true
      return route.fulfill({
        json: {
          recipientName: 'Synthetic recipient',
          firstRevealedAt: '2026-12-11T12:00:00Z',
        },
      })
    }
    return route.fulfill({ status: 404 })
  })
  return {
    setState: (value: string) => {
      state = value
    },
    reveals: () => reveals,
    polls: () => polls,
  }
}

test('boot supports retry, reduced motion, reload and a replacement invitation', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockParticipant(page)
  await page.goto('/#token=' + alice)
  await expect(page).not.toHaveURL(/#token=/)
  await expect(page.getByRole('button', { name: trigger })).toBeVisible()
  await page.getByRole('button', { name: trigger }).press('a')
  await expect(page.getByText('NETWORK ERROR')).toBeVisible()
  await expect(page.getByText('LOGIN SUCCESSFUL')).toHaveCount(0)
  await page.getByRole('button', { name: 'Erneut versuchen' }).click()
  await expect(page.getByText('User: Alex')).toBeVisible()
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ton stumm' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: trigger }).click()
  await expect(page.getByText('User: Alex')).toBeVisible()
  await page.evaluate((token) => {
    location.hash = 'token=' + token
  }, robin)
  await page.getByRole('button', { name: trigger }).click()
  await expect(page.getByText('User: Robin')).toBeVisible()
})

test('missing and wrong invitations never enter the desktop', async ({
  page,
}) => {
  await mockParticipant(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: trigger }).click()
  await expect(page.getByText(/Keine Einladung gefunden/)).toBeVisible()
  await page.evaluate(() => {
    location.hash = 'token=' + 'x'.repeat(43)
  })
  await page.getByRole('button', { name: trigger }).click()
  await expect(page.getByText('INVITATION ERROR')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0)
  await expect(page.getByText('LOGIN SUCCESSFUL')).toHaveCount(0)
})

test('draft, retry, repeat reveal, fallback, taskbar and hidden polling', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const mock = await mockParticipant(page)
  await page.goto('/#token=' + alice)
  await page.getByRole('button', { name: trigger }).click()
  await page.getByRole('button', { name: 'Erneut versuchen' }).click()
  const shortcut = page
    .getByRole('main')
    .getByRole('button', { name: 'Wichteln.exe', exact: true })
  await shortcut.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.getByText('Status: Angemeldet')).toBeVisible()
  await expect(
    page.getByRole('img', { name: 'Eigenes Profilfoto' }),
  ).toHaveCount(0)
  const task = page
    .getByRole('contentinfo')
    .getByRole('button', { name: 'Wichteln.exe' })
  await expect(task).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('button', { name: 'Jetzt ziehen' }),
  ).toBeDisabled()
  mock.setState('DRAWN')
  await page.getByRole('button', { name: 'Eventstatus aktualisieren' }).click()
  await page.getByRole('button', { name: 'Jetzt ziehen' }).click()
  await expect(page.getByText(/Los konnte nicht geöffnet/)).toBeVisible()
  await page
    .getByRole('button', { name: 'Jetzt ziehen' })
    .evaluate((button: HTMLButtonElement) => {
      button.click()
      button.click()
    })
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Synthetic recipient')).toBeVisible()
  await expect(dialog.getByRole('img')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'OK' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Wichteln.exe schließen' }).click()
  await expect(task).toHaveAttribute('aria-pressed', 'false')
  await shortcut.tap()
  await expect(
    page.getByRole('button', { name: 'Ergebnis anzeigen' }),
  ).toBeVisible()
  await expect(
    page.getByText('1 von 2 Wichteln haben ihr Los bereits geöffnet.'),
  ).toBeVisible()
  expect(mock.reveals()).toBe(2)
  await page.clock.install()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: true,
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const before = mock.polls()
  await page.clock.fastForward(25000)
  expect(mock.polls()).toBe(before)
  mock.setState('CLOSED')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(
    page.getByRole('heading', { name: 'Einladung nicht verfügbar' }),
  ).toBeVisible()
})
test('skipping the boot never skips authentication and unsupported audio stays optional', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined })
  })
  let respond!: () => void
  const gate = new Promise<void>((resolve) => {
    respond = resolve
  })
  await page.route('**/api/participant/me', async (route) => {
    await gate
    await route.fulfill({
      json: {
        participantName: 'Alex',
        eventName: 'Testevent',
        eventStatus: 'DRAWN',
        hasRevealed: false,
      },
    })
  })
  await page.route('**/api/participant/progress', (route) =>
    route.fulfill({ json: { total: 2, revealed: 0 } }),
  )
  await page.goto('/#token=' + alice)
  await page.getByRole('button', { name: trigger }).click()
  await page
    .getByRole('button', { name: 'Startanimation überspringen' })
    .click()
  await expect(page.getByText('LOGIN SUCCESSFUL')).toHaveCount(0)
  respond()
  await expect(page.getByText('User: Alex')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ton stumm' })).toBeDisabled()
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Wichteln.exe' })
    .tap()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
})

test('switching invitations aborts a pending protected photograph request', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const original = window.fetch
    const observed = { requested: 0, aborted: 0, urls: 0 }
    Object.assign(window, { observed })
    window.fetch = (input, init) => {
      if (String(input).endsWith('/recipient-photo')) {
        observed.requested++
        init?.signal?.addEventListener('abort', () => observed.aborted++, {
          once: true,
        })
      }
      return original(input, init)
    }
    const create = URL.createObjectURL
    URL.createObjectURL = (blob) => {
      observed.urls++
      return create(blob)
    }
  })
  let respond!: () => void
  const gate = new Promise<void>((resolve) => {
    respond = resolve
  })
  await page.route('**/api/participant/**', async (route) => {
    const name =
      route.request().headers().authorization === `Bearer ${alice}`
        ? 'Alex'
        : 'Robin'
    const path = new URL(route.request().url()).pathname.split('/').at(-1)
    if (path === 'me')
      return route.fulfill({
        json: {
          participantName: name,
          eventName: 'Testevent',
          eventStatus: 'DRAWN',
          hasRevealed: false,
        },
      })
    if (path === 'reveal')
      return route.fulfill({
        json: {
          recipientName: 'Old recipient',
          firstRevealedAt: '2026-12-11T12:00:00Z',
        },
      })
    if (path === 'recipient-photo') {
      await gate
      return route
        .fulfill({ status: 200, contentType: 'image/webp', body: 'late photo' })
        .catch(() => undefined)
    }
    return route.fulfill({ json: { total: 2, revealed: 1 } })
  })
  const observed = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            observed: { requested: number; aborted: number; urls: number }
          }
        ).observed,
    )
  try {
    await page.goto('/#token=' + alice)
    await page.getByRole('button', { name: trigger }).click()
    await page
      .getByRole('main')
      .getByRole('button', { name: 'Wichteln.exe' })
      .tap()
    await page.getByRole('button', { name: 'Jetzt ziehen' }).click()
    await expect(
      page.getByRole('dialog').getByText('Old recipient'),
    ).toBeVisible()
    await expect
      .poll(async () => {
        const { requested, aborted, urls } = await observed()
        return { outstanding: requested - aborted, urls }
      })
      .toEqual({ outstanding: 1, urls: 0 })
    const { requested } = await observed()
    await page.evaluate((token) => {
      location.hash = 'token=' + token
    }, robin)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect
      .poll(observed)
      .toEqual({ requested, aborted: requested, urls: 0 })
    respond()
    await page.getByRole('button', { name: trigger }).click()
    await expect(page.getByText('User: Robin')).toBeVisible()
    expect(await observed()).toEqual({ requested, aborted: requested, urls: 0 })
  } finally {
    respond()
  }
})
