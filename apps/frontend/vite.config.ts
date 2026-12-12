import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

function localProxy() {
  try {
    return parseEnv(
      readFileSync(
        new URL('../../.env.development.local', import.meta.url),
        'utf8',
      ),
    ).API_PROXY_TARGET
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

export default defineConfig(({ mode, command }) => ({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api':
        process.env.API_PROXY_TARGET ||
        loadEnv(mode, import.meta.dirname, 'API_PROXY_TARGET')
          .API_PROXY_TARGET ||
        (command === 'serve' && mode === 'development'
          ? localProxy()
          : undefined) ||
        'http://127.0.0.1:3001',
    },
  },
}))
