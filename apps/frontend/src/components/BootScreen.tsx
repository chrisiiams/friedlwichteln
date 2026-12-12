import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  unavailable,
  type Participant,
  type ParticipantClient,
} from '../services/participant'
import { delay, reducedMotion } from '../services/timing'
import styles from './BootScreen.module.scss'

const startup = [
  'Memory Test ............... 640K OK',
  'Loading WICHTEL.SYS ........... OK',
  'Initializing network ............',
  'Checking invitation .............',
]

export function BootScreen({
  client,
  invalid,
  activateAudio,
  onLogin,
  onInvalid,
}: {
  client: ParticipantClient | null
  invalid: boolean
  activateAudio: () => void
  onLogin: (participant: Participant) => void
  onInvalid: () => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [lines, setLines] = useState(0)
  const [participant, setParticipant] = useState<Participant>()
  const [error, setError] = useState<'missing' | 'invalid' | 'network'>()
  const decorative = useRef<AbortController | null>(null)
  const start = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)

  const begin = useCallback(() => {
    if (busy.current) return
    busy.current = Boolean(client)
    activateAudio()
    setError(client ? undefined : invalid ? 'invalid' : 'missing')
    setLines(0)
    setAttempt((previous) => previous + 1)
  }, [activateAudio, client, invalid])

  useLayoutEffect(() => {
    if (attempt) return
    function keydown(event: KeyboardEvent) {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.repeat ||
        ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(event.key)
      )
        return
      if (
        event.target === start.current &&
        (event.key === 'Enter' || event.key === ' ')
      )
        return
      event.preventDefault()
      begin()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [attempt, begin])

  useEffect(() => {
    if (!attempt || !client) return
    const lifecycle = new AbortController()
    const decoration = new AbortController()
    decorative.current = decoration
    if (reducedMotion()) decoration.abort()

    const authenticated = client
      .me(AbortSignal.any([lifecycle.signal, AbortSignal.timeout(12000)]))
      .then(
        (value) => ({ value }),
        (failure: unknown) => ({ failure }),
      )
    void (async () => {
      for (let index = 0; index < startup.length; index++) {
        await delay(350, decoration.signal)
        if (lifecycle.signal.aborted) return
        setLines(index + 1)
      }
      const result = await authenticated
      if (lifecycle.signal.aborted) return
      if ('failure' in result || result.value.eventStatus === 'CLOSED') {
        const denied = 'failure' in result ? unavailable(result.failure) : true
        if (denied) onInvalid()
        setError(denied ? 'invalid' : 'network')
        busy.current = false
        return
      }
      setParticipant(result.value)
      await delay(1650, decoration.signal)
      if (decoration.signal.aborted) await delay(650, lifecycle.signal)
      if (!lifecycle.signal.aborted) onLogin(result.value)
    })()
    return () => {
      lifecycle.abort()
      decoration.abort()
    }
  }, [attempt, client, onInvalid, onLogin])

  return (
    <main className={styles.boot}>
      <div className={styles.terminal}>
        <header className={styles.heading}>
          <span aria-hidden="true" className={styles.chip}>
            F
          </span>
          <div>
            <h1>FRIEDL BIOS v1.95</h1>
            <p>Copyright (C) 1995 Friedl Computer Systems</p>
          </div>
        </header>
        <div className={styles.output}>
          <p className={styles.date}>SYSTEM STARTUP / DECEMBER 1995</p>
          <div aria-live="polite">
            {startup.slice(0, lines).map((line, index) => (
              <div key={line}>
                {participant && index === 2
                  ? 'Initializing network ......... OK'
                  : participant && index === 3
                    ? 'Checking invitation .......... OK'
                    : line}
              </div>
            ))}
            {participant && (
              <div className={styles.login}>
                <strong>LOGIN SUCCESSFUL</strong>
                <div>User: {participant.participantName}</div>
                <br />
                <div>Initializing desktop ......... OK</div>
                <div>Starting Friedlwichteln 95...</div>
              </div>
            )}
          </div>
          {!attempt && (
            <button className={styles.command} ref={start} onClick={begin}>
              Press any key to continue...{' '}
              <span className={styles.cursor} aria-hidden="true" />
            </button>
          )}
          {attempt > 0 && !error && !participant && (
            <span className={styles.cursor} aria-hidden="true" />
          )}
          {error && (
            <div className={styles.failure} role="alert">
              <strong>
                {error === 'network' ? 'NETWORK ERROR' : 'INVITATION ERROR'}
              </strong>
              <p>
                {error === 'network'
                  ? 'Der Server ist gerade nicht erreichbar. Prüfe deine Verbindung und versuche es erneut.'
                  : error === 'missing'
                    ? 'Keine Einladung gefunden. Öffne deinen persönlichen Einladungslink.'
                    : 'Die Einladung ist ungültig, wurde ersetzt oder das Wichteln ist geschlossen. Frag bei der Organisation nach.'}
              </p>
              {error === 'network' && (
                <button className={styles.command} onClick={begin}>
                  Erneut versuchen
                </button>
              )}
            </div>
          )}
        </div>
        {attempt > 0 && !error && (
          <button
            className={styles.skip}
            onClick={() => decorative.current?.abort()}
          >
            Startanimation überspringen
          </button>
        )}
      </div>
    </main>
  )
}
