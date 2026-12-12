import { useEffect, useRef } from 'react'
import type { ParticipantClient, Reveal } from '../services/participant'
import { ProtectedPhoto } from './ProtectedPhoto'
import { RetroButton } from './Retro'
import styles from './Retro.module.scss'

export function RecipientDialog({
  client,
  reveal,
  onClose,
  onInvalid,
}: {
  client: ParticipantClient
  reveal: Reveal
  onClose: () => void
  onInvalid: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="reveal-title"
      aria-describedby="recipient-name"
      onClose={onClose}
    >
      <header className={styles.titlebar}>
        <h2 id="reveal-title">Auslosung erfolgreich</h2>
      </header>
      <div className={styles.dialogContent}>
        <p>Du bewichtelst dieses Jahr:</p>
        <ProtectedPhoto
          load={client.photo}
          onInvalid={onInvalid}
          alt="Foto der beschenkten Person"
        />
        <strong id="recipient-name">{reveal.recipientName}</strong>
        <p>Viel Spaß bei der Schrottsuche!</p>
        <form method="dialog">
          <RetroButton type="submit" autoFocus>
            OK
          </RetroButton>
        </form>
      </div>
    </dialog>
  )
}
