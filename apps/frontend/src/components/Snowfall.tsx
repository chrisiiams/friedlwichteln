import type { CSSProperties } from 'react'
import styles from './Snowfall.module.scss'

export function Snowfall() {
  return (
    <div className={styles.snow} aria-hidden="true">
      {Array.from({ length: 44 }, (_, index) => (
        <i
          key={index}
          style={
            {
              '--x': `${(index * 37 + 3) % 101}%`,
              '--duration': `${12 + ((index * 7) % 15)}s`,
              '--delay': `-${(index * 29) % 26}s`,
              '--size': `${index % 6 === 0 ? 4 : 2}px`,
              '--opacity': 0.12 + (index % 5) * 0.08,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
