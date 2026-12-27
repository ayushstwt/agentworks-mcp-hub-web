import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { verifyKey } from '../api/client'
import { ApiError } from '../api/errors'
import { IDLE_MS, isPossibleKey, lastEndReason, startSession } from './session'
import styles from './LoginPage.module.css'
import { useLoggedIn } from './useSession'

const IDLE_MINUTES = IDLE_MS / 60_000

const REASONS = {
  logout: 'You are logged out.',
  unauthorized: 'The hub no longer accepts this key. Please log in again.',
  idle: `You were logged out because nothing happened for ${IDLE_MINUTES} ${IDLE_MINUTES === 1 ? 'minute' : 'minutes'}.`,
}

export function LoginPage() {
  const loggedIn = useLoggedIn()
  const location = useLocation()
  const input = useRef<HTMLInputElement>(null)
  const [remember, setRemember] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reason = lastEndReason()

  useEffect(() => {
    document.title = 'Log in - MCP Hub'
    input.current?.focus()
  }, [])

  if (loggedIn) {
    return <Navigate to={target(location.state)} replace />
  }

  async function submit(event: SyntheticEvent) {
    event.preventDefault()
    // Read from the field when needed, so that the key is never part of React state.
    const key = input.current?.value.trim() ?? ''
    if (checking) {
      return
    }
    if (!isPossibleKey(key)) {
      fail(key === '' ? 'Enter the admin key.' : 'The key has characters that an admin key cannot have.')
      return
    }
    setChecking(true)
    setError(null)
    try {
      await verifyKey(key)
      startSession(key, remember)
    } catch (problem) {
      fail(messageFor(problem))
    } finally {
      setChecking(false)
    }
  }

  function fail(message: string) {
    setError(message)
    input.current?.focus()
  }

  return (
    <main className={styles.page}>
      <h1>MCP Hub</h1>
      {reason !== null && error === null && <p role="status">{REASONS[reason]}</p>}
      <form onSubmit={(event) => void submit(event)} noValidate>
        <label htmlFor="key">Admin key</label>
        <input
          ref={input}
          id="key"
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error !== null}
          aria-describedby={error === null ? 'key-hint' : 'key-error key-hint'}
        />
        {error !== null && (
          <p id="key-error" role="alert" className="error-text">
            {error}
          </p>
        )}
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
          Remember for this tab
        </label>
        <button type="submit" className="primary" disabled={checking}>
          {checking ? 'Checking…' : 'Log in'}
        </button>
      </form>
      <p id="key-hint" className="hint">
        The key gives full access to the hub. It is only kept in memory and forgotten when you reload, unless
        you choose to remember it for this tab. Use it over HTTPS and on a computer you trust, and do not save
        it in the browser.
      </p>
    </main>
  )
}

function messageFor(problem: unknown): string {
  if (problem instanceof ApiError && problem.status === 401) {
    return 'The hub does not accept this key.'
  }
  if (problem instanceof ApiError && problem.kind === 'network') {
    return 'The hub cannot be reached. Is it running?'
  }
  return 'The hub gave an unexpected answer. Please try again.'
}

/** Back to the page that asked for the login. Only set by this app, and never leads to another site. */
function target(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' && /^\/(?!\/)/.test(from) ? from : '/approvals'
}
