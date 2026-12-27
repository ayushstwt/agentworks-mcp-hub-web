import { parseIdleMinutes } from '../idle-minutes'

/**
 * The only place that knows the admin key. It stays in a variable of this module, not in React state or a cache,
 * so no component, developer tool or error report gets to see it by accident.
 */

const KEY_ITEM = 'mcphub.adminKey'
const ACTIVE_ITEM = 'mcphub.lastActive'
const SAVE_ACTIVITY_EVERY_MS = 5_000

export const IDLE_MS = parseIdleMinutes(import.meta.env.VITE_IDLE_TIMEOUT_MINUTES) * 60_000

export type EndReason = 'logout' | 'unauthorized' | 'idle'

interface Session {
  key: string
  remembered: boolean
  lastActive: number
  savedActive: number
  controller: AbortController
}

let session: Session | null = null
let endReason: EndReason | null = null
const listeners = new Set<() => void>()

/** Only characters that a header can hold. Otherwise fetch fails, and some engines repeat the value in the error. */
export function isPossibleKey(key: string): boolean {
  return /^[\x21-\x7e]+$/.test(key)
}

export function startSession(key: string, remember: boolean): void {
  session?.controller.abort()
  const now = Date.now()
  session = {
    key,
    remembered: remember,
    lastActive: now,
    savedActive: now,
    controller: new AbortController(),
  }
  endReason = null
  forgetStored()
  if (remember) {
    sessionStorage.setItem(KEY_ITEM, key)
    sessionStorage.setItem(ACTIVE_ITEM, String(now))
  }
  notify()
}

/** Forgets the key and stops every request that was sent with it. */
export function endSession(reason: EndReason): void {
  forgetStored()
  if (session === null) {
    return
  }
  const { controller } = session
  session = null
  endReason = reason
  controller.abort()
  notify()
}

/**
 * Goes on with a remembered key after a reload. Browsers can bring back a closed tab with its sessionStorage much
 * later, so the idle time counts here too.
 */
export function restoreSession(): void {
  const key = sessionStorage.getItem(KEY_ITEM)
  const lastActive = Number(sessionStorage.getItem(ACTIVE_ITEM) ?? NaN)
  if (key === null) {
    return
  }
  const age = Date.now() - lastActive
  if (!isPossibleKey(key) || !(age >= 0 && age < IDLE_MS)) {
    forgetStored()
    endReason = 'idle'
    return
  }
  startSession(key, true)
}

/** The signal is aborted when this session ends. */
export function credentials(): { key: string; signal: AbortSignal } | null {
  return session && { key: session.key, signal: session.controller.signal }
}

/** Ends the session if nobody used it for too long. */
export function checkIdle(): void {
  if (session !== null && Date.now() - session.lastActive >= IDLE_MS) {
    endSession('idle')
  }
}

export function recordActivity(): void {
  // First, because a computer that wakes up reports activity before any timer has run.
  checkIdle()
  if (session === null) {
    return
  }
  const now = Date.now()
  session.lastActive = now
  if (session.remembered && now - session.savedActive >= SAVE_ACTIVITY_EVERY_MS) {
    session.savedActive = now
    sessionStorage.setItem(ACTIVE_ITEM, String(now))
  }
}

export function isLoggedIn(): boolean {
  return session !== null
}

export function lastEndReason(): EndReason | null {
  return endReason
}

/** As after loading the page. Only for tests, which share this module. */
export function resetSession(): void {
  endSession('logout')
  endReason = null
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(): void {
  listeners.forEach((listener) => listener())
}

function forgetStored(): void {
  sessionStorage.removeItem(KEY_ITEM)
  sessionStorage.removeItem(ACTIVE_ITEM)
}
