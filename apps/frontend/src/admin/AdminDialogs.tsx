import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RetroButton } from '../components/Retro'
import styles from './Admin.module.scss'

export function AdminDialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  busy?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])
  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby="admin-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <header className={styles.titlebar}>
        <h2 id="admin-dialog-title">{title}</h2>
      </header>
      <div className={styles.dialogBody}>{children}</div>
    </dialog>
  )
}

export function InvitationDialog({
  name,
  token,
  onClose,
}: {
  name: string
  token: string
  onClose: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [copyStatus, setCopyStatus] = useState('')
  const url = new URL('/', window.location.origin)
  url.hash = new URLSearchParams({ token }).toString()
  async function copy() {
    try {
      await navigator.clipboard.writeText(url.href)
      setCopyStatus('Link kopiert.')
    } catch {
      input.current?.focus()
      input.current?.select()
      setCopyStatus('Der Link ist markiert. Du kannst ihn manuell kopieren.')
    }
  }
  return (
    <AdminDialog title="Persönliche Einladung" onClose={onClose}>
      <p>
        Einladung für <strong>{name}</strong>. Der Link wird nur jetzt
        angezeigt.
      </p>
      <label htmlFor="admin-invite">Einladungslink</label>
      <input
        id="admin-invite"
        ref={input}
        value={url.href}
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <p role="status">{copyStatus}</p>
      <div className={styles.actions}>
        <RetroButton onClick={() => void copy()}>Link kopieren</RetroButton>
        <RetroButton onClick={onClose}>Schließen</RetroButton>
      </div>
    </AdminDialog>
  )
}

export function PhotoDialog({
  name,
  existing,
  busy,
  onClose,
  onUpload,
}: {
  name: string
  existing: boolean
  busy: boolean
  onClose: () => void
  onUpload: (file: File) => void
}) {
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState('')
  const [problem, setProblem] = useState('')
  const currentUrl = useRef('')
  useEffect(
    () => () => {
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current)
    },
    [],
  )

  function choose(candidate?: File) {
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current)
    currentUrl.current = ''
    setPreview('')
    setFile(undefined)
    setProblem('')
    if (!candidate) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(candidate.type)) {
      setProblem('Bitte wähle ein JPEG, PNG oder WebP.')
      return
    }
    if (candidate.size > 4 * 1024 * 1024) {
      setProblem('Das Foto darf höchstens 4 MiB groß sein.')
      return
    }
    currentUrl.current = URL.createObjectURL(candidate)
    setPreview(currentUrl.current)
    setFile(candidate)
  }

  return (
    <AdminDialog
      title={existing ? 'Foto ersetzen' : 'Foto hochladen'}
      onClose={onClose}
      busy={busy}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (file && !busy) onUpload(file)
        }}
      >
        <label htmlFor="admin-photo">Fotodatei für {name}</label>
        <input
          id="admin-photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(event) => choose(event.target.files?.[0])}
        />
        {preview && (
          <img
            className={styles.preview}
            src={preview}
            alt="Lokale Fotovorschau"
            onError={() => {
              choose()
              setProblem('Die Datei kann nicht als Bild angezeigt werden.')
            }}
          />
        )}
        {problem && <p role="alert">{problem}</p>}
        <p>JPEG, PNG oder WebP bis 4 MiB.</p>
        <div className={styles.actions}>
          <RetroButton type="submit" disabled={!file || busy}>
            {busy ? 'Wird hochgeladen …' : 'Hochladen'}
          </RetroButton>
          <RetroButton onClick={onClose} disabled={busy}>
            Abbrechen
          </RetroButton>
        </div>
      </form>
    </AdminDialog>
  )
}
