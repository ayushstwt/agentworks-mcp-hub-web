import { useId, useState } from 'react'
import type { Approval, DecisionRequest } from '../../api/types'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { UntrustedText } from '../../components/UntrustedText'

const MAX_REASON_LENGTH = 500

interface Props {
  approval: Approval
  decision: DecisionRequest['decision']
  sending: boolean
  onDecide: (request: DecisionRequest) => void
  onCancel: () => void
}

export function DecisionDialog({ approval, decision, sending, onDecide, onCancel }: Props) {
  const [reason, setReason] = useState('')
  const [understood, setUnderstood] = useState(false)
  const reasonId = useId()
  const approving = decision === 'APPROVE'
  const mustConfirm = approving && approval.argumentsRedacted

  return (
    <ConfirmDialog
      title={approving ? 'Approve this call?' : 'Deny this call?'}
      confirmLabel={approving ? 'Approve call' : 'Deny call'}
      danger={!approving}
      sending={sending}
      blocked={mustConfirm && !understood}
      onCancel={onCancel}
      onConfirm={() => onDecide({ decision, ...(reason.trim() !== '' && { reason: reason.trim() }) })}
    >
      <p>
        {approving
          ? 'The hub runs the tool once with exactly these arguments. This cannot be undone here.'
          : 'The tool is not run. The agent is told that you denied it and can still answer.'}
      </p>
      <dl className="facts">
        <dt>Tool</dt>
        <dd>
          <UntrustedText text={approval.toolName} />
        </dd>
        <dt>Server</dt>
        <dd>
          <UntrustedText text={approval.serverSlug} />
        </dd>
      </dl>
      {approval.arguments == null ? (
        <p>The arguments are not available.</p>
      ) : (
        <UntrustedText as="block" full label="Arguments of this call" text={approval.arguments} />
      )}
      {mustConfirm && (
        <label className="check notice wait">
          <input
            type="checkbox"
            checked={understood}
            disabled={sending}
            onChange={(event) => setUnderstood(event.target.checked)}
          />
          I understand that a part of the arguments is hidden and the tool gets the original values.
        </label>
      )}
      <div>
        <label htmlFor={reasonId}>Reason (optional)</label>
        <textarea
          id={reasonId}
          rows={2}
          maxLength={MAX_REASON_LENGTH}
          value={reason}
          disabled={sending}
          onChange={(event) => setReason(event.target.value)}
        />
        <p className="hint">Kept with the approval. The agent does not see it.</p>
      </div>
    </ConfirmDialog>
  )
}
