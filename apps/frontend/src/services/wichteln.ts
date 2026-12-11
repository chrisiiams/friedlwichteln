export type Invitation = {
  participant: string
  recipient: string | null
  drawn: number
  total: number
}

export interface WichtelnService {
  getInvitation(token: string): Promise<Invitation | null>
  draw(token: string): Promise<Invitation | null>
}

// Fiktive Namen und ein fester Loskreis für die lokale Demo.
const names = [
  'Alex',
  'Robin',
  'Kim',
  'Sam',
  'Charlie',
  'Jules',
  'Toni',
  'Mika',
]
const tokens = names.map((name) => `demo-${name.toLowerCase()}`)
const initiallyDrawn = tokens.slice(5)
const storageKey = 'schrottwichteln-demo-v1'
const delay = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms))

function getDrawn() {
  const saved = window.localStorage.getItem(storageKey)
  const values: unknown = saved === null ? [] : JSON.parse(saved)
  if (!Array.isArray(values)) throw new Error('Ungültiger Demo-Speicher')
  return new Set([
    ...initiallyDrawn,
    ...tokens.filter((token) => values.includes(token)),
  ])
}

function invitation(index: number, drawn: Set<string>): Invitation {
  return {
    participant: names[index],
    recipient: drawn.has(tokens[index])
      ? names[(index + 1) % names.length]
      : null,
    drawn: drawn.size,
    total: names.length,
  }
}

export const wichtelnService: WichtelnService = {
  async getInvitation(token) {
    await delay(250)
    const index = tokens.indexOf(token)
    return index === -1 ? null : invitation(index, getDrawn())
  },
  async draw(token) {
    await delay(400)
    const index = tokens.indexOf(token)
    if (index === -1) return null
    const drawn = getDrawn()
    drawn.add(token)
    window.localStorage.setItem(storageKey, JSON.stringify([...drawn]))
    return invitation(index, drawn)
  },
}
