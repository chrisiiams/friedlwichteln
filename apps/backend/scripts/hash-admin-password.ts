import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { hashPassword } from '../src/auth/password.js'

async function readPassword() {
  if (!stdin.isTTY) {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of stdin) {
      size += chunk.length
      if (size > 1026) throw new Error('Password is too long')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
      .toString('utf8')
      .replace(/\r?\n$/, '')
  }

  process.stderr.write('Administrator password (hidden): ')
  const prompt = createInterface({
    input: stdin,
    output: new Writable({
      write(_chunk, _encoding, done) {
        done()
      },
    }),
    terminal: true,
  })
  try {
    return await new Promise<string>((resolve, reject) => {
      prompt.once('SIGINT', () => reject(new Error('Cancelled')))
      prompt.once('close', () => reject(new Error('Cancelled')))
      prompt.question('', resolve)
    })
  } finally {
    prompt.close()
    process.stderr.write('\n')
  }
}

try {
  const password = await readPassword()
  if (password.length < 12 || password.length > 256)
    throw new Error('Use 12 to 256 characters')
  stdout.write(`${await hashPassword(password)}\n`)
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'Password hashing failed'}\n`,
  )
  process.exitCode = 1
}
