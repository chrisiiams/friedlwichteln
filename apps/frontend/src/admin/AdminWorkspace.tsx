import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { PixelGift } from '../components/PixelArt'
import { RetroButton, SegmentedProgress } from '../components/Retro'
import { AdminDialog, InvitationDialog, PhotoDialog } from './AdminDialogs'
import {
  adminApi,
  AdminError,
  messageFor,
  type AdminEvent,
  type AdminEventDetail,
  type AdminParticipant,
} from './api'
import styles from './Admin.module.scss'

const tabs = [
  'Veranstaltungen',
  'Teilnehmer',
  'Einladungen',
  'Auslosung',
] as const
type Tab = (typeof tabs)[number]
const labels = {
  DRAFT: 'Vorbereitung',
  DRAWN: 'Ausgelost',
  CLOSED: 'Abgeschlossen',
}
const dateTime = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'medium',
  timeStyle: 'short',
})
type Modal =
  | { kind: 'notice'; title: string; message: string; error?: boolean }
  | {
      kind: 'confirm'
      title: string
      message: string
      label: string
      run: () => void
    }
  | { kind: 'invite'; name: string; token: string }
  | { kind: 'photo'; participant: AdminParticipant }

export function AdminWorkspace({
  initial,
  onLogout,
  onExpired,
}: {
  initial: AdminEvent[]
  onLogout: () => void
  onExpired: () => void
}) {
  const [events, setEvents] = useState(initial)
  const [id, setId] = useState(initial[0]?.id ?? '')
  const [detail, setDetail] = useState<AdminEventDetail>()
  const [tab, setTab] = useState<Tab>('Veranstaltungen')
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(Boolean(initial[0]))
  const [modal, setModal] = useState<Modal>()
  const [status, setStatus] = useState('Bereit')
  const action = useRef<AbortController | null>(null)
  const detailsRequest = useRef<AbortController | null>(null)
  const expired = useRef(onExpired)
  useEffect(() => {
    expired.current = onExpired
  }, [onExpired])
  useEffect(() => () => action.current?.abort(), [])

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    detailsRequest.current = controller
    void adminApi
      .detail(id, controller.signal)
      .then((event) => {
        if (!controller.signal.aborted) setDetail(event)
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return
        if (failure instanceof AdminError && failure.status === 401)
          expired.current()
        else
          setModal({
            kind: 'notice',
            title: 'Veranstaltung konnte nicht geladen werden',
            message: messageFor(failure),
            error: true,
          })
      })
      .finally(() => {
        if (!controller.signal.aborted) setReading(false)
      })
    return () => controller.abort()
  }, [id])

  const selected = detail?.id === id ? detail : undefined
  const draft = selected?.status === 'DRAFT'
  const locked = busy || reading
  const total = selected?.participants.length ?? 0
  const revealed =
    selected?.participants.filter((participant) => participant.hasRevealed)
      .length ?? 0

  function select(next: string) {
    if (next === id) return
    detailsRequest.current?.abort()
    setModal(undefined)
    setDetail(undefined)
    setReading(Boolean(next))
    setId(next)
  }

  async function refresh(eventId: string, signal: AbortSignal) {
    const list = await adminApi.list(signal)
    if (signal.aborted) return
    setEvents(list)
    if (eventId) {
      const current = await adminApi.detail(eventId, signal)
      if (!signal.aborted) setDetail(current)
    }
  }

  async function perform(
    task: (signal: AbortSignal) => Promise<void>,
    title: string,
  ) {
    if (action.current) return
    const controller = new AbortController()
    action.current = controller
    setBusy(true)
    setStatus(title + ' …')
    try {
      await task(controller.signal)
      if (!controller.signal.aborted) setStatus('Bereit')
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof AdminError && failure.status === 401) {
        expired.current()
        return
      }
      setStatus('Vorgang fehlgeschlagen')
      setModal({
        kind: 'notice',
        title: 'Vorgang fehlgeschlagen',
        message: messageFor(failure),
        error: true,
      })
      if (
        failure instanceof AdminError &&
        [404, 409].includes(failure.status)
      ) {
        setDetail(undefined)
        await refresh(id, controller.signal).catch((refreshError: unknown) => {
          if (
            !controller.signal.aborted &&
            refreshError instanceof AdminError &&
            refreshError.status === 401
          )
            expired.current()
        })
      }
    } finally {
      action.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function mutate(
    task: (signal: AbortSignal) => Promise<Modal>,
    progress: string,
  ) {
    return perform(async (signal) => {
      const result = await task(signal)
      if (signal.aborted) return
      setModal(result)
      try {
        await refresh(id, signal)
      } catch (failure) {
        if (failure instanceof AdminError && failure.status === 401)
          throw failure
        setDetail(undefined)
        if (result.kind === 'notice') {
          setModal({
            ...result,
            message:
              result.message + ' Die Ansicht konnte nicht aktualisiert werden.',
          })
        }
      }
    }, progress)
  }

  function notice(message: string): Modal {
    return { kind: 'notice', title: 'Vorgang abgeschlossen', message }
  }

  function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const name = new FormData(form).get('name') as string
    void perform(async (signal) => {
      const created = await adminApi.create(name, signal)
      if (signal.aborted) return
      setEvents((list) => [created, ...list])
      select(created.id)
      form.reset()
      setModal(notice('Die Veranstaltung wurde angelegt.'))
    }, 'Veranstaltung wird angelegt')
  }

  function addParticipant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    const form = event.currentTarget
    const name = new FormData(form).get('name') as string
    void mutate(async (signal) => {
      const created = await adminApi.add(id, name, signal)
      form.reset()
      return {
        kind: 'invite',
        name: created.participant.name,
        token: created.token,
      }
    }, 'Teilnehmer wird hinzugefügt')
  }

  function confirm(
    title: string,
    message: string,
    label: string,
    run: () => void,
  ) {
    setModal({ kind: 'confirm', title, message, label, run })
  }

  function tabKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index + tabs.length - 1) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : -1
    if (next < 0) return
    event.preventDefault()
    setTab(tabs[next])
    document.getElementById('admin-tab-' + next)?.focus()
  }

  function manageRow(participant: AdminParticipant) {
    return (
      <tr key={participant.id}>
        <th scope="row">{participant.name}</th>
        <td>{participant.hasPhoto ? 'Vorhanden' : 'Kein Foto'}</td>
        <td>{selected?.status === 'CLOSED' ? 'Gesperrt' : 'Ausgestellt'}</td>
        <td>{participant.hasRevealed ? 'Geöffnet' : 'Offen'}</td>
        <td>
          {participant.firstRevealedAt
            ? dateTime.format(new Date(participant.firstRevealedAt))
            : '—'}
        </td>
        <td className={styles.rowActions}>
          <RetroButton
            disabled={locked}
            onClick={() => setModal({ kind: 'photo', participant })}
          >
            {participant.hasPhoto ? 'Foto ersetzen' : 'Foto hochladen'}
          </RetroButton>
          {participant.hasPhoto && (
            <RetroButton
              disabled={locked}
              onClick={() =>
                confirm(
                  'Foto löschen',
                  `Das Foto von ${participant.name} wird entfernt.`,
                  'Foto löschen',
                  () =>
                    void mutate(async (signal) => {
                      await adminApi.deletePhoto(id, participant.id, signal)
                      return notice('Das Foto wurde gelöscht.')
                    }, 'Foto wird gelöscht'),
                )
              }
            >
              Foto löschen
            </RetroButton>
          )}
          <RetroButton
            disabled={locked || !draft}
            onClick={() =>
              confirm(
                'Teilnehmer entfernen',
                `${participant.name} und die zugehörige Einladung werden entfernt.`,
                'Entfernen',
                () =>
                  void mutate(async (signal) => {
                    await adminApi.remove(id, participant.id, signal)
                    return notice('Der Teilnehmer wurde entfernt.')
                  }, 'Teilnehmer wird entfernt'),
              )
            }
          >
            Entfernen
          </RetroButton>
        </td>
      </tr>
    )
  }

  const tabIndex = tabs.indexOf(tab)
  return (
    <section className={styles.window} aria-labelledby="admin-title">
      <header className={styles.titlebar}>
        <h1 id="admin-title">
          <PixelGift /> Wichtelverwaltung.exe
        </h1>
        <RetroButton
          disabled={busy}
          onClick={() =>
            void perform(async (signal) => {
              await adminApi.logout(signal)
              setModal(undefined)
              onLogout()
            }, 'Abmeldung läuft')
          }
        >
          Abmelden
        </RetroButton>
      </header>
      <div className={styles.toolbar}>
        <label htmlFor="admin-event">Veranstaltung</label>
        <select
          id="admin-event"
          value={id}
          disabled={busy}
          onChange={(event) => select(event.target.value)}
        >
          <option value="">Bitte auswählen</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.name} · {labels[event.status]}
            </option>
          ))}
        </select>
        <RetroButton
          disabled={locked}
          onClick={() =>
            void perform(
              (signal) => refresh(id, signal),
              'Ansicht wird aktualisiert',
            )
          }
        >
          Aktualisieren
        </RetroButton>
      </div>
      <div
        className={styles.tabs}
        role="tablist"
        aria-label="Verwaltungsbereiche"
      >
        {tabs.map((name, index) => (
          <button
            key={name}
            id={'admin-tab-' + index}
            type="button"
            role="tab"
            tabIndex={name === tab ? 0 : -1}
            aria-selected={name === tab}
            aria-controls="admin-panel"
            onClick={() => setTab(name)}
            onKeyDown={(event) => tabKeys(event, index)}
          >
            {name}
          </button>
        ))}
      </div>
      <section
        id="admin-panel"
        role="tabpanel"
        aria-labelledby={'admin-tab-' + tabIndex}
        tabIndex={0}
        className={styles.panel}
      >
        {tab === 'Veranstaltungen' && (
          <>
            <h2>Veranstaltungen</h2>
            <form className={styles.inlineForm} onSubmit={createEvent}>
              <div>
                <label htmlFor="event-name">Veranstaltungsname</label>
                <input
                  id="event-name"
                  name="name"
                  required
                  maxLength={120}
                  disabled={locked}
                />
              </div>
              <RetroButton type="submit" disabled={locked}>
                Veranstaltung anlegen
              </RetroButton>
            </form>
            <div
              className={styles.tableFrame}
              role="region"
              aria-label="Veranstaltungsliste"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Status</th>
                    <th scope="col">Erstellt</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr
                      key={event.id}
                      className={event.id === id ? styles.selected : undefined}
                    >
                      <th scope="row">
                        <RetroButton
                          disabled={busy}
                          onClick={() => select(event.id)}
                        >
                          {event.name}
                        </RetroButton>
                      </th>
                      <td>{labels[event.status]}</td>
                      <td>{dateTime.format(new Date(event.createdAt))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!events.length && (
                <p>Es wurden noch keine Veranstaltungen angelegt.</p>
              )}
            </div>
            {selected && (
              <div className={styles.sectionFooter}>
                <strong>Status: {labels[selected.status]}</strong>
                <RetroButton
                  disabled={locked || selected.status !== 'DRAWN'}
                  onClick={() =>
                    confirm(
                      'Veranstaltung abschließen',
                      'Danach können Teilnehmer ihre Einladung nicht mehr verwenden.',
                      'Veranstaltung abschließen',
                      () =>
                        void mutate(async (signal) => {
                          await adminApi.close(id, signal)
                          return notice(
                            'Die Veranstaltung wurde abgeschlossen.',
                          )
                        }, 'Veranstaltung wird abgeschlossen'),
                    )
                  }
                >
                  Veranstaltung abschließen
                </RetroButton>
              </div>
            )}
          </>
        )}
        {tab !== 'Veranstaltungen' && !selected && (
          <p role="status">
            {reading
              ? 'Veranstaltung wird geladen …'
              : 'Wähle eine Veranstaltung aus oder aktualisiere die Ansicht.'}
          </p>
        )}
        {tab === 'Teilnehmer' && selected && (
          <>
            <h2>Teilnehmer</h2>
            <form className={styles.inlineForm} onSubmit={addParticipant}>
              <div>
                <label htmlFor="participant-name">Teilnehmername</label>
                <input
                  id="participant-name"
                  name="name"
                  required
                  maxLength={120}
                  disabled={locked || !draft}
                />
              </div>
              <RetroButton type="submit" disabled={locked || !draft}>
                Teilnehmer hinzufügen
              </RetroButton>
            </form>
            {!draft && (
              <p>Die Teilnehmerliste ist nach der Auslosung gesperrt.</p>
            )}
            <p className={styles.scrollHint}>
              Für weitere Spalten und Aktionen seitlich scrollen.
            </p>
            <div
              className={`${styles.tableFrame} ${styles.participantTable}`}
              role="region"
              aria-label="Teilnehmerliste"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Foto</th>
                    <th scope="col">Einladung</th>
                    <th scope="col">Los</th>
                    <th scope="col">Erstmals geöffnet</th>
                    <th scope="col">Aktionen</th>
                  </tr>
                </thead>
                <tbody>{selected.participants.map(manageRow)}</tbody>
              </table>
              {!total && <p>Es wurden noch keine Teilnehmer hinzugefügt.</p>}
            </div>
          </>
        )}
        {tab === 'Einladungen' && selected && (
          <>
            <h2>Einladungen</h2>
            <p>
              Vorhandene Links lassen sich nicht erneut anzeigen. Eine neue
              Einladung macht den vorherigen Link ungültig.
            </p>
            <ul className={styles.invitationList}>
              {selected.participants.map((participant) => (
                <li key={participant.id}>
                  <span>{participant.name}</span>
                  <RetroButton
                    disabled={locked || selected.status === 'CLOSED'}
                    onClick={() =>
                      confirm(
                        'Einladung erneuern',
                        `Der bisherige Einladungslink für ${participant.name} wird sofort ungültig.`,
                        'Einladung erneuern',
                        () =>
                          void mutate(async (signal) => {
                            const { token } = await adminApi.rotate(
                              id,
                              participant.id,
                              signal,
                            )
                            return {
                              kind: 'invite',
                              name: participant.name,
                              token,
                            }
                          }, 'Einladung wird erneuert'),
                      )
                    }
                  >
                    Einladung erneuern
                  </RetroButton>
                </li>
              ))}
            </ul>
            {!total && <p>Es wurden noch keine Einladungen ausgestellt.</p>}
          </>
        )}
        {tab === 'Auslosung' && selected && (
          <>
            <h2>Auslosung</h2>
            <dl className={styles.summary}>
              <div>
                <dt>Status</dt>
                <dd>{labels[selected.status]}</dd>
              </div>
              <div>
                <dt>Teilnehmer</dt>
                <dd>{total}</dd>
              </div>
              <div>
                <dt>Los geöffnet</dt>
                <dd>{revealed}</dd>
              </div>
              <div>
                <dt>Offen</dt>
                <dd>{total - revealed}</dd>
              </div>
            </dl>
            <SegmentedProgress progress={{ total, revealed }} />
            <RetroButton
              disabled={locked || !draft || total < 2}
              onClick={() =>
                confirm(
                  'Auslosung bestätigen',
                  'Die Lose werden verbindlich zugeordnet. Danach ist die Teilnehmerliste gesperrt.',
                  'Auslosung starten',
                  () =>
                    void mutate(async (signal) => {
                      await adminApi.draw(id, signal)
                      return notice(
                        'Die Auslosung wurde erfolgreich abgeschlossen.',
                      )
                    }, 'Auslosung läuft'),
                )
              }
            >
              Auslosung starten
            </RetroButton>
          </>
        )}
      </section>
      <footer className={styles.status} role="status">
        {status}
      </footer>
      {modal?.kind === 'notice' && (
        <AdminDialog
          title={modal.title}
          onClose={() => setModal(undefined)}
          busy={busy}
        >
          <p role={modal.error ? 'alert' : 'status'}>{modal.message}</p>
          <RetroButton
            autoFocus
            disabled={busy}
            onClick={() => setModal(undefined)}
          >
            OK
          </RetroButton>
        </AdminDialog>
      )}
      {modal?.kind === 'confirm' && (
        <AdminDialog
          title={modal.title}
          onClose={() => setModal(undefined)}
          busy={busy}
        >
          <p>{modal.message}</p>
          <div className={styles.actions}>
            <RetroButton
              autoFocus
              disabled={busy}
              onClick={() => setModal(undefined)}
            >
              Abbrechen
            </RetroButton>
            <RetroButton disabled={busy} onClick={modal.run}>
              {busy ? 'Wird ausgeführt …' : modal.label}
            </RetroButton>
          </div>
        </AdminDialog>
      )}
      {modal?.kind === 'invite' && (
        <InvitationDialog
          name={modal.name}
          token={modal.token}
          onClose={() => setModal(undefined)}
        />
      )}
      {modal?.kind === 'photo' && (
        <PhotoDialog
          name={modal.participant.name}
          existing={modal.participant.hasPhoto}
          busy={busy}
          onClose={() => setModal(undefined)}
          onUpload={(file) => {
            const participant = modal.participant
            void mutate(async (signal) => {
              await adminApi.upload(id, participant.id, file, signal)
              return notice('Das Foto wurde gespeichert.')
            }, 'Foto wird gespeichert')
          }}
        />
      )}
    </section>
  )
}
