import { randomBytes } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { devHeaders, productionHeaders } from './config/security-headers.ts'
import { parseIdleMinutes } from './src/idle-minutes.ts'

const DEV_PORT = 5173

export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), ['MCPHUB_URL', 'VITE_'])
  parseIdleMinutes(env.VITE_IDLE_TIMEOUT_MINUTES)
  const dev = command === 'serve' && !isPreview
  const nonce = randomBytes(16).toString('base64')
  // Only /api/ is forwarded, so nothing else of the hub is reachable through this server.
  const proxy = { '^/api/': { target: env.MCPHUB_URL || 'http://localhost:8080', changeOrigin: true } }

  return {
    plugins: [react()],
    ...(dev && { html: { cspNonce: nonce } }),
    server: {
      host: '127.0.0.1',
      port: DEV_PORT,
      strictPort: true,
      headers: devHeaders(nonce, DEV_PORT),
      proxy,
    },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true, headers: productionHeaders, proxy },
    // Inlined assets would be data: URLs, which the Content-Security-Policy forbids.
    build: { target: 'es2024', assetsInlineLimit: 0 },
    test: {
      environment: 'jsdom',
      environmentOptions: { jsdom: { url: 'http://localhost:5173/' } },
      setupFiles: ['src/test/setup.ts'],
      // Longer than a single wait in a test, so that a failure says what was missing.
      testTimeout: 20_000,
      // Shuffled, so a test that depends on another one fails sooner or later.
      sequence: { shuffle: true },
    },
  }
})
