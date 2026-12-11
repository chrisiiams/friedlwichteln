import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import styles from './Retro.module.scss'
import type { Progress } from '../services/participant'

export function RetroButton(
  props: ButtonHTMLAttributes<HTMLButtonElement> & {
    ref?: Ref<HTMLButtonElement>
  },
) {
  return (
    <button
      type="button"
      {...props}
      className={[styles.button, props.className].filter(Boolean).join(' ')}
    />
  )
}

export function RetroWindow({
  title,
  children,
  status,
  onClose,
  closeRef,
}: {
  title: string
  children: ReactNode
  status: string
  onClose: () => void
  closeRef: Ref<HTMLButtonElement>
}) {
  return (
    <section className={styles.window} aria-labelledby="window-title">
      <header className={styles.titlebar}>
        <h1 id="window-title">{title}</h1>
        <button
          className={styles.close}
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Wichteln.exe schließen"
        >
          ×
        </button>
      </header>
      {children}
      <footer className={styles.status} role="status">
        {status}
      </footer>
    </section>
  )
}

export function SegmentedProgress({ progress }: { progress?: Progress }) {
  const { revealed, total } = progress ?? { revealed: 0, total: 0 }
  const description = progress
    ? `${revealed} von ${total} Wichteln haben ihr Los bereits geöffnet.`
    : 'Fortschritt wird geladen …'
  const filled = total ? Math.floor((revealed / total) * 14) : 0
  return (
    <div>
      <div
        className={styles.progress}
        role="progressbar"
        aria-label="Enthüllungsfortschritt"
        aria-valuenow={progress ? revealed : undefined}
        aria-valuemax={total || 1}
        aria-valuetext={description}
      >
        {Array.from({ length: 14 }, (_, index) => (
          <span key={index} data-filled={index < filled ? '' : undefined} />
        ))}
      </div>
      <p>{description}</p>
    </div>
  )
}
