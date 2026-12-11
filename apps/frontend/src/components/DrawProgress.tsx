import styles from './DrawProgress.module.scss'

export function DrawProgress({
  drawn,
  total,
}: {
  drawn: number
  total: number
}) {
  return (
    <section className={styles.progress} aria-label="Fortschritt">
      <div>
        <span id="draw-progress">Gezogene Lose</span>
        <strong>
          {drawn} <span>von {total}</span>
        </strong>
      </div>
      <progress aria-labelledby="draw-progress" value={drawn} max={total} />
    </section>
  )
}
