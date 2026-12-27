import { act, fireEvent, screen } from '@testing-library/react'
import { http } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { agentsHandler, approval, listOf, TEST_KEY } from '../test/fixtures'
import { renderApp } from '../test/render'
import { server } from '../test/server'
import { credentials, IDLE_MS, isLoggedIn, startSession } from './session'

const MINUTE = 60_000

async function pass(millis: number) {
  await act(() => vi.advanceTimersByTimeAsync(millis))
}

describe('idle timeout', () => {
  let requests = 0

  beforeEach(() => {
    requests = 0
    vi.useFakeTimers()
    server.use(
      agentsHandler(),
      http.get('/api/v1/approvals', () => {
        requests++
        return listOf([approval()])
      }),
    )
  })

  it('is 15 minutes by default', () => {
    expect(IDLE_MS).toBe(15 * MINUTE)
  })

  it('forgets the key, stops the requests and explains it, although polling went on', async () => {
    startSession(TEST_KEY, true)
    renderApp('/approvals', { loggedIn: false })
    const signal = credentials()?.signal
    await pass(IDLE_MS - 2_000)
    expect(isLoggedIn()).toBe(true)
    expect(requests).toBeGreaterThan(10)

    await pass(3_000)
    expect(isLoggedIn()).toBe(false)
    expect(signal?.aborted).toBe(true)
    expect(sessionStorage).toHaveLength(0)
    expect(screen.getByRole('status')).toHaveTextContent('nothing happened for 15 minutes')
    expect(screen.queryByRole('table')).toBeNull()

    const before = requests
    await pass(MINUTE)
    expect(requests).toBe(before)
  })

  it.each(['keyDown', 'pointerDown', 'pointerMove', 'wheel'] as const)(
    'starts again after %s',
    async (event) => {
      renderApp('/approvals')
      await pass(IDLE_MS - MINUTE)
      fireEvent[event](document.body)
      await pass(IDLE_MS - MINUTE)
      expect(isLoggedIn()).toBe(true)
      await pass(2 * MINUTE)
      expect(isLoggedIn()).toBe(false)
    },
  )

  it('does not take the first movement after a long sleep as activity', async () => {
    renderApp('/approvals')
    await pass(1_000)
    // The clock goes on while a computer sleeps, but timers do not.
    vi.setSystemTime(Date.now() + IDLE_MS)
    act(() => {
      fireEvent.pointerMove(document.body)
    })
    expect(isLoggedIn()).toBe(false)
  })

  it('checks as soon as a hidden tab is shown again', async () => {
    renderApp('/approvals')
    await pass(1_000)
    vi.setSystemTime(Date.now() + IDLE_MS)
    act(() => {
      fireEvent(document, new Event('visibilitychange'))
    })
    expect(isLoggedIn()).toBe(false)
  })
})
