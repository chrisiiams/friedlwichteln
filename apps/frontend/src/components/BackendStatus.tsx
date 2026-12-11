import { useEffect, useState } from 'react'
import { checkHealth } from '../services/health'

export default function BackendStatus() {
  const [message, setMessage] = useState('Verbindung zum Server wird geprüft …')

  useEffect(() => {
    const controller = new AbortController()
    void checkHealth(controller.signal).then(
      () => {
        if (!controller.signal.aborted) setMessage('Server erreichbar')
      },
      () => {
        if (!controller.signal.aborted) setMessage('Server nicht erreichbar')
      },
    )
    return () => controller.abort()
  }, [])

  return <small role="status">{message}</small>
}
