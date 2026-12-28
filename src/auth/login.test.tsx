import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { NOW, agentsHandler, listedApproval, listOf, ok, run, TEST_KEY, unauthorized } from '../test/fixtures'
import { renderApp } from '../test/render'
import { server } from '../test/server'
import { credentials, endSession, IDLE_MS, isLoggedIn, lastEndReason, restoreSession } from './session'

function hub() {
  server.use(
    http.get('/api/v1/approvals', ({ request }) =>
      request.headers.get('X-Admin-Key') === TEST_KEY ? listOf([listedApproval()]) : unauthorized(),
    ),
  )
}

async function logIn({ remember = false, key = TEST_KEY, path = '/' } = {}) {
  const user = renderApp(path, { loggedIn: false })
  await user.type(await screen.findByLabelText('Admin key'), key)
  if (remember) {
    await user.click(screen.getByLabelText('Remember for this tab'))
  }
  await user.click(screen.getByRole('button', { name: 'Log in' }))
  return user
}

function expectKeyNowhere() {
  expect(JSON.stringify({ ...localStorage })).not.toContain(TEST_KEY)
  expect(document.cookie).toBe('')
  expect(window.location.href).not.toContain(TEST_KEY)
  expect(JSON.stringify(window.history.state)).not.toContain(TEST_KEY)
  expect(document.documentElement.outerHTML).not.toContain(TEST_KEY)
}

describe('login', () => {
  it('keeps the key only in memory', async () => {
    hub()
    await logIn()
    expect(await screen.findByRole('link', { name: '#7' })).toBeVisible()
    expect(credentials()?.key).toBe(TEST_KEY)
    expect(sessionStorage).toHaveLength(0)
    expect(localStorage).toHaveLength(0)
    expectKeyNowhere()
  })

  it('keeps the key in sessionStorage, and nowhere else, if the box is checked', async () => {
    hub()
    await logIn({ remember: true })
    await screen.findByRole('link', { name: '#7' })
    expect(sessionStorage.getItem('mcphub.adminKey')).toBe(TEST_KEY)
    expect(localStorage).toHaveLength(0)
    expectKeyNowhere()
  })

  it('never puts the key into an address, a link or the history', async () => {
    const push = vi.spyOn(window.history, 'pushState')
    const replace = vi.spyOn(window.history, 'replaceState')
    hub()
    server.use(
      agentsHandler(),
      http.get('/api/v1/runs', () => listOf([run()], 0, 2, 21)),
      http.get('/api/v1/runs/100', () => ok(run())),
    )
    const addresses: string[] = []
    server.events.on('request:start', ({ request }) => void addresses.push(request.url))
    onTestFinished(() => server.events.removeAllListeners())
    const check = () => {
      expectKeyNowhere()
      expect(
        screen
          .getAllByRole('link')
          .map((link) => link.getAttribute('href'))
          .join(),
      ).not.toContain(TEST_KEY)
    }

    const user = await logIn({ remember: true, path: '/approvals?status=ALL' })
    await screen.findByRole('link', { name: '#7' })
    await user.selectOptions(screen.getByLabelText('Sort by'), 'Expires soonest')
    check()
    await user.click(screen.getByRole('link', { name: 'Runs' }))
    await screen.findByRole('link', { name: '#100' })
    await user.selectOptions(screen.getByLabelText('Status'), 'Completed')
    await user.click(await screen.findByRole('button', { name: 'Next' }))
    check()
    await user.click(await screen.findByRole('link', { name: '#100' }))
    await screen.findByRole('heading', { name: 'Run #100' })
    check()
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await screen.findByText('You are logged out.')

    expect(addresses.length).toBeGreaterThan(4)
    expect(addresses.join()).not.toContain(TEST_KEY)
    const calls = [...push.mock.calls, ...replace.mock.calls]
    expect(calls.length).toBeGreaterThan(4)
    expect(JSON.stringify(calls)).not.toContain(TEST_KEY)
  })

  it('refuses a wrong key and stores nothing', async () => {
    hub()
    await logIn({ key: 'wrong', remember: true })
    expect(await screen.findByRole('alert')).toHaveTextContent('does not accept this key')
    expect(screen.getByLabelText('Admin key')).toHaveFocus()
    expect(isLoggedIn()).toBe(false)
    expect(sessionStorage).toHaveLength(0)
  })

  it('sends nothing if the key is empty or cannot be a header', async () => {
    const user = await logIn({ key: 'schlüssel' })
    expect(screen.getByRole('alert')).toHaveTextContent('characters that an admin key cannot have')
    await user.clear(screen.getByLabelText('Admin key'))
    await user.keyboard('{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the admin key')
  })

  it('says when the hub cannot be reached', async () => {
    server.use(http.get('/api/v1/approvals', () => HttpResponse.error()))
    await logIn()
    expect(await screen.findByRole('alert')).toHaveTextContent('cannot be reached')
    expect(isLoggedIn()).toBe(false)
  })

  it('goes back to the page that needed the login', async () => {
    hub()
    await logIn({ path: '/approvals?status=ALL' })
    await screen.findByRole('link', { name: '#7' })
    expect(window.location.pathname + window.location.search).toBe('/approvals?status=ALL')
  })
})

describe('logout', () => {
  it('forgets the key and everything on the screen', async () => {
    hub()
    const user = await logIn({ remember: true })
    await screen.findByRole('link', { name: '#7' })
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('You are logged out.')).toBeVisible()
    expect(credentials()).toBeNull()
    expect(sessionStorage).toHaveLength(0)
    expect(screen.queryByRole('link', { name: '#7' })).toBeNull()
    expect(window.location.pathname).toBe('/login')
  })

  it('happens when the hub stops accepting the key', async () => {
    hub()
    const user = await logIn({ remember: true })
    await screen.findByRole('link', { name: '#7' })
    server.use(http.get('/api/v1/approvals', unauthorized))
    await user.click(await screen.findByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText(/no longer accepts this key/)).toBeVisible()
    expect(credentials()).toBeNull()
    expect(sessionStorage).toHaveLength(0)
  })

  it('stops requests that are still running', async () => {
    hub()
    await logIn()
    await screen.findByRole('link', { name: '#7' })
    const signal = credentials()?.signal
    endSession('logout')
    expect(signal?.aborted).toBe(true)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })
})

describe('restoreSession', () => {
  function stored(lastActive: string | null, key = TEST_KEY) {
    sessionStorage.setItem('mcphub.adminKey', key)
    if (lastActive !== null) {
      sessionStorage.setItem('mcphub.lastActive', lastActive)
    }
  }

  it('goes on after a reload', () => {
    stored(String(Date.now() - 1_000))
    restoreSession()
    expect(credentials()?.key).toBe(TEST_KEY)
  })

  it.each([
    ['was idle for too long', () => String(Date.now() - IDLE_MS)],
    ['has a time in the future', () => String(Date.now() + 60_000)],
    ['has no time', () => null],
    ['has a broken time', () => 'x'],
  ])('forgets a key that %s', (_name, time) => {
    vi.useFakeTimers({ now: NOW })
    stored(time())
    restoreSession()
    expect(isLoggedIn()).toBe(false)
    expect(sessionStorage).toHaveLength(0)
    expect(lastEndReason()).toBe('idle')
  })
})
