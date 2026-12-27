import type { Approval } from '../../api/types'
import { formatDuration, toMillis } from '../../components/format'

const SOON_MS = 5 * 60_000

/** Time left by the clock of the hub, so a wrong clock on this computer does not matter. */
export function millisLeft(approval: Approval, clockOffsetMs: number, now: number): number {
  return toMillis(approval.expiresAt) - (now + clockOffsetMs)
}

export function Countdown({ left }: { left: number }) {
  if (Number.isNaN(left)) {
    return <>—</>
  }
  if (left <= 0) {
    return <strong>Time is up</strong>
  }
  const text = `${formatDuration(Math.max(left, 1_000))} left`
  return left < SOON_MS ? (
    <strong>
      <span aria-hidden="true">⚠ </span>
      {text}
    </strong>
  ) : (
    <>{text}</>
  )
}
