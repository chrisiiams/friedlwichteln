import { resolve } from 'node:path'
import { PrismaClient } from '@prisma/client'
import sharp from 'sharp'
import { createEventService } from '../src/domain/events.js'
import { createPhotoStore } from '../src/photos.js'

const demoName = 'Friedlwichteln 1995 – Demo'
const frontend = 'http://127.0.0.1:5173'
const portraits = [
  ['Chris', '#245668', '#aa5c46', '#332827'],
  ['Alex', '#7b5341', '#3f6c6d', '#503723'],
  ['Robin', '#504d75', '#9c612d', '#332a32'],
  ['Kim', '#316761', '#804761', '#242139'],
  ['Sam', '#6b5b39', '#305578', '#543023'],
  ['Jules', '#6c4255', '#407650', '#623d29'],
  ['Toni', '#3e5a84', '#934745', '#3b323d'],
  ['Mika', '#4b6a48', '#72598b', '#362c27'],
] as const

function localDatabase() {
  if (process.env.NODE_ENV && process.env.NODE_ENV !== 'development') {
    throw new Error('Demo seeding is available only in development.')
  }
  const url = URL.parse(process.env.DATABASE_URL ?? '')
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.pathname !== '/friedlwichteln_demo' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Set DATABASE_URL to a loopback PostgreSQL URL for friedlwichteln_demo without query parameters. See README.md.',
    )
  }
  return url.href
}

function portrait(
  background: string,
  sweater: string,
  hair: string,
  index: number,
) {
  const scarf = index % 2 === 0 ? '#f2bb61' : '#9ad9cb'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="280" viewBox="0 0 320 280">
    <rect width="320" height="280" fill="${background}"/>
    <circle cx="160" cy="127" r="95" fill="#ffffff" opacity=".14"/>
    <path d="M25 280q16-81 135-81t135 81" fill="${sweater}"/>
    <path d="M133 176h54v45h-54z" fill="#ce8c69"/>
    <ellipse cx="160" cy="128" rx="59" ry="76" fill="#e1a782"/>
    <path d="M101 117q-9-67 58-67 65 0 62 64-27-12-47-39-21 34-73 42" fill="${hair}"/>
    <circle cx="138" cy="128" r="4" fill="#382a2c"/><circle cx="182" cy="128" r="4" fill="#382a2c"/>
    <path d="M147 158q13 13 26 0" fill="none" stroke="#754940" stroke-width="3" stroke-linecap="round"/>
    <path d="M113 211q47 20 94 0l-7 26q-40 20-80 0zM175 230h20v42h-20z" fill="${scarf}"/>
    <path d="M54 68h16m-8-8v16m178-20h16m-8-8v16M264 167h16m-8-8v16" stroke="#f4e3ba" stroke-width="3"/>
  </svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

async function seed(url: string) {
  const db = new PrismaClient({ datasourceUrl: url })
  const events = createEventService(db)
  const photos = createPhotoStore(
    resolve(
      import.meta.dirname,
      '..',
      process.env.PHOTO_STORAGE_DIR?.trim() || 'participant-photos',
    ),
  )
  let stage =
    'connecting to local PostgreSQL. Start the database and verify DATABASE_URL'
  try {
    await db.$queryRaw`SELECT 1`
    stage = 'checking migrations. Run npm run db:migrate'
    await db.participant.findFirst({ select: { photoKey: true } })
    stage = 'creating the demo event'
    const event = await events.createEvent(demoName)
    stage = `creating participants and photos for demo event ${event.id}`
    const invitations: { name: string; token: string }[] = []
    for (const [
      index,
      [name, background, sweater, hair],
    ] of portraits.entries()) {
      const { participant, token } = await events.addParticipant(event.id, name)
      const key = await photos.write(
        await portrait(background, sweater, hair, index),
      )
      await events.setParticipantPhoto(event.id, participant.id, key)
      invitations.push({ name, token })
    }
    stage = `drawing demo event ${event.id}`
    await events.drawEvent(event.id)
    console.log(
      `\n${demoName} (${event.id})\nKeep these local invitation links private.\n`,
    )
    for (const { name, token } of invitations)
      console.log(`${name}\t${frontend}/#token=${token}`)
  } catch {
    throw new Error(`Demo seed stopped while ${stage}.`)
  } finally {
    await db.$disconnect()
  }
}

try {
  await seed(localDatabase())
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Demo seeding failed.')
  process.exitCode = 1
}
