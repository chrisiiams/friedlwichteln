import { useEffect, useRef, useState } from 'react'
import {
  unavailable,
  type ParticipantClient,
  type Reveal,
} from '../services/participant'
import { PixelPerson } from './PixelArt'
import { RetroButton } from './Retro'
import styles from './Retro.module.scss'

function RecipientPhoto({
  client,
  onInvalid,
}: {
  client: ParticipantClient
  onInvalid: () => void
}) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const controller = new AbortController()
    let objectUrl: string | undefined
    void client
      .photo(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then((blob) => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && unavailable(error)) onInvalid()
      })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [client, onInvalid])

  return (
    <div className={styles.photo}>
      {url ? (
        <img
          src={url}
          alt="Foto der beschenkten Person"
          onError={() => {
            URL.revokeObjectURL(url)
            setUrl(undefined)
          }}
        />
      ) : (
        <PixelPerson />
      )}
    </div>
  )
}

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
        <RecipientPhoto client={client} onInvalid={onInvalid} />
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
