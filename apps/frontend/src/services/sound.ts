import { useEffect, useState } from 'react'

const preference = 'friedlwichteln-sound'
const beat = 0.27
// Jingle Bells chorus, James Lord Pierpont (1857). Original two-voice arrangement.
const melody = [
  [64, 1],
  [64, 1],
  [64, 2],
  [64, 1],
  [64, 1],
  [64, 2],
  [64, 1],
  [67, 1],
  [60, 1.5],
  [62, 0.5],
  [64, 4],
  [65, 1],
  [65, 1],
  [65, 1.5],
  [65, 0.5],
  [65, 1],
  [64, 1],
  [64, 1],
  [64, 0.5],
  [64, 0.5],
  [64, 1],
  [62, 1],
  [62, 1],
  [64, 1],
  [62, 2],
  [67, 2],
  [64, 1],
  [64, 1],
  [64, 2],
  [64, 1],
  [64, 1],
  [64, 2],
  [64, 1],
  [67, 1],
  [60, 1.5],
  [62, 0.5],
  [64, 4],
  [65, 1],
  [65, 1],
  [65, 1.5],
  [65, 0.5],
  [65, 1],
  [64, 1],
  [64, 1],
  [64, 0.5],
  [64, 0.5],
  [67, 1],
  [67, 1],
  [65, 1],
  [62, 1],
  [60, 4],
]

function arrangement(context: AudioContext) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(
    1,
    Math.ceil(
      rate * beat * melody.reduce((sum, [, length]) => sum + length, 0),
    ),
    rate,
  )
  const samples = buffer.getChannelData(0)

  function note(
    midi: number,
    when: number,
    duration: number,
    volume: number,
    lead: boolean,
  ) {
    const start = Math.round(when * rate)
    const length = Math.min(samples.length - start, Math.round(duration * rate))
    const frequency = 440 * 2 ** ((midi - 69) / 12)
    for (let index = 0; index < length; index++) {
      const t = index / rate
      const phase = 2 * Math.PI * frequency * t
      const envelope =
        Math.min(1, t / 0.008, (length - index) / (rate * 0.035)) *
        Math.exp(-t * 3)
      const wave = lead
        ? Math.sin(phase) + 0.28 * Math.sin(phase * 3)
        : Math.sin(phase)
      samples[start + index] += wave * envelope * volume
    }
  }

  let position = 0
  for (const [midi, length] of melody) {
    note(midi, position * beat, length * beat * 0.88, 0.065, true)
    position += length
  }
  const bass = [48, 48, 48, 48, 53, 48, 55, 55, 48, 48, 48, 48, 53, 48, 55, 48]
  for (let bar = 0; bar < bass.length; bar++) {
    note(bass[bar], bar * 4 * beat, beat * 1.4, 0.037, false)
    note(bass[bar] + 7, (bar * 4 + 2) * beat, beat * 1.15, 0.023, false)
  }
  return buffer
}

class Sound {
  private context?: AudioContext
  private buffer?: AudioBuffer
  private loop?: AudioBufferSourceNode
  private offset = 0
  private startedAt = 0
  unavailable = false

  unlock() {
    try {
      this.context ??= new AudioContext()
      void this.context.resume().catch(() => undefined)
    } catch {
      this.unavailable = true
    }
  }

  play() {
    if (!this.context || this.loop) return
    try {
      void this.context.resume().catch(() => undefined)
      this.buffer ??= arrangement(this.context)
      const source = this.context.createBufferSource()
      source.buffer = this.buffer
      source.loop = true
      source.connect(this.context.destination)
      source.start(0, this.offset)
      this.startedAt = this.context.currentTime
      this.loop = source
    } catch {
      this.unavailable = true
    }
  }

  pause() {
    if (!this.loop || !this.context || !this.buffer) return
    this.offset =
      (this.offset + this.context.currentTime - this.startedAt) %
      this.buffer.duration
    this.loop.stop()
    this.loop.disconnect()
    this.loop = undefined
  }

  close() {
    this.pause()
    void this.context?.close().catch(() => undefined)
    this.context = undefined
    this.buffer = undefined
    this.offset = 0
  }
}

export function useSound(desktop: boolean) {
  const [engine] = useState(() => new Sound())
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem(preference) === 'muted'
    } catch {
      return false
    }
  })
  const [unavailable, setUnavailable] = useState(false)

  function unlock() {
    engine.unlock()
    if (engine.unavailable) setUnavailable(true)
  }

  function toggle() {
    if (muted) unlock()
    setMuted(!muted)
    try {
      localStorage.setItem(preference, muted ? 'on' : 'muted')
    } catch {
      /* Optional preference. */
    }
  }

  useEffect(() => {
    function sync() {
      if (desktop && !muted && !document.hidden) engine.play()
      else engine.pause()
      if (engine.unavailable) setUnavailable(true)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      engine.pause()
    }
  }, [desktop, muted, engine])
  useEffect(() => () => engine.close(), [engine])

  return { unlock, toggle, muted, unavailable }
}
