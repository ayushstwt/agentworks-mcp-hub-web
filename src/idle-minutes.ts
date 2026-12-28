const DEFAULT = 15
const MIN = 1
const MAX = 120

/** Reads VITE_IDLE_TIMEOUT_MINUTES. The build calls this too, so a wrong value never reaches a browser. */
export function parseIdleMinutes(value: string | undefined): number {
  if (value === undefined || value.trim() === '') {
    return DEFAULT
  }
  const minutes = /^\d{1,3}$/.test(value.trim()) ? Number(value) : NaN
  if (!(minutes >= MIN && minutes <= MAX)) {
    throw new Error(`VITE_IDLE_TIMEOUT_MINUTES must be a whole number from ${MIN} to ${MAX}`)
  }
  return minutes
}

export function minutesText(minutes: number): string {
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
}
