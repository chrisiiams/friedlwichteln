import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PixelGift } from '../components/PixelArt'
import { RetroButton } from '../components/Retro'
import { AdminDialog } from './AdminDialogs'
import { AdminWorkspace } from './AdminWorkspace'
import { adminApi, AdminError, messageFor, type AdminEvent } from './api'
import styles from './Admin.module.scss'

export default function AdminApp() {
  const [events, setEvents] = useState<AdminEvent[]>()
  const [checking, setChecking] = useState(true)
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [canRetry, setCanRetry] = useState(false)
  const [title, setTitle] = useState('Anmeldung fehlgeschlagen')
  const loginRequest = useRef<AbortController | null>(null)
  const passwordInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    document.title = "Friedlwichteln '95 – Wichtelverwaltung.exe"
    const controller = new AbortController()
    void adminApi
      .list(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setEvents(list)
      })
      .catch((failure: unknown) => {
        if (
          !controller.signal.aborted &&
          !(failure instanceof AdminError && failure.status === 401)
        ) {
          setTitle('Verbindungsfehler')
          setError(messageFor(failure))
          setCanRetry(!(failure instanceof AdminError) || failure.status >= 500)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false)
      })
    return () => controller.abort()
  }, [retry])

  useEffect(() => () => loginRequest.current?.abort(), [])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loginRequest.current || checking) return
    const input = passwordInput.current
    if (!input) return
    const password = input.value
    input.value = ''
    const controller = new AbortController()
    loginRequest.current = controller
    setBusy(true)
    try {
      await adminApi.login(password, controller.signal)
      const list = await adminApi.list(controller.signal)
      if (!controller.signal.aborted) setEvents(list)
    } catch (failure) {
      if (!controller.signal.aborted) {
        const connectivity =
          !(failure instanceof AdminError) || failure.status >= 500
        setTitle(
          connectivity ? 'Verbindungsfehler' : 'Anmeldung fehlgeschlagen',
        )
        setCanRetry(connectivity)
        setError(messageFor(failure))
      }
    } finally {
      loginRequest.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <main className={styles.desktop}>
      {events ? (
        <AdminWorkspace
          initial={events}
          onLogout={() => setEvents(undefined)}
          onExpired={() => {
            setEvents(undefined)
            setTitle('Sitzung abgelaufen')
            setCanRetry(false)
            setError('Bitte melde dich erneut an.')
          }}
        />
      ) : (
        <section className={styles.login} aria-labelledby="admin-login-title">
          <header className={styles.titlebar}>
            <h1 id="admin-login-title">Friedlwichteln '95 – Anmeldung</h1>
          </header>
          <form
            className={styles.loginBody}
            onSubmit={(event) => void login(event)}
          >
            <PixelGift />
            <div>
              {checking ? (
                <p role="status">Sitzung wird geprüft …</p>
              ) : (
                <>
                  <label htmlFor="admin-password">Administratorpasswort</label>
                  <input
                    id="admin-password"
                    ref={passwordInput}
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={256}
                    disabled={busy}
                    autoFocus
                  />
                  <div className={styles.actions}>
                    <RetroButton type="submit" disabled={busy}>
                      {busy ? 'Anmeldung läuft …' : 'Anmelden'}
                    </RetroButton>
                  </div>
                </>
              )}
            </div>
          </form>
        </section>
      )}
      {error && (
        <AdminDialog title={title} onClose={() => setError('')}>
          <p role="alert">{error}</p>
          {canRetry && (
            <RetroButton
              onClick={() => {
                setError('')
                setChecking(true)
                setRetry((value) => value + 1)
              }}
            >
              Erneut versuchen
            </RetroButton>
          )}
          <RetroButton autoFocus onClick={() => setError('')}>
            OK
          </RetroButton>
        </AdminDialog>
      )}
    </main>
  )
}
