import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { DrawProgress } from './components/DrawProgress'
import { Gift } from './components/Gift'
import { Snowfall } from './components/Snowfall'
import { wichtelnService, type Invitation } from './services/wichteln'
import styles from './App.module.scss'

type View =
  | { kind: 'loading' | 'invalid' | 'error' }
  | { kind: 'ready'; invitation: Invitation }

const token =
  new URLSearchParams(window.location.search).get('token') ?? 'demo-alex'
const BackendStatus = import.meta.env.DEV
  ? lazy(() => import('./components/BackendStatus'))
  : null

export default function App() {
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [drawing, setDrawing] = useState(false)
  const [opening, setOpening] = useState(false)
  const [drawError, setDrawError] = useState(false)
  const drawingLock = useRef(false)
  const result = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    void wichtelnService
      .getInvitation(token)
      .then((invitation) => {
        if (active)
          setView(
            invitation ? { kind: 'ready', invitation } : { kind: 'invalid' },
          )
      })
      .catch(() => {
        if (active) setView({ kind: 'error' })
      })
    return () => {
      active = false
    }
  }, [attempt])

  const invitation = view.kind === 'ready' ? view.invitation : null
  const recipient = invitation?.recipient

  useEffect(() => {
    if (recipient && !drawing) result.current?.focus()
  }, [recipient, drawing])

  async function draw() {
    if (drawingLock.current || recipient) return
    drawingLock.current = true
    setDrawing(true)
    setDrawError(false)
    try {
      const updated = await wichtelnService.draw(token)
      if (!updated) {
        setView({ kind: 'invalid' })
        return
      }
      setOpening(true)
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 750))
      }
      setView({ kind: 'ready', invitation: updated })
    } catch {
      setDrawError(true)
    } finally {
      drawingLock.current = false
      setDrawing(false)
      setOpening(false)
    }
  }

  return (
    <div className={styles.page}>
      <Snowfall />
      <header className={styles.header}>
        <span aria-hidden="true">❄</span>
        <span>Friedlwichteln</span>
      </header>

      <main className={styles.main}>
        <section className={styles.card} aria-labelledby="page-title">
          {invitation ? (
            <>
              <h1 id="page-title">
                Hallo, <em>{invitation.participant}!</em>
              </h1>
              <p className={styles.intro}>
                Dein Wichtellos wartet auf dich.
                <br />
                Bist du bereit für die Überraschung?
              </p>
              <Gift open={opening || Boolean(recipient)} />
              <div className={styles.action}>
                {recipient ? (
                  <div className={styles.result} ref={result} tabIndex={-1}>
                    <span>Du bewichtelst</span>
                    <strong>{recipient}</strong>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={styles.button}
                    onClick={() => void draw()}
                    disabled={drawing}
                  >
                    <span aria-hidden="true">✦</span>{' '}
                    {drawing ? 'Dein Los wird gezogen …' : 'Jetzt Los ziehen'}
                  </button>
                )}
                <p className={styles.secret}>
                  <span className={styles.lock} aria-hidden="true" />
                  Psst … dein Los bleibt geheim.
                </p>
                {drawError && (
                  <p className={styles.error} role="alert">
                    Das Los konnte nicht gezogen werden. Bitte versuch es
                    erneut.
                  </p>
                )}
              </div>
              <DrawProgress drawn={invitation.drawn} total={invitation.total} />
            </>
          ) : (
            <div className={styles.notice}>
              <span className={styles.symbol} aria-hidden="true">
                ✦
              </span>
              {view.kind === 'loading' && (
                <h1 id="page-title" role="status">
                  Einladung wird geladen …
                </h1>
              )}
              {view.kind === 'invalid' && (
                <>
                  <h1 id="page-title">Ungültiger Einladungslink</h1>
                  <p>
                    Öffne den vollständigen Link aus deiner Einladung oder frag
                    bei der Organisation nach.
                  </p>
                </>
              )}
              {view.kind === 'error' && (
                <>
                  <h1 id="page-title">Einladung konnte nicht geladen werden</h1>
                  <p role="alert">Bitte versuch es erneut.</p>
                  <button
                    className={styles.button}
                    type="button"
                    onClick={() => {
                      setView({ kind: 'loading' })
                      setAttempt(attempt + 1)
                    }}
                  >
                    Erneut versuchen
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      </main>
      <footer className={styles.footer}>
        <span aria-hidden="true">✧</span> Frohes Wichteln!{' '}
        <span aria-hidden="true">✧</span>
      </footer>
      {BackendStatus && (
        <div className={styles.backendStatus}>
          <Suspense>
            <BackendStatus />
          </Suspense>
        </div>
      )}
    </div>
  )
}
