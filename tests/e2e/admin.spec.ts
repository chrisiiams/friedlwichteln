import { expect, test } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const password = 'Local synthetic browser test password'

test('admin manages an event through the real API without seeing assignments', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(
    !process.env.TEST_DATABASE_URL,
    'Set TEST_DATABASE_URL to run the real administrator workflow',
  )
  test.setTimeout(90000)
  const database = process.env.TEST_DATABASE_URL!
  if (new URL(database).pathname !== '/friedlwichteln_test')
    throw new Error('Use an isolated test database')
  const db = new PrismaClient({ datasourceUrl: database })
  const directory = resolve('test-results/wic-007', browserName)
  await mkdir(directory, { recursive: true })
  const desktop = await browser.newContext({
    baseURL,
    deviceScaleFactor: 1,
    viewport: { width: 1440, height: 900 },
  })
  const mobile = await browser.newContext({
    baseURL,
    deviceScaleFactor: 1,
    viewport: { width: 360, height: 740 },
    isMobile: browserName !== 'firefox',
    hasTouch: true,
  })
  const names = [
    `Familienwichteln '95 · ${randomUUID().slice(0, 6)}`,
    `Winterrunde · ${randomUUID().slice(0, 6)}`,
  ]
  const sessionHashes = new Set<string>()
  const page = await desktop.newPage()
  const dialog = page.getByRole('dialog')
  const ok = async () => {
    await dialog.getByRole('button', { name: 'OK' }).click()
  }
  const tab = (name: string) => page.getByRole('tab', { name, exact: true })
  const screenshot = (name: string) =>
    page.screenshot({ path: directory + '/' + name, animations: 'disabled' })
  async function rememberCookies() {
    for (const cookie of await desktop.cookies()) {
      if (cookie.name === 'friedlwichteln-admin')
        sessionHashes.add(
          createHash('sha256').update(cookie.value).digest('hex'),
        )
    }
  }
  async function login(value: string) {
    await page.getByLabel('Administratorpasswort').fill(value)
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  }
  async function create(name: string) {
    await page.getByLabel('Veranstaltungsname').fill(name)
    await page.getByRole('button', { name: 'Veranstaltung anlegen' }).click()
    await expect(
      dialog.getByText('Die Veranstaltung wurde angelegt.'),
    ).toBeVisible()
    await ok()
    return page.getByLabel('Veranstaltung', { exact: true }).inputValue()
  }
  async function add(name: string) {
    await page.getByLabel('Teilnehmername').fill(name)
    await page.getByRole('button', { name: 'Teilnehmer hinzufügen' }).click()
    await expect(dialog.getByText(name, { exact: true })).toBeVisible()
    return new URL(
      await dialog.getByLabel('Einladungslink').inputValue(),
    ).hash.slice(7)
  }
  function participantRow(name: string) {
    return page
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name, exact: true }) })
  }
  try {
    await desktop.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: undefined,
      })
    })
    await page.goto('/admin')
    await expect(
      page.getByRole('heading', { name: "Friedlwichteln '95 – Anmeldung" }),
    ).toBeVisible()
    await expect(page.getByLabel('Administratorpasswort')).toBeVisible()
    await screenshot('01-admin-login.png')
    await login('incorrect synthetic password')
    await expect(dialog.getByText(/Passwort ist ungültig/)).toBeVisible()
    await ok()
    await login(password)
    await expect(
      page.getByRole('heading', { name: 'Wichtelverwaltung.exe' }),
    ).toBeVisible()
    await rememberCookies()
    const firstId = await create(names[0])
    const secondId = await create(names[1])
    expect(firstId).not.toBe(secondId)
    await page
      .getByLabel('Veranstaltung', { exact: true })
      .selectOption(firstId)
    await expect(page.getByText('Status: Vorbereitung')).toBeVisible()
    await screenshot('02-events.png')

    await tab('Veranstaltungen').focus()
    await page.keyboard.press('ArrowRight')
    await expect(tab('Teilnehmer')).toBeFocused()
    const alexToken = await add('Alex')
    await dialog.getByRole('button', { name: 'Link kopieren' }).click()
    await expect(dialog.getByText(/manuell kopieren/)).toBeVisible()
    await screenshot('05-invitation.png')
    await dialog.getByRole('button', { name: 'Schließen' }).click()
    await add('Robin')
    await dialog.getByRole('button', { name: 'Schließen' }).click()
    await add('Temporär')
    await dialog.getByRole('button', { name: 'Schließen' }).click()
    await participantRow('Temporär')
      .getByRole('button', { name: 'Entfernen' })
      .click()
    await dialog.getByRole('button', { name: 'Entfernen' }).click()
    await ok()
    await expect(participantRow('Temporär')).toHaveCount(0)
    await screenshot('03-participants.png')

    const fixturePage = await desktop.newPage()
    const syntheticImage = await fixturePage.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 220
      canvas.height = 140
      const context = canvas.getContext('2d')!
      context.fillStyle = '#206070'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.fillStyle = '#ffd477'
      context.fillRect(80, 46, 60, 53)
      context.fillStyle = '#ae2c42'
      context.fillRect(62, 92, 96, 46)
      return canvas.toDataURL('image/png').split(',')[1]
    })
    await fixturePage.close()
    await participantRow('Robin')
      .getByRole('button', { name: 'Foto hochladen' })
      .click()
    await dialog.getByLabel('Fotodatei für Robin').setInputFiles({
      name: 'synthetic.png',
      mimeType: 'image/png',
      buffer: Buffer.from(syntheticImage, 'base64'),
    })
    await expect(
      dialog.getByRole('img', { name: 'Lokale Fotovorschau' }),
    ).toBeVisible()
    await screenshot('04-photo-upload.png')
    await dialog.getByRole('button', { name: 'Hochladen' }).click()
    await expect(dialog.getByText('Das Foto wurde gespeichert.')).toBeVisible()
    await ok()
    const before = await db.participant.findFirstOrThrow({
      where: { eventId: firstId, name: 'Robin' },
    })
    expect(before.photoKey).toBeTruthy()
    await participantRow('Robin')
      .getByRole('button', { name: 'Foto ersetzen' })
      .click()
    await dialog.getByLabel('Fotodatei für Robin').setInputFiles({
      name: 'replacement.png',
      mimeType: 'image/png',
      buffer: Buffer.from(syntheticImage, 'base64'),
    })
    await dialog.getByRole('button', { name: 'Hochladen' }).click()
    await ok()
    const after = await db.participant.findUniqueOrThrow({
      where: { id: before.id },
    })
    expect(after.photoKey).toBeTruthy()
    expect(after.photoKey).not.toBe(before.photoKey)
    await participantRow('Robin')
      .getByRole('button', { name: 'Foto löschen' })
      .click()
    await dialog.getByRole('button', { name: 'Foto löschen' }).click()
    await ok()
    await expect(participantRow('Robin').getByText('Kein Foto')).toBeVisible()

    await tab('Einladungen').click()
    const alex = page.getByRole('listitem').filter({ hasText: 'Alex' })
    await alex.getByRole('button', { name: 'Einladung erneuern' }).click()
    await expect(dialog.getByText(/sofort ungültig/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Einladung erneuern' }).click()
    const freshToken = new URL(
      await dialog.getByLabel('Einladungslink').inputValue(),
    ).hash.slice(7)
    expect(freshToken).not.toBe(alexToken)
    await dialog.getByRole('button', { name: 'Schließen' }).click()
    expect(
      (
        await desktop.request.get('/api/participant/me', {
          headers: { authorization: `Bearer ${alexToken}` },
        })
      ).status(),
    ).toBe(401)
    await page.reload()
    await expect(
      page.getByRole('heading', { name: 'Wichtelverwaltung.exe' }),
    ).toBeVisible()
    await expect(page.getByLabel('Einladungslink')).toHaveCount(0)
    await page
      .getByLabel('Veranstaltung', { exact: true })
      .selectOption(firstId)
    await tab('Auslosung').click()
    await page.getByRole('button', { name: 'Auslosung starten' }).click()
    await screenshot('06-draw-confirmation.png')
    let draws = 0
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/draw'))
        draws++
    })
    await dialog
      .getByRole('button', { name: 'Auslosung starten' })
      .evaluate((button: HTMLButtonElement) => {
        button.click()
        button.click()
      })
    await ok()
    expect(draws).toBe(1)
    await expect(
      page.getByRole('button', { name: 'Auslosung starten' }),
    ).toBeDisabled()
    expect(
      (
        await desktop.request.post('/api/participant/reveal', {
          headers: { authorization: `Bearer ${freshToken}` },
        })
      ).status(),
    ).toBe(200)
    await page.getByRole('button', { name: 'Aktualisieren' }).click()
    await expect(
      page.getByText('1 von 2 Wichteln haben ihr Los bereits geöffnet.'),
    ).toBeVisible()
    await screenshot('07-draw-progress.png')

    const cookies = await desktop.cookies()
    await mobile.addCookies(cookies)
    const phone = await mobile.newPage()
    await phone.goto('/admin')
    await phone
      .getByLabel('Veranstaltung', { exact: true })
      .selectOption(firstId)
    await phone.getByRole('tab', { name: 'Teilnehmer' }).tap()
    await expect(
      phone.getByText('Die Teilnehmerliste ist nach der Auslosung gesperrt.'),
    ).toBeVisible()
    expect(
      await phone.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360)
    await phone.screenshot({
      path: directory + '/08-mobile-admin.png',
      animations: 'disabled',
    })

    await tab('Teilnehmer').click()
    await expect(
      page.getByRole('button', { name: 'Teilnehmer hinzufügen' }),
    ).toBeDisabled()
    await expect(
      participantRow('Alex').getByRole('button', { name: 'Entfernen' }),
    ).toBeDisabled()
    const response = await desktop.request.get('/api/admin/events/' + firstId)
    const detail = await response.json()
    expect(Object.keys(detail).sort()).toEqual([
      'createdAt',
      'id',
      'name',
      'participants',
      'status',
      'updatedAt',
    ])
    expect(detail.participants).toContainEqual({
      id: expect.any(String),
      name: 'Alex',
      hasRevealed: true,
      firstRevealedAt: expect.any(String),
      hasPhoto: false,
    })
    expect(JSON.stringify(detail)).not.toMatch(
      /recipientId|giverId|photoKey|tokenHash|assignment/i,
    )

    await tab('Veranstaltungen').click()
    await page
      .getByRole('button', { name: 'Veranstaltung abschließen' })
      .click()
    await dialog
      .getByRole('button', { name: 'Veranstaltung abschließen' })
      .click()
    await ok()
    await expect(page.getByText('Status: Abgeschlossen')).toBeVisible()
    expect(
      (
        await desktop.request.get('/api/participant/me', {
          headers: { authorization: `Bearer ${freshToken}` },
        })
      ).status(),
    ).toBe(401)
    await page.getByRole('button', { name: 'Abmelden' }).click()
    await expect(page.getByLabel('Administratorpasswort')).toBeVisible()
    await phone.getByRole('button', { name: 'Aktualisieren' }).click()
    await expect(
      phone.getByRole('dialog', { name: 'Sitzung abgelaufen' }),
    ).toBeVisible()
  } finally {
    await rememberCookies()
    const fixtureEvents = await db.event.findMany({
      where: { name: { in: names } },
      select: { id: true },
    })
    const ids = fixtureEvents.map(({ id }) => id)
    const where = { eventId: { in: ids } }
    await desktop.close()
    await mobile.close()
    await db.assignment.deleteMany({ where })
    await db.participant.deleteMany({ where })
    await db.event.deleteMany({ where: { id: { in: ids } } })
    await db.adminSession.deleteMany({
      where: { tokenHash: { in: [...sessionHashes] } },
    })
    await db.$disconnect()
  }
})
