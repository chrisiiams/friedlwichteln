import { useEffect, useRef, useState } from 'react'
import {
  ParticipantError,
  unavailable,
  type Participant,
  type ParticipantClient,
  type Progress,
  type Reveal,
} from '../services/participant'
import type { useSound } from '../services/sound'
import { delay, reducedMotion } from '../services/timing'
import { PixelGift, PixelTree } from './PixelArt'
import { RecipientDialog } from './RecipientDialog'
import { ProtectedPhoto } from './ProtectedPhoto'
import { RetroButton, RetroWindow, SegmentedProgress } from './Retro'
import styles from './Desktop.module.scss'

const clockFormat = new Intl.DateTimeFormat('de-DE', {
  hour: '2-digit',
  minute: '2-digit',
})

function Taskbar({
  open,
  onToggle,
  sound,
}: {
  open: boolean
  onToggle: () => void
  sound: ReturnType<typeof useSound>
}) {
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <footer className={styles.taskbar} aria-label="Taskleiste">
      <RetroButton aria-pressed={open} onClick={onToggle}>
        <PixelGift /> Wichteln.exe
      </RetroButton>
      <div className={styles.tray}>
        <RetroButton
          onClick={sound.toggle}
          disabled={sound.unavailable}
          aria-label="Ton stumm"
          aria-pressed={sound.muted}
        >
          {sound.unavailable
            ? 'Ton nicht verfügbar'
            : sound.muted
              ? 'Ton aus'
              : 'Ton an'}
        </RetroButton>
        <time aria-label="Lokale Uhrzeit">{clockFormat.format(clock)}</time>
      </div>
    </footer>
  )
}

export function Desktop({
  initial,
  client,
  sound,
  onInvalid,
}: {
  initial: Participant
  client: ParticipantClient
  sound: ReturnType<typeof useSound>
  onInvalid: () => void
}) {
  const [participant, setParticipant] = useState(initial)
  const [open, setOpen] = useState(false)
  const [progress, setProgress] = useState<Progress>()
  const [progressError, setProgressError] = useState(false)
  const [sync, setSync] = useState(0)
  const [pending, setPending] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [reveal, setReveal] = useState<Reveal>()
  const [showReveal, setShowReveal] = useState(false)
  const shortcut = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const action = useRef<AbortController | null>(null)

  useEffect(() => {
    if (open) close.current?.focus()
    else shortcut.current?.focus()
  }, [open])
  useEffect(() => () => action.current?.abort(), [])
  useEffect(() => {
    let run: AbortController | undefined
    function reconcile() {
      run?.abort()
      if (document.hidden) return
      const controller = new AbortController()
      run = controller
      void (async () => {
        while (!controller.signal.aborted) {
          try {
            const counts = await client.progress(
              AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
            )
            if (!controller.signal.aborted) {
              setProgress(counts)
              setProgressError(false)
            }
          } catch (failure) {
            if (controller.signal.aborted) return
            if (unavailable(failure)) {
              onInvalid()
              return
            }
            setProgressError(true)
          }
          await delay(20000, controller.signal)
        }
      })()
    }
    reconcile()
    document.addEventListener('visibilitychange', reconcile)
    return () => {
      run?.abort()
      document.removeEventListener('visibilitychange', reconcile)
    }
  }, [client, onInvalid, sync])

  async function refresh() {
    if (action.current) return
    const controller = new AbortController()
    action.current = controller
    setRefreshing(true)
    try {
      const current = await client.me(
        AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      )
      if (controller.signal.aborted) return
      if (current.eventStatus === 'CLOSED') {
        onInvalid()
        return
      }
      setParticipant(current)
      setError('')
      setSync((value) => value + 1)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (unavailable(failure)) onInvalid()
      else
        setError(
          'Der Eventstatus konnte nicht aktualisiert werden. Bitte versuche es erneut.',
        )
    } finally {
      if (action.current === controller) action.current = null
      if (!controller.signal.aborted) setRefreshing(false)
    }
  }

  async function openGift() {
    if (action.current || participant.eventStatus !== 'DRAWN') return
    const controller = new AbortController()
    action.current = controller
    setPending(true)
    setError('')
    try {
      const [result] = await Promise.all([
        client.reveal(
          AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        ),
        delay(
          reducedMotion() || participant.hasRevealed ? 0 : 660,
          controller.signal,
        ),
      ])
      if (controller.signal.aborted) return
      setReveal(result)
      setParticipant((current) => ({ ...current, hasRevealed: true }))
      setShowReveal(true)
      setSync((value) => value + 1)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (unavailable(failure)) onInvalid()
      else if (
        failure instanceof ParticipantError &&
        failure.code === 'INVALID_STATE'
      ) {
        setError(
          'Das Los ist noch nicht verfügbar. Aktualisiere den Eventstatus.',
        )
      } else
        setError(
          'Das Los konnte nicht geöffnet werden. Bitte versuche es erneut.',
        )
    } finally {
      if (action.current === controller) action.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return (
    <div className={styles.desktop}>
      <main className={styles.workspace}>
        <button
          className={styles.shortcut}
          type="button"
          ref={shortcut}
          onClick={() => setOpen(true)}
          onDoubleClick={() => setOpen(true)}
        >
          <PixelGift />
          <span>Wichteln.exe</span>
        </button>
        <div className={styles.wallpaper} aria-hidden="true">
          <PixelTree />
          <span>Friedlwichteln ’95</span>
        </div>
        {open && (
          <div className={styles.windowPosition}>
            <RetroWindow
              title="Friedlwichteln '95 – Wichteln.exe"
              closeRef={close}
              onClose={() => setOpen(false)}
              status={
                pending
                  ? 'Los wird geöffnet …'
                  : refreshing
                    ? 'Eventstatus wird geladen …'
                    : 'Bereit'
              }
            >
              <div className={styles.windowContent}>
                <p className={styles.event}>{participant.eventName}</p>
                <section
                  className={styles.profile}
                  aria-labelledby="participant-profile-title"
                >
                  <ProtectedPhoto
                    load={client.ownPhoto}
                    onInvalid={onInvalid}
                    alt="Eigenes Profilfoto"
                    compact
                  />
                  <div>
                    <p className={styles.profileLabel}>ANGEMELDETER BENUTZER</p>
                    <h2 id="participant-profile-title">
                      {participant.participantName}
                    </h2>
                    <p>Willkommen beim Friedlwichteln!</p>
                    <p>Status: Angemeldet</p>
                  </div>
                </section>
                <hr className={styles.divider} />
                <p>
                  {participant.eventStatus === 'DRAFT'
                    ? 'Die Auslosung hat noch nicht stattgefunden.'
                    : participant.hasRevealed
                      ? 'Dein Los wurde bereits geöffnet.'
                      : 'Wen wirst du dieses Jahr bewichteln?'}
                </p>
                <RetroButton
                  className={styles.giftButton}
                  disabled={
                    pending || refreshing || participant.eventStatus !== 'DRAWN'
                  }
                  onClick={() => void openGift()}
                >
                  <PixelGift
                    className={pending ? styles.opening : undefined}
                    open={pending || participant.hasRevealed}
                  />
                  <span>
                    {pending
                      ? 'Los wird geöffnet …'
                      : participant.hasRevealed
                        ? 'Ergebnis anzeigen'
                        : 'Jetzt ziehen'}
                  </span>
                </RetroButton>
                {participant.eventStatus === 'DRAFT' || error ? (
                  <RetroButton
                    disabled={refreshing || pending}
                    onClick={() => void refresh()}
                  >
                    Eventstatus aktualisieren
                  </RetroButton>
                ) : null}
                {error && (
                  <p role="alert" className={styles.error}>
                    {error}
                  </p>
                )}
                <section
                  className={styles.progress}
                  aria-labelledby="progress-title"
                >
                  <h3 id="progress-title">Fortschritt</h3>
                  <SegmentedProgress progress={progress} />
                  {progressError && (
                    <p role="status">Fortschritt gerade nicht erreichbar.</p>
                  )}
                </section>
              </div>
            </RetroWindow>
          </div>
        )}
        {open && showReveal && reveal && (
          <RecipientDialog
            client={client}
            reveal={reveal}
            onClose={() => setShowReveal(false)}
            onInvalid={onInvalid}
          />
        )}
      </main>
      <Taskbar open={open} sound={sound} onToggle={() => setOpen(!open)} />
    </div>
  )
}
