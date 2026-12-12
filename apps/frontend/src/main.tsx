import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.scss'
const Application = /^\/admin\/?$/.test(location.pathname)
  ? lazy(() => import('./admin/AdminApp'))
  : lazy(() => import('./App'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense>
      <Application />
    </Suspense>
  </StrictMode>,
)
