import type { Untrusted } from '../api/types'

const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
const TIME = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' })

/** NaN if it is missing or no date. */
export function toMillis(value: Untrusted | null | undefined): number {
  const text: unknown = value
  return typeof text === 'string' ? Date.parse(text) : NaN
}

export function formatDateTime(value: Untrusted | null | undefined): string {
  const time = toMillis(value)
  return Number.isNaN(time) ? '—' : DATE_TIME.format(time)
}

export function formatTime(millis: number): string {
  return TIME.format(millis)
}

export function formatDuration(millis: number | null | undefined): string {
  if (millis == null || Number.isNaN(millis) || millis < 0) {
    return '—'
  }
  if (millis < 1_000) {
    return `${Math.round(millis)} ms`
  }
  if (millis < 60_000) {
    return `${(millis / 1_000).toFixed(1)} s`
  }
  const seconds = Math.floor(millis / 1_000)
  const hours = Math.floor(seconds / 3_600)
  const minutes = Math.floor((seconds % 3_600) / 60)
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min ${seconds % 60} s`
}
