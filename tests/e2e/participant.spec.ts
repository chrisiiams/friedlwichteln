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
  await page.keyboard.press('a')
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
  const task = page
    .getByRole('contentinfo')
    .getByRole('button', { name: 'Wichteln.exe' })
  await expect(task).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('button', { name: 'Geschenk öffnen' }),
  ).toBeDisabled()
  mock.setState('DRAWN')
  await page.getByRole('button', { name: 'Eventstatus aktualisieren' }).click()
  await page.getByRole('button', { name: 'Geschenk öffnen' }).click()
  await expect(page.getByText(/Los konnte nicht geöffnet/)).toBeVisible()
  await page
    .getByRole('button', { name: 'Geschenk öffnen' })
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
    page.getByRole('button', { name: 'Los erneut ansehen' }),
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
