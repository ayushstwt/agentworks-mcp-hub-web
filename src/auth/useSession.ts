import { useEffect, useSyncExternalStore } from 'react'
import { checkIdle, isLoggedIn, recordActivity, subscribe } from './session'

const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
const CHECK_EVERY_MS = 1_000

export function useLoggedIn(): boolean {
  return useSyncExternalStore(subscribe, isLoggedIn)
}

/** Logs out after a while without any activity. Polling is not activity. */
export function useIdleLogout(): void {
  useEffect(() => {
    const timer = setInterval(checkIdle, CHECK_EVERY_MS)
    ACTIVITY.forEach((event) =>
      window.addEventListener(event, recordActivity, { passive: true, capture: true }),
    )
    // Timers of hidden tabs run late or not at all.
    document.addEventListener('visibilitychange', checkIdle)
    return () => {
      clearInterval(timer)
      ACTIVITY.forEach((event) => window.removeEventListener(event, recordActivity, { capture: true }))
      document.removeEventListener('visibilitychange', checkIdle)
    }
  }, [])
}
