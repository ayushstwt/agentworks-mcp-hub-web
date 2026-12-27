import { Link } from 'react-router'
import type { Approval, Step, StepType } from '../../api/types'
import { formatDateTime, formatDuration } from '../../components/format'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText } from '../../components/UntrustedText'
import styles from './Trace.module.css'

const TITLES: Record<StepType, string> = {
  MODEL_CALL: 'Model call',
  TOOL_CALL: 'Tool call',
  APPROVAL_REQUESTED: 'Approval requested',
  APPROVAL_DECIDED: 'Approval decided',
}

export function Trace({ steps, approvals }: { steps: Step[]; approvals: Approval[] }) {
  return (
    <>
      <h2 id="trace">Trace</h2>
      {steps.length === 0 ? (
        <p>There are no steps yet.</p>
      ) : (
        <ol className={styles.trace} aria-labelledby="trace">
          {steps.map((step, index) => (
            <TraceStep key={step.seq ?? index} step={step} approvals={approvals} />
          ))}
        </ol>
      )}
      {approvals.length > 0 && (
        <>
          <h2 id="run-approvals">Approvals of this run</h2>
          <ul aria-labelledby="run-approvals">
            {approvals.map((approval) => (
              <li key={approval.id}>
                <Link to={`/approvals/${approval.id}`}>Approval #{approval.id}</Link>{' '}
                <UntrustedText text={approval.toolName} /> <StatusBadge status={approval.status} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function TraceStep({ step, approvals }: { step: Step; approvals: Approval[] }) {
  const isApproval = step.type === 'APPROVAL_REQUESTED' || step.type === 'APPROVAL_DECIDED'
  const approval = isApproval ? approvalOf(step, approvals) : null
  return (
    <li className={isApproval ? `${styles.step} ${styles.approval}` : styles.step}>
      <div className="actions">
        <strong>
          {step.seq}. {step.type != null && Object.hasOwn(TITLES, step.type) ? TITLES[step.type] : 'Step'}
        </strong>
        {step.toolName != null && <UntrustedText text={step.toolName} />}
        <StatusBadge status={step.outcome} />
        {approval && <Link to={`/approvals/${approval.id}`}>Approval #{approval.id}</Link>}
      </div>
      <p className="hint">
        {formatDateTime(step.recordedAt)}
        {step.type !== 'APPROVAL_REQUESTED' &&
          `, ${step.type === 'APPROVAL_DECIDED' ? 'decided after' : 'took'} ${formatDuration(step.durationMs)}`}
        {step.type === 'TOOL_CALL' && step.outcome === 'DENIED' && ', not executed'}
      </p>
      {step.arguments != null && (
        <>
          <p>Arguments</p>
          <UntrustedText as="block" label={`Arguments of step ${step.seq ?? ''}`} text={step.arguments} />
        </>
      )}
      {step.result != null && (
        <>
          <p>
            {isApproval ? 'Note' : step.type === 'MODEL_CALL' ? 'Text of the model' : 'Result (untrusted)'}
          </p>
          <UntrustedText as="block" label={`Result of step ${step.seq ?? ''}`} text={step.result} />
        </>
      )}
    </li>
  )
}

/** The hub does not say which approval a step belongs to. So there is only a link if just one is possible. */
function approvalOf(step: Step, approvals: Approval[]): Approval | null {
  const candidates = approvals.filter(
    (approval) => approval.toolId != null && approval.toolId === step.toolId,
  )
  return candidates.length === 1 ? (candidates[0] ?? null) : null
}
