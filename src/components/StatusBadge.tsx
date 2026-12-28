import type { ApprovalStatus, RiskLevel, RunStatus, ServerStatus, StepOutcome } from '../api/types'
import styles from './StatusBadge.module.css'
import { UntrustedText } from './UntrustedText'

type Status = ApprovalStatus | RunStatus | StepOutcome | ServerStatus | RiskLevel | 'ENABLED' | 'DISABLED'
type Tone = 'good' | 'bad' | 'wait' | 'off'

/** Every status has a word and a sign, so the colour is never needed to understand it. */
const LOOKS: Record<Status, [tone: Tone, sign: string, label: string]> = {
  PENDING: ['wait', '◷', 'Pending'],
  APPROVED: ['good', '✓', 'Approved'],
  DENIED: ['bad', '⊘', 'Denied'],
  EXPIRED: ['off', '⌛', 'Expired'],
  CANCELLED: ['off', '–', 'Cancelled'],
  RUNNING: ['wait', '▶', 'Running'],
  AWAITING_APPROVAL: ['wait', '◷', 'Awaiting approval'],
  COMPLETED: ['good', '✓', 'Completed'],
  FAILED: ['bad', '✕', 'Failed'],
  TIMED_OUT: ['bad', '⌛', 'Timed out'],
  MAX_STEPS_REACHED: ['bad', '■', 'Limit reached'],
  SUCCESS: ['good', '✓', 'Success'],
  ERROR: ['bad', '✕', 'Error'],
  NEVER_CHECKED: ['off', '?', 'Never checked'],
  REACHABLE: ['good', '✓', 'Reachable'],
  UNREACHABLE: ['bad', '✕', 'Unreachable'],
  UNCLASSIFIED: ['off', '?', 'Unclassified'],
  SAFE: ['good', '✓', 'Safe'],
  SENSITIVE: ['wait', '⚠', 'Sensitive'],
  ENABLED: ['good', '✓', 'Enabled'],
  DISABLED: ['off', '–', 'Disabled'],
}

export function StatusBadge({ status }: { status: Status | null | undefined }) {
  if (status == null || !Object.hasOwn(LOOKS, status)) {
    // A newer hub may know more of them.
    return <UntrustedText text={status} />
  }
  const [tone, sign, label] = LOOKS[status]
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      <span aria-hidden="true">{sign}</span> {label}
    </span>
  )
}
