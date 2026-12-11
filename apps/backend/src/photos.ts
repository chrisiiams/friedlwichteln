import { Busboy } from '@fastify/busboy'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import {
  photoUploadField,
  recipientPhotoContentType,
} from '@friedlwichteln/shared'
import { ApiError } from './routes/errors.js'

const maxFileBytes = 4 * 1024 * 1024
export const photoBodyLimit = maxFileBytes + 16 * 1024
const maxPixels = 16_000_000

function invalidPhoto() {
  return new ApiError(
    400,
    'INVALID_PHOTO',
    'Upload one valid JPEG, PNG or WebP photograph',
  )
}

export function readPhotoUpload(body: Buffer, contentType: string) {
  return new Promise<Buffer>((resolve, reject) => {
    try {
      const parser = new Busboy({
        headers: { 'content-type': contentType },
        limits: {
          fileSize: maxFileBytes + 1,
          files: 1,
          fields: 0,
          parts: 2,
          headerPairs: 16,
        },
      })
      const chunks: Buffer[] = []
      let accepted = false
      let length = 0
      parser.on('file', (field, file) => {
        accepted = field === photoUploadField
        file.on('limit', () =>
          reject(
            new ApiError(413, 'BODY_TOO_LARGE', 'Photograph exceeds 4 MiB'),
          ),
        )
        file.on('error', () => reject(invalidPhoto()))
        file.on('data', (chunk: Buffer) => {
          length += chunk.length
          if (length <= maxFileBytes) chunks.push(chunk)
        })
      })
      for (const limit of ['partsLimit', 'filesLimit', 'fieldsLimit']) {
        parser.on(limit, () => reject(invalidPhoto()))
      }
      parser.on('error', () => reject(invalidPhoto()))
      parser.on('finish', () => {
        if (length > maxFileBytes)
          reject(
            new ApiError(413, 'BODY_TOO_LARGE', 'Photograph exceeds 4 MiB'),
          )
        else if (!accepted || !length) reject(invalidPhoto())
        else resolve(Buffer.concat(chunks))
      })
      parser.end(body)
    } catch {
      reject(invalidPhoto())
    }
  })
}

function detectFormat(buffer: Buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
    return 'jpeg'
  if (
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return 'png'
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'webp'
  throw invalidPhoto()
}

export const photoContentType = recipientPhotoContentType

export function createPhotoStore(directory: string) {
  let activeDecodes = 0
  function photoPath(key: string) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(key))
      throw new Error('Invalid stored photograph key')
    return join(directory, `${key}.webp`)
  }

  return {
    async write(upload: Buffer) {
      if (activeDecodes >= 2)
        throw new ApiError(
          503,
          'PHOTO_PROCESSING_BUSY',
          'Photograph processing is busy. Please retry.',
        )
      let encoded: Buffer
      activeDecodes++
      try {
        const format = detectFormat(upload)
        const image = sharp(upload, {
          limitInputPixels: maxPixels,
          failOn: 'warning',
        })
        const meta = await image.metadata()
        if (
          meta.format !== format ||
          !meta.width ||
          !meta.height ||
          meta.width > 6000 ||
          meta.height > 6000 ||
          (meta.pages ?? 1) !== 1
        )
          throw invalidPhoto()
        encoded = await image
          .autoOrient()
          .resize({
            width: 1280,
            height: 1280,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 84 })
          .toBuffer()
      } catch {
        throw invalidPhoto()
      } finally {
        activeDecodes--
      }
      await mkdir(directory, { recursive: true, mode: 0o700 })
      const key = randomUUID()
      const path = photoPath(key)
      try {
        await writeFile(path, encoded, { flag: 'wx', mode: 0o600 })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST')
          await rm(path, { force: true }).catch(() => undefined)
        throw error
      }
      return key
    },
    remove(key: string) {
      return rm(photoPath(key), { force: true })
    },
    async read(key: string) {
      try {
        return await readFile(photoPath(key))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    },
  }
}
