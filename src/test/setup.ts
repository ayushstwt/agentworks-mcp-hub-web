import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { resetSession } from '../auth/session'
import { NOW } from './fixtures'
import { server } from './server'

// How long a test waits for something to appear. One second, the default, is not enough on a busy computer.
configure({ asyncUtilTimeout: 5_000 })

// jsdom has no modal dialogs. This does the part that the app needs; a browser does the rest.
if (!('showModal' in HTMLDialogElement.prototype)) {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true
    },
    close(this: HTMLDialogElement) {
      this.open = false
    },
  })
}

function reset() {
  resetSession()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
}

// An unexpected request is a failure, so no test can talk to a real hub.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  // Only the clock stands still. Timers go on, because the tests wait for things to appear.
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  reset()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  server.resetHandlers()
  reset()
})
afterAll(() => server.close())
