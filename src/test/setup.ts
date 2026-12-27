import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { resetSession } from '../auth/session'
import { server } from './server'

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
beforeEach(reset)
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  server.resetHandlers()
  reset()
})
afterAll(() => server.close())
