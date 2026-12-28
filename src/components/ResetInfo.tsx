import type { ResetReason, Tool } from '../api/types'
import { formatDateTime } from './format'
import { UntrustedText } from './UntrustedText'

const REASONS: Record<ResetReason, string> = {
  DEFINITION_CHANGED: 'Its definition had changed when the server was refreshed',
  DEFINITION_CHANGED_AT_RUN_START: 'Its definition had changed when a run started',
  DESTINATION_CHANGED: 'The address or header name of its server changed',
}

/** Whether, when and why the hub took the risk level of a tool away. */
export function ResetInfo({ tool: { resetAt, resetReason, review } }: { tool: Tool }) {
  if (review === 'old-hub') {
    return <>Not known, the hub is too old</>
  }
  if (resetAt == null && resetReason == null) {
    return <>Never reset, or classified since</>
  }
  return (
    <>
      {resetReason != null && Object.hasOwn(REASONS, resetReason) ? (
        REASONS[resetReason]
      ) : (
        // A newer hub may know more of them.
        <UntrustedText text={resetReason} />
      )}
      . Reset at {formatDateTime(resetAt)}
    </>
  )
}
