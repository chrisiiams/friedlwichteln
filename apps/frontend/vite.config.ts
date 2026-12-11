import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => ({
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
        'http://127.0.0.1:3001',
    },
  },
}))
