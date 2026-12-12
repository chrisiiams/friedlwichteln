import { useEffect, useState } from 'react'
import { unavailable } from '../services/participant'
import { PixelPerson } from './PixelArt'
import styles from './Retro.module.scss'

export function ProtectedPhoto({
  load,
  onInvalid,
  alt,
  compact = false,
}: {
  load: (signal: AbortSignal) => Promise<Blob>
  onInvalid: () => void
  alt: string
  compact?: boolean
}) {
  const [photo, setPhoto] = useState<{ load: typeof load; url: string }>()
  const url = photo?.load === load ? photo.url : undefined
  useEffect(() => {
    const controller = new AbortController()
    let objectUrl: string | undefined
    void load(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then((blob) => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setPhoto({ load, url: objectUrl })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && unavailable(error)) onInvalid()
      })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [load, onInvalid])

  return (
    <div className={compact ? styles.profilePhoto : styles.photo}>
      {url ? (
        <img
          src={url}
          alt={alt}
          onError={() => {
            URL.revokeObjectURL(url)
            setPhoto(undefined)
          }}
        />
      ) : (
        <PixelPerson />
      )}
    </div>
  )
}
