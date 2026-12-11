import styles from './Gift.module.scss'

export function Gift({ open }: { open: boolean }) {
  return (
    <div
      className={`${styles.scene} ${open ? styles.open : ''}`}
      aria-hidden="true"
    >
      <div className={styles.halo} />
      <span className={styles.sparkle}>✦</span>
      <span className={styles.sparkle}>✧</span>
      <span className={styles.sparkle}>✦</span>
      <span className={styles.sparkle}>✧</span>
      <div className={styles.gift}>
        <div className={styles.shadow} />
        <div className={styles.box} />
        <div className={styles.top}>
          <div className={styles.bow}>
            <i />
            <i />
            <b />
          </div>
          <div className={styles.lid} />
        </div>
      </div>
    </div>
  )
}
