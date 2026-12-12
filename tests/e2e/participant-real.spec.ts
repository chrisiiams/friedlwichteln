import { expect, test } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

test('real participant journey and protected photo on desktop and mobile', async ({
  browser,
  browserName,
  baseURL,
  request,
}) => {
  test.skip(
    !process.env.TEST_DATABASE_URL,
    'Set TEST_DATABASE_URL to run the real participant journey',
  )
  const database = process.env.TEST_DATABASE_URL!
  if (new URL(database).pathname !== '/friedlwichteln_test')
    throw new Error('Use an isolated test database')
  const db = new PrismaClient({ datasourceUrl: database })
  const directory = resolve('test-results/wic-005-006', browserName)
  const eventIds: string[] = []
  let adminCookie: string | undefined
  await mkdir(directory, { recursive: true })
  const desktop = await browser.newContext({
    baseURL,
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    viewport: { width: 1440, height: 900 },
  })
  const mobile = await browser.newContext({
    baseURL,
    deviceScaleFactor: 1,
    viewport: { width: 360, height: 740 },
    isMobile: browserName !== 'firefox',
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  try {
    const login = await request.post('/api/admin/login', {
      headers: { origin: baseURL! },
      data: { password: 'Local synthetic browser test password' },
    })
    expect(login.status()).toBe(204)
    adminCookie = login.headers()['set-cookie'].split(';')[0]
    const headers = { origin: baseURL!, cookie: adminCookie }
    const created = await request.post('/api/admin/events', {
      headers,
      data: { name: 'Familienwichteln · Dezember 1995' },
    })
    expect(created.status()).toBe(201)
    const { id } = await created.json()
    eventIds.push(id)
    const path = '/api/admin/events/' + id
    const add = async (name: string) => {
      const response = await request.post(path + '/participants', {
        headers,
        data: { name },
      })
      expect(response.status()).toBe(201)
      return response.json()
    }
    const alex = await add('Alex')
    const robin = await add('Robin')
    const fixturePage = await desktop.newPage()
    const imageData = await fixturePage.evaluate(
      async (svg) => {
        const image = new Image()
        image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        canvas.getContext('2d')!.drawImage(image, 0, 0)
        return canvas.toDataURL('image/png').split(',')[1]
      },
      `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="250">
      <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#326080"/><stop offset="1" stop-color="#c5dbdd"/></linearGradient></defs>
      <path fill="url(#sky)" d="M0 0h360v250H0z"/><circle fill="#f2dcb1" cx="265" cy="61" r="28"/>
      <path fill="#527480" d="M0 156 82 73l40 38 29-34 90 83 63-55 56 41v104H0z"/>
      <path fill="#eef2ed" d="M0 179q124-42 215-16t145 11v76H0z"/>
      <path fill="#25483c" d="M77 72 49 136h13l-21 39h24l-17 33h58l-15-33h23l-22-39h13zM298 105l-20 41h9l-17 35h13l-12 25h55l-13-25h10l-18-35h9z"/>
      <path fill="#794536" d="M180 169h53v48h-53z"/><path fill="#25252b" d="m171 175 36-32 36 32z"/><path fill="#efc578" d="M197 185h13v13h-13z"/>
    </svg>`,
    )
    await fixturePage.close()
    const fixture = Buffer.from(imageData, 'base64')
    for (const recipient of [alex, robin]) {
      const upload = await request.put(
        path + '/participants/' + recipient.participant.id + '/photo',
        {
          headers,
          multipart: {
            photo: {
              name: 'synthetic.png',
              mimeType: 'image/png',
              buffer: fixture,
            },
          },
        },
      )
      expect(upload.status()).toBe(204)
    }
    expect((await request.post(path + '/draw', { headers })).status()).toBe(200)
    expect(
      (
        await request.get('/api/participant/recipient-photo', {
          headers: { authorization: `Bearer ${alex.token}` },
        })
      ).status(),
    ).toBe(409)

    await desktop.addInitScript(() => {
      const observed = { starts: 0, stops: 0, resumes: 0, urls: 0, revoked: 0 }
      Object.assign(window, { observed })
      const create = URL.createObjectURL
      const revoke = URL.revokeObjectURL
      URL.createObjectURL = (blob) => {
        observed.urls++
        return create(blob)
      }
      URL.revokeObjectURL = (url) => {
        observed.revoked++
        revoke(url)
      }
      if (typeof AudioContext === 'undefined') return
      const createSource = AudioContext.prototype.createBufferSource
      const resume = AudioContext.prototype.resume
      AudioContext.prototype.createBufferSource = function () {
        const source = createSource.call(this)
        const start = source.start.bind(source)
        const stop = source.stop.bind(source)
        source.start = (...args) => {
          start(...args)
          observed.starts++
        }
        source.stop = (...args) => {
          stop(...args)
          observed.stops++
        }
        return source
      }
      AudioContext.prototype.resume = function () {
        observed.resumes++
        return resume.call(this)
      }
    })
    const page = await desktop.newPage()
    const observed = () =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              observed: {
                starts: number
                stops: number
                resumes: number
                urls: number
                revoked: number
              }
            }
          ).observed,
      )
    await page.goto('/#token=' + alex.token)
    await expect(
      page.getByRole('heading', { name: 'FRIEDL BIOS v1.95' }),
    ).toBeVisible()
    await page.screenshot({
      path: directory + '/01-dos-boot.png',
      animations: 'disabled',
    })
    expect(await observed()).toMatchObject({ starts: 0, resumes: 0 })
    await page
      .getByRole('button', { name: 'Press any key to continue...' })
      .press('Enter')
    await expect(page.getByText('User: Alex')).toBeVisible()
    await page.screenshot({
      path: directory + '/02-authenticated-login.png',
      animations: 'disabled',
    })
    const taskbar = page.getByRole('contentinfo')
    const mute = taskbar.getByRole('button', { name: 'Ton stumm' })
    await expect(mute).toBeVisible()
    const hasAudio = await page.evaluate(
      () => typeof AudioContext === 'function',
    )
    if (hasAudio) {
      await expect
        .poll(async () => (await observed()).resumes)
        .toBeGreaterThan(0)
      await expect.poll(observed).toMatchObject({ starts: 1, stops: 0 })
    } else {
      await expect(mute).toBeDisabled()
      await expect(mute).toHaveText('Ton nicht verfügbar')
    }
    await expect(
      page.getByRole('heading', { name: /Wichteln.exe/ }),
    ).toHaveCount(0)
    await page.screenshot({
      path: directory + '/03-retro-desktop.png',
      animations: 'disabled',
    })
    if (hasAudio) {
      await mute.click()
      await expect.poll(observed).toMatchObject({ starts: 1, stops: 1 })
      expect(
        await page.evaluate(() => localStorage.getItem('friedlwichteln-sound')),
      ).toBe('muted')
      await mute.click()
      await expect.poll(observed).toMatchObject({ starts: 2, stops: 1 })
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', {
          configurable: true,
          value: true,
        })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await expect.poll(observed).toMatchObject({ starts: 2, stops: 2 })
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', {
          configurable: true,
          value: false,
        })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await expect.poll(observed).toMatchObject({ starts: 3, stops: 2 })
    }
    await page
      .getByRole('main')
      .getByRole('button', { name: 'Wichteln.exe' })
      .dblclick()
    await expect(
      page.getByText('0 von 2 Wichteln haben ihr Los bereits geöffnet.'),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Alex' })).toBeVisible()
    await expect(
      page.getByRole('img', { name: 'Eigenes Profilfoto' }),
    ).toBeVisible()
    await expect(
      page.getByText('Wen wirst du dieses Jahr bewichteln?'),
    ).toBeVisible()
    await page.screenshot({
      path: directory + '/04-wichteln-app.png',
      animations: 'disabled',
    })
    await page.getByRole('button', { name: 'Jetzt ziehen' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Robin')).toBeVisible()
    const image = dialog.getByRole('img')
    await expect(image).toBeVisible()
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(360)
    await page.screenshot({
      path: directory + '/05-recipient-photo.png',
      animations: 'disabled',
    })
    await dialog.getByRole('button', { name: 'OK' }).click()
    await expect.poll(observed).toMatchObject({ urls: 2, revoked: 1 })
    await expect(
      page.getByText('1 von 2 Wichteln haben ihr Los bereits geöffnet.'),
    ).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(1440)

    const phone = await mobile.newPage()
    await phone.goto('/#token=' + robin.token)
    await phone
      .getByRole('button', { name: 'Press any key to continue...' })
      .tap()
    await phone
      .getByRole('main')
      .getByRole('button', { name: 'Wichteln.exe' })
      .tap()
    await expect(
      phone.getByText('Willkommen beim Friedlwichteln!'),
    ).toBeVisible()
    await expect(phone.getByRole('heading', { name: 'Robin' })).toBeVisible()
    await expect(
      phone.getByRole('img', { name: 'Eigenes Profilfoto' }),
    ).toBeVisible()
    await phone.screenshot({
      path: directory + '/07-mobile-profile.png',
      animations: 'disabled',
    })
    await phone.getByRole('button', { name: 'Jetzt ziehen' }).tap()
    await expect(phone.getByRole('dialog').getByText('Alex')).toBeVisible()
    const phoneImage = phone.getByRole('dialog').getByRole('img')
    await expect
      .poll(() =>
        phoneImage.evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBe(360)
    await phone.screenshot({
      path: directory + '/06-mobile-participant.png',
      animations: 'disabled',
    })
    expect(
      await phone.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360)

    await page.evaluate((token) => {
      location.hash = 'token=' + token
    }, robin.token)
    await expect(
      page.getByRole('img', { name: 'Eigenes Profilfoto' }),
    ).toHaveCount(0)
    await expect.poll(observed).toMatchObject({ urls: 2, revoked: 2 })
    await page
      .getByRole('button', { name: 'Press any key to continue...' })
      .click()
    await page
      .getByRole('main')
      .getByRole('button', { name: 'Wichteln.exe' })
      .click()
    await expect(page.getByRole('heading', { name: 'Robin' })).toBeVisible()
    await expect(
      page.getByRole('img', { name: 'Eigenes Profilfoto' }),
    ).toBeVisible()
    await expect.poll(observed).toMatchObject({ urls: 3, revoked: 2 })
  } finally {
    await desktop.close()
    await mobile.close()
    const where = { eventId: { in: eventIds } }
    const participants = await db.participant.findMany({
      where,
      select: { eventId: true, id: true },
    })
    if (adminCookie) {
      for (const person of participants)
        await request.delete(
          `/api/admin/events/${person.eventId}/participants/${person.id}/photo`,
          { headers: { origin: baseURL!, cookie: adminCookie } },
        )
      const tokenHash = createHash('sha256')
        .update(adminCookie.split('=')[1])
        .digest('hex')
      await db.adminSession.deleteMany({ where: { tokenHash } })
    }
    await db.assignment.deleteMany({ where })
    await db.participant.deleteMany({ where })
    await db.event.deleteMany({ where: { id: { in: eventIds } } })
    await db.$disconnect()
  }
})
