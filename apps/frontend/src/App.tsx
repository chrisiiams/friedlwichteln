import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { BootScreen } from './components/BootScreen'
import { Desktop } from './components/Desktop'
import { RetroButton } from './components/Retro'
import { forgetInvitation, readInvitation } from './services/invitation'
import { participantClient, type Participant } from './services/participant'
import { useSound } from './services/sound'
import styles from './App.module.scss'

const BackendStatus = import.meta.env.DEV
  ? lazy(() => import('./components/BackendStatus'))
  : null

function Session({ token, invalid }: ReturnType<typeof readInvitation>) {
  const [participant, setParticipant] = useState<Participant>()
  const [expired, setExpired] = useState(false)
  const client = useMemo(
    () => (token ? participantClient(token) : null),
    [token],
  )
  const sound = useSound(Boolean(participant) && !expired)

  const clear = useCallback(() => {
    if (token) forgetInvitation(token)
  }, [token])
  const expire = useCallback(() => {
    clear()
    setExpired(true)
  }, [clear])

  if (expired)
    return (
      <main className={styles.unavailable}>
        <div role="alert">
          <h1>Einladung nicht verfügbar</h1>
          <p>
            Diese Einladung wurde ersetzt oder das Wichteln ist geschlossen.
            Frag bei der Organisation nach.
          </p>
          <RetroButton onClick={() => location.reload()}>
            Zum Startbildschirm
          </RetroButton>
        </div>
      </main>
    )
  if (participant && client)
    return (
      <Desktop
        initial={participant}
        client={client}
        sound={sound}
        onInvalid={expire}
      />
    )
  return (
    <BootScreen
      client={client}
      invalid={invalid}
      activateAudio={sound.unlock}
      onLogin={setParticipant}
      onInvalid={clear}
    />
  )
}

const initialInvitation = readInvitation()

export default function App() {
  const [session, setSession] = useState({
    invitation: initialInvitation,
    revision: 0,
  })
  useEffect(() => {
    function switchInvitation() {
      if (!new URLSearchParams(location.hash.slice(1)).has('token')) return
      const invitation = readInvitation()
      setSession((current) => ({ invitation, revision: current.revision + 1 }))
    }
    window.addEventListener('hashchange', switchInvitation)
    return () => window.removeEventListener('hashchange', switchInvitation)
  }, [])
  return (
    <>
      <Session key={session.revision} {...session.invitation} />
      {BackendStatus && (
        <aside className={styles.backendStatus}>
          <Suspense>
            <BackendStatus />
          </Suspense>
        </aside>
      )}
    </>
  )
}
